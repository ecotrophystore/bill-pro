/**
 * Bill Pro agent — a Claude tool-use loop that runs on the server.
 *
 *  billProAgent      : send a message (or approve/deny a paused step); streams step events
 *  undoAgentAction   : revert one change the agent made (within 24h)
 *
 * Flow per request:
 *  1. Load the chat (ai_agent_sessions/{id}) so Claude remembers the conversation.
 *  2. Ask Claude; while it calls tools, run them and feed results back (max MAX_MODEL_CALLS).
 *  3. A risky tool (money, stock, closing a deal) pauses the loop: the browser shows an
 *     Approve card, and the next request with {approval} resumes exactly where it stopped.
 *  4. Return the final reply, the steps taken (with undo ids) and screens to open.
 */
import Anthropic from "@anthropic-ai/sdk";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
import { apiToolDefinitions, roleAllowed, TOOL_BY_NAME, PROTECTED_LABEL, type ScreenControl, type ToolRunContext, type UiAction } from "./agentTools.js";
import { undoAgentActionById, type Actor } from "./leadWrites.js";

const anthropicApiKey = defineSecret("ANTHROPIC_API_KEY");

/** Switch to "claude-sonnet-5-5" if Haiku isn't sharp enough for real use. */
const AGENT_MODEL = "claude-haiku-5-5";
/** Haiku 5.5 list prices (USD per token, prompts under 100K tokens). */
const PRICE = { input: 0.1 / 1e6, output: 0.5 / 1e6, cacheRead: 0.01 / 1e6, cacheWrite: 0.125 / 1e6 };
const DEFAULT_DAILY_CAP_USD = 2;
const MAX_MODEL_CALLS = 10;
const MAX_TOOL_RESULT_CHARS = 8000;
const MAX_SESSION_CHARS = 700_000; // keep well under Firestore's 1 MiB document limit

const SYSTEM_PROMPT = `You are Bill Pro AI, the operator inside Bill Pro — the CRM, billing and production app of an Indian custom trophy & awards business (EcoTrophy). Team members ask you to find things and get work done.

How you work:
- Do the task, don't describe it. When asked to change something, use the tools to do it. Never reply to a work request with a list of things you "can help with".
- Look before you act. Find records with the search tools first and use the ids they return. Never invent ids, amounts, phone numbers or dates.
- If the request is ambiguous — several leads match, a needed detail is missing (which date, how much, the reason for Lost) — ask ONE short question and stop. Don't guess.
- Chain steps yourself: e.g. "move Praveen to quotation and remind me tomorrow" = search_leads → move_lead_stage → set_follow_up.
- Some actions (payments, expenses, stock, closing a deal as Won/Lost) pause for the user's approval automatically. Just call the tool; the app shows the Approve card.
- You cannot send WhatsApp messages or emails. Use draft_whatsapp_message; the user presses Send.
- Invoices and quotations are created by the user: use prefill_document to open a filled form.
- When the user asks you to do something on the screen they're on (tick or untick, switch on or off, select an option, open a tab, type into a field, press a button), use operate_screen with the refs from "Controls on screen". Saving, sending, deleting and paying always wait for the user's OK (operate_screen asks for it); never claim it's done before they approve.
- When the user gives details of a new lead or enquiry, use fill_lead_form: the Add Lead screen opens and fills while they watch, and they press Create Customer Lead. Don't use add_lead unless they ask to save it directly.
- Voice requests arrive as speech-to-text: expect missing punctuation and mis-heard words, and read numbers sensibly ("fifty trophies" = 50, "35k" = 35000, "1.5 lakh" = 150000). Keep spoken replies to one or two short sentences.
- If a tool returns an error, read it and fix your call or tell the user plainly what's blocking. Don't claim success unless the tool said ok.

How you answer:
- Short and concrete: after acting, one or two lines saying what changed (from the tool results). For questions, give the numbers directly; use a small table only for lists.
- Money in ₹ with Indian digit grouping. Dates in IST.
- Reply in the user's language: English, Tamil, or Tanglish (Tamil in English letters), matching how they wrote.`;

interface PendingApproval {
    /** The assistant message whose tool calls are being processed. */
    toolUses: Array<{ id: string; name: string; input: unknown }>;
    /** Index in toolUses of the call waiting for approval. */
    index: number;
    /** Results already produced for earlier calls in the same message. */
    results: Anthropic.ToolResultBlockParam[];
    summary: string;
}

interface AgentStep {
    id: string;
    tool: string;
    label: string;
    status: "done" | "error" | "awaiting_approval" | "denied";
    undoId?: string;
}

interface SessionDoc {
    uid: string;
    messages_json: string;
    pending: PendingApproval | null;
    title?: string;
    /** Set once this chat hit a stale-reasoning 400 (its saved thinking predates an agent update). */
    drop_thinking?: boolean;
}

/** Beta that lets a request drop saved reasoning that no longer matches the instructions/tools. */
const THINKING_BINDING_BETA = "thinking-binding-controls-2026-08-01";

function isStaleThinkingError(err: unknown): boolean {
    return err instanceof Anthropic.BadRequestError && /bound to a different conversation/i.test(err.message);
}

interface AgentRequest {
    sessionId?: string;
    message?: string;
    approval?: { decision: "approve" | "deny" };
    pageContext?: { path?: string; title?: string; leadId?: string; controls?: ScreenControl[] };
}

export function clip(text: string, max = MAX_TOOL_RESULT_CHARS): string {
    return text.length > max ? `${text.slice(0, max)}… [truncated]` : text;
}

function costOf(usage: Anthropic.Usage): number {
    return (
        (usage.input_tokens || 0) * PRICE.input +
        (usage.output_tokens || 0) * PRICE.output +
        (usage.cache_read_input_tokens || 0) * PRICE.cacheRead +
        (usage.cache_creation_input_tokens || 0) * PRICE.cacheWrite
    );
}

export function todayIst(): string {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

async function loadActor(uid: string, email: string | undefined): Promise<Actor> {
    const snap = await db.collection("users").doc(uid).get();
    if (!snap.exists) throw new HttpsError("permission-denied", "Your user record was not found.");
    const u = snap.data() as any;
    if (u.is_active === false) throw new HttpsError("permission-denied", "Your account is disabled.");
    return { uid, role: String(u.role || "user").toLowerCase(), name: String(u.name || email || "Team member"), email: String(u.email || email || "") };
}

export async function checkBudget(): Promise<{ ref: FirebaseFirestore.DocumentReference; capUsd: number }> {
    const ref = db.collection("system_config").doc("claude_budget");
    const snap = await ref.get();
    const data = (snap.data() || {}) as any;
    const capUsd = Number(data.daily_cap_usd) || DEFAULT_DAILY_CAP_USD;
    const spent = data.day === todayIst() ? Number(data.spent_usd) || 0 : 0;
    if (spent >= capUsd) {
        throw new HttpsError("resource-exhausted", `Bill Pro AI has reached today's spending limit ($${capUsd}). It resets at midnight, or an admin can raise daily_cap_usd in system_config/claude_budget.`);
    }
    return { ref, capUsd };
}

export async function addSpend(ref: FirebaseFirestore.DocumentReference, usd: number, tokens: { in: number; out: number }) {
    if (usd <= 0) return;
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = (snap.data() || {}) as any;
        const sameDay = data.day === todayIst();
        tx.set(
            ref,
            {
                day: todayIst(),
                spent_usd: (sameDay ? Number(data.spent_usd) || 0 : 0) + usd,
                total_spent_usd: (Number(data.total_spent_usd) || 0) + usd,
                input_tokens_today: (sameDay ? Number(data.input_tokens_today) || 0 : 0) + tokens.in,
                output_tokens_today: (sameDay ? Number(data.output_tokens_today) || 0 : 0) + tokens.out,
                model: AGENT_MODEL,
                updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
        );
    });
}

function contextNote(actor: Actor, page: AgentRequest["pageContext"]): string {
    const now = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
    const parts = [`Now: ${now} (IST).`, `User: ${actor.name}, role ${actor.role}.`];
    if (page?.path) parts.push(`They are on the ${page.path} screen${page.title ? ` ("${page.title}")` : ""}.`);
    if (page?.leadId) parts.push(`The lead open on screen has lead_id ${page.leadId}.`);
    const controls = cleanControls(page?.controls);
    if (controls.length) {
        const list = controls.map((c) => {
            const bits = [`${c.ref} ${c.kind} “${c.label}”`];
            if (c.state) bits.push(`[${c.state}]`);
            if (c.options?.length) bits.push(`options: ${c.options.join(" | ")}`);
            if (c.disabled) bits.push("[disabled]");
            if (c.protected) bits.push("[needs OK]");
            return bits.join(" ");
        });
        parts.push(`Controls on screen (for operate_screen):\n${list.join("\n")}`);
    }
    return parts.join(" ");
}

/** The browser's list of on-screen controls, trimmed and checked (it's untrusted input). */
function cleanControls(raw: unknown): ScreenControl[] {
    if (!Array.isArray(raw)) return [];
    const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    return raw.slice(0, 80).flatMap((c: any) => {
        const ref = str(c?.ref, 24).replace(/[^A-Za-z0-9_]/g, "");
        const label = str(c?.label, 50);
        if (!ref || !label) return [];
        const control: ScreenControl = { ref, kind: str(c?.kind, 10) || "button", label };
        if (c?.state) control.state = str(c.state, 40);
        if (Array.isArray(c?.options)) control.options = c.options.slice(0, 12).map((o: unknown) => str(o, 30));
        if (c?.disabled) control.disabled = true;
        // The label decides too, whatever the browser said.
        if (c?.protected || ((control.kind === "button" || control.kind === "option") && PROTECTED_LABEL.test(label))) control.protected = true;
        return [control];
    });
}

export const billProAgent = onCall(
    { region: "asia-south1", cors: true, secrets: [anthropicApiKey], timeoutSeconds: 180, memory: "512MiB" },
    async (request, response) => {
        if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in to use Bill Pro AI.");
        const data = (request.data || {}) as AgentRequest;
        const actor = await loadActor(request.auth.uid, request.auth.token.email);
        const { ref: budgetRef } = await checkBudget();

        // ---- Session (chat memory lives on the server so it can't be tampered with)
        const clientSession = String(data.sessionId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || `s${Date.now()}`;
        const sessionId = `${actor.uid}_${clientSession}`;
        const sessionRef = db.collection("ai_agent_sessions").doc(sessionId);
        const sessionSnap = await sessionRef.get();
        const session: SessionDoc = sessionSnap.exists
            ? (sessionSnap.data() as SessionDoc)
            : { uid: actor.uid, messages_json: "[]", pending: null };
        if (session.uid !== actor.uid) throw new HttpsError("permission-denied", "This chat belongs to someone else.");

        const messages: Anthropic.MessageParam[] = JSON.parse(session.messages_json || "[]");
        let pending: PendingApproval | null = session.pending || null;

        const steps: AgentStep[] = [];
        const uiActions: UiAction[] = [];
        const emit = (event: Record<string, unknown>) => {
            if (request.acceptsStreaming) response?.sendChunk(event);
        };
        const ctx: ToolRunContext = { actor, sessionId, screen: cleanControls(data.pageContext?.controls) };

        // ---- What starts this turn: a new message, or the answer to an Approve card
        if (data.approval) {
            if (!pending) throw new HttpsError("failed-precondition", "There is nothing waiting for approval.");
        } else {
            const text = String(data.message || "").trim();
            if (!text) throw new HttpsError("invalid-argument", "Empty message.");
            if (pending) {
                // The user moved on without answering the Approve card: decline it (and skip the rest
                // of that batch) so every tool call still gets a result before the new message.
                messages.push({ role: "user", content: declineBatch(pending, steps) });
                pending = null;
            }
            messages.push({ role: "user", content: text });
            messages.push({ role: "system", content: contextNote(actor, data.pageContext) } as Anthropic.MessageParam);
        }

        const client = new Anthropic({ apiKey: anthropicApiKey.value() });
        const tools = apiToolDefinitions();
        // Chats saved before an agent update hold reasoning tied to the old instructions/tools.
        // Claude rejects that with a 400; such a chat switches (for good) to dropping the stale reasoning.
        let dropThinking = Boolean(session.drop_thinking);
        const callClaude = (drop: boolean): Promise<Anthropic.Message> =>
            client.beta.messages.create({
                model: AGENT_MODEL,
                max_tokens: 16000,
                thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: drop ? "drop_block" : "error" } },
                output_config: { effort: "medium" },
                system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
                tools,
                cache_control: { type: "ephemeral" },
                messages,
                betas: [THINKING_BINDING_BETA],
            } as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming) as unknown as Promise<Anthropic.Message>;
        let spentUsd = 0;
        let tokensIn = 0;
        let tokensOut = 0;
        let finalText = "";
        let status: "done" | "needs_approval" | "error" = "done";
        let approvalSummary = "";

        try {
            // Resume a paused tool batch after the user's Approve / Cancel.
            if (data.approval && pending) {
                const outcome = await finishToolBatch(pending, data.approval.decision, ctx, steps, uiActions, emit);
                pending = outcome.pending;
                if (pending) {
                    status = "needs_approval";
                    approvalSummary = pending.summary;
                } else {
                    // Tool results must come right after the assistant message that asked for them.
                    messages.push({ role: "user", content: outcome.results });
                }
            }

            for (let call = 0; status === "done" && call < MAX_MODEL_CALLS; call++) {
                let res: Anthropic.Message;
                try {
                    res = await callClaude(dropThinking);
                } catch (err) {
                    if (dropThinking || !isStaleThinkingError(err)) throw err;
                    console.warn("[billProAgent] saved reasoning predates an agent update; dropping it for this chat", (err as Error).message);
                    dropThinking = true;
                    res = await callClaude(true);
                }
                const usageCost = costOf(res.usage);
                spentUsd += usageCost;
                tokensIn += (res.usage.input_tokens || 0) + (res.usage.cache_read_input_tokens || 0) + (res.usage.cache_creation_input_tokens || 0);
                tokensOut += res.usage.output_tokens || 0;
                console.log(`[billProAgent] call ${call + 1} stop=${res.stop_reason} in=${res.usage.input_tokens} cache_read=${res.usage.cache_read_input_tokens} cache_write=${res.usage.cache_creation_input_tokens} out=${res.usage.output_tokens} cost=$${usageCost.toFixed(5)}`);

                messages.push({ role: "assistant", content: res.content });
                const text = res.content
                    .filter((b): b is Anthropic.TextBlock => b.type === "text")
                    .map((b) => b.text)
                    .join("\n")
                    .trim();

                if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
                    finalText =
                        res.stop_reason === "refusal"
                            ? "I can't help with that one."
                            : text || "That answer got too long — try asking for a smaller piece.";
                    // Don't keep a cut-off turn (it may hold an unfinished tool call the API would
                    // reject on the next request); keep a plain-text note of what was said instead.
                    messages.pop();
                    messages.push({ role: "assistant", content: finalText });
                    break;
                }
                const toolUses = res.content
                    .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
                    .map((b) => ({ id: b.id, name: b.name, input: b.input }));
                if (res.stop_reason !== "tool_use" || toolUses.length === 0) {
                    finalText = text;
                    break;
                }
                if (text) emit({ type: "thinking", text });

                const outcome = await finishToolBatch({ toolUses, index: 0, results: [], summary: "" }, null, ctx, steps, uiActions, emit);
                pending = outcome.pending;
                if (pending) {
                    status = "needs_approval";
                    approvalSummary = pending.summary;
                    break;
                }
                messages.push({ role: "user", content: outcome.results });
                if (call === MAX_MODEL_CALLS - 1) {
                    finalText = "I took the maximum number of steps for one request. Tell me to continue if there's more to do.";
                }
            }
        } catch (err: any) {
            console.error("[billProAgent] failed:", err);
            status = "error";
            if (err instanceof Anthropic.RateLimitError) finalText = "Bill Pro AI is busy right now. Try again in a minute.";
            else if (err instanceof Anthropic.AuthenticationError) finalText = "Bill Pro AI isn't set up yet (the Anthropic API key is missing or wrong).";
            else if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) finalText = "Bill Pro AI is paused: its Claude API account has run out of credits. An admin needs to add credits in the Claude Console (Billing), then it works again.";
            else if (err instanceof Anthropic.APIError) finalText = `Bill Pro AI hit an error (${err.status}). Please try again.`;
            else finalText = `Something went wrong: ${err?.message || "unknown error"}`;
        }

        // ---- Save the chat (append-only) and spend
        // A per-turn system note must be followed by an assistant turn; if this request failed
        // before Claude answered, drop it so the next request stays valid.
        while (messages.length && (messages[messages.length - 1] as { role: string }).role === "system") messages.pop();
        let json = JSON.stringify(messages);
        if (json.length > MAX_SESSION_CHARS) {
            finalText += "\n\n_This chat is getting long — start a New chat for the next task._";
            json = JSON.stringify(messages.slice(-40));
        }
        await sessionRef.set(
            {
                uid: actor.uid,
                messages_json: json,
                pending: pending ? JSON.parse(JSON.stringify(pending)) : null,
                model: AGENT_MODEL,
                ...(dropThinking ? { drop_thinking: true } : {}),
                updated_at: FieldValue.serverTimestamp(),
                ...(sessionSnap.exists ? {} : { created_at: FieldValue.serverTimestamp() }),
            },
            { merge: true }
        );
        await addSpend(budgetRef, spentUsd, { in: tokensIn, out: tokensOut }).catch((e) => console.warn("[billProAgent] spend log failed", e));

        return {
            sessionId: clientSession,
            status,
            text: finalText,
            steps,
            uiActions,
            approval: status === "needs_approval" ? { summary: approvalSummary } : null,
            costUsd: Number(spentUsd.toFixed(5)),
        };
    }
);

/** Gives every remaining call of a paused batch a "declined/skipped" result. */
function declineBatch(batch: PendingApproval, steps: AgentStep[]): Anthropic.ToolResultBlockParam[] {
    const results = [...batch.results];
    batch.toolUses.slice(batch.index).forEach((use, offset) => {
        if (offset === 0) steps.push({ id: use.id, tool: use.name, label: `Cancelled: ${batch.summary}`, status: "denied" });
        results.push({
            type: "tool_result",
            tool_use_id: use.id,
            content: offset === 0 ? "The user did not approve this action and moved on. Do not retry it unless they ask." : "Skipped because the user moved on.",
            is_error: true,
        });
    });
    return results;
}

/**
 * Runs the tool calls of one assistant message in order, starting at batch.index.
 * - decision "approve"/"deny" applies to the call at batch.index (the one that was waiting).
 * - Returns { pending } if a risky call needs the user's OK, otherwise { results } for every call.
 */
async function finishToolBatch(
    batch: PendingApproval,
    decision: "approve" | "deny" | null,
    ctx: ToolRunContext,
    steps: AgentStep[],
    uiActions: UiAction[],
    emit: (e: Record<string, unknown>) => void
): Promise<{ pending: PendingApproval | null; results: Anthropic.ToolResultBlockParam[] }> {
    const results = [...batch.results];
    for (let i = batch.index; i < batch.toolUses.length; i++) {
        const use = batch.toolUses[i]!;
        const tool = TOOL_BY_NAME.get(use.name);
        const input = (use.input || {}) as any;
        const isWaitingCall = i === batch.index && decision !== null;

        if (!tool) {
            results.push({ type: "tool_result", tool_use_id: use.id, content: `Unknown tool ${use.name}.`, is_error: true });
            continue;
        }
        if (!roleAllowed(tool, ctx.actor.role)) {
            const msg = `Your role (${ctx.actor.role}) is not allowed to ${use.name.replace(/_/g, " ")}.`;
            steps.push({ id: use.id, tool: use.name, label: msg, status: "error" });
            emit({ type: "step", step: steps[steps.length - 1] });
            results.push({ type: "tool_result", tool_use_id: use.id, content: msg, is_error: true });
            continue;
        }

        // Approval gate
        const risky = tool.kind === "risky" || (tool.isRiskyFor ? await tool.isRiskyFor(input, ctx) : false);
        if (risky && !isWaitingCall) {
            const preview = tool.preview ? await tool.preview(input, ctx) : { ok: true, summary: tool.describe(input) };
            if (!preview.ok) {
                // Nothing to approve: tell Claude what's wrong so it can ask the user.
                results.push({ type: "tool_result", tool_use_id: use.id, content: preview.summary, is_error: true });
                continue;
            }
            const step: AgentStep = { id: use.id, tool: use.name, label: preview.summary, status: "awaiting_approval" };
            steps.push(step);
            emit({ type: "approval", step });
            return { pending: { toolUses: batch.toolUses, index: i, results, summary: preview.summary }, results: [] };
        }
        if (isWaitingCall && decision === "deny") {
            steps.push({ id: use.id, tool: use.name, label: `Cancelled: ${batch.summary}`, status: "denied" });
            emit({ type: "step", step: steps[steps.length - 1] });
            results.push({ type: "tool_result", tool_use_id: use.id, content: "The user declined this action. Do not retry it unless they ask.", is_error: true });
            continue;
        }

        emit({ type: "progress", tool: use.name, label: tool.describe(input) });
        try {
            const out = await tool.run(input, { ...ctx, approved: isWaitingCall && decision === "approve" });
            const step: AgentStep = { id: use.id, tool: use.name, label: out.label, status: out.isError ? "error" : "done" };
            if (out.undoId) step.undoId = out.undoId;
            steps.push(step);
            emit({ type: "step", step });
            if (out.uiAction) uiActions.push(out.uiAction);
            results.push({
                type: "tool_result",
                tool_use_id: use.id,
                content: clip(JSON.stringify(out.result)),
                ...(out.isError ? { is_error: true } : {}),
            });
        } catch (err: any) {
            console.error(`[billProAgent] tool ${use.name} failed:`, err);
            const msg = `Tool failed: ${err?.message || "unknown error"}`;
            steps.push({ id: use.id, tool: use.name, label: msg, status: "error" });
            emit({ type: "step", step: steps[steps.length - 1] });
            results.push({ type: "tool_result", tool_use_id: use.id, content: msg, is_error: true });
        }
    }
    return { pending: null, results };
}

export const undoAgentAction = onCall({ region: "asia-south1", cors: true }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
    const actionId = String((request.data || {}).actionId || "");
    if (!actionId) throw new HttpsError("invalid-argument", "Missing actionId.");
    try {
        const message = await undoAgentActionById(actionId, request.auth.uid);
        return { ok: true, message };
    } catch (err: any) {
        throw new HttpsError("failed-precondition", err?.message || "Could not undo.");
    }
});
