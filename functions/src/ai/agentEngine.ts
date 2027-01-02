/**
 * Step-agent engine: runs the cards in Firestore `agent_registry` on Bill Pro events.
 *
 *  1. A Bill Pro event arrives (a Firestore trigger or the clock).
 *  2. The engine finds enabled cards whose `wakesOn` matches (agentEngineCore.ts).
 *  3. Each matching chain gets one task in `agent_tasks` (the dashboard reads it live).
 *  4. The card runs through Claude with only its own tools, its trust level and its daily run limit.
 *  5. Reads and small tidy writes (with Undo) run. Drafts, risky steps and anything a person sends
 *     stop the task at `waiting_person`; the person decides with `decideAgentTask`.
 *  6. When a step is done the task is handed to the next step of the team (path grows).
 *
 * Nothing here sends WhatsApp or email, or saves an invoice, payment, salary or access change.
 * With no card switched on, every trigger reads the registry and stops: no task is written.
 * Plan: docs/plans/agent-registry-plan.md
 */
import Anthropic from "@anthropic-ai/sdk";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
import { TOOL_BY_NAME, roleAllowed, type ToolRunContext, type UiAction } from "./agentTools.js";
import { addSpend, checkBudget, clip, todayIst } from "./agent.js";
import type { Actor } from "./leadWrites.js";
import {
    appendPath, canRun, chainsFor, finalStatus, followupDue, gateTool, isLive, leadEvents, nextInChain,
    taskId, toMs, usableTools, waitingLabel, HANDOFF_EVENT, STUCK_EVENT,
    type EngineCard, type RunOutcome, type TaskStatus, type ToolKind,
} from "./agentEngineCore.js";

const anthropicApiKey = defineSecret("ANTHROPIC_API_KEY");
const REGION = "asia-south1";
const TASKS = "agent_tasks";
const MAX_MODEL_CALLS = 6;
const MAX_CHAIN_HOPS = 12;
/** A repeat of the same event within this window updates nothing (stops write loops). */
const DEDUPE_MS = 90_000;

const MODELS = new Set(["claude-haiku-5-5", "claude-sonnet-5-5"]);
/** USD per token (Claude API list prices, prompts under 100K tokens). */
const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
    "claude-haiku-5-5": { input: 0.1 / 1e6, output: 0.5 / 1e6, cacheRead: 0.01 / 1e6, cacheWrite: 0.125 / 1e6 },
    "claude-sonnet-5-5": { input: 2 / 1e6, output: 10 / 1e6, cacheRead: 0.1 / 1e6, cacheWrite: 2.5 / 1e6 },
};

export const TOOL_KINDS: ReadonlyMap<string, ToolKind> = new Map([...TOOL_BY_NAME].map(([n, t]) => [n, t.kind]));

const ENGINE_PROMPT = `You are one step agent inside Bill Pro, the CRM, billing and production app of EcoTrophy, an Indian custom trophy & awards business. A chain of small agents moves each job along; you do ONE step and hand a short result card to the next step.

Rules:
- Do only your step. Use only your tools. Look things up before acting; never invent ids, amounts, phone numbers or dates.
- You never send WhatsApp messages or emails, and never save invoices, payments, salaries or access changes. Drafts and risky changes wait for a person automatically: just call the tool, then carry on.
- If something needed is missing, say what is missing in your card instead of guessing.
- Finish with your result card as plain text: first line = one short sentence of what you did (it is shown on the dashboard), then a few short lines the next step needs. No greetings.
- Money in ₹ with Indian digit grouping, dates in IST. Keep it short.`;

// ---------------------------------------------------------------------------
// Registry and switches
// ---------------------------------------------------------------------------

async function loadLiveCards(): Promise<EngineCard[]> {
    const snap = await db.collection("agent_registry").where("enabled", "==", true).get();
    return snap.docs.map((d) => ({ ...(d.data() as EngineCard), id: d.id })).filter(isLive);
}

/** The Agents screen's "Pause all" switches every card off; system_config/agents.paused is a second stop. */
async function enginePaused(): Promise<boolean> {
    const s = await db.collection("system_config").doc("agents").get();
    return s.exists && s.get("paused") === true;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

interface HeldCall { agentId: string; tool: string; input: unknown; summary: string }
interface DraftOut { agentId: string; tool: string; label: string; uiAction?: UiAction; result?: unknown }
interface StepCard { agentId: string; name: string; status: TaskStatus; output: string; at: number; costUsd: number }

interface TaskDoc {
    title: string;
    ref?: string;
    agentId: string;
    status: TaskStatus;
    note: string;
    waitingFor?: string;
    path: string[];
    updatedAt: number;
    event: string;
    team?: string | null;
    leadId?: string | null;
    source?: { collection: string; id: string } | null;
    context?: string;
    brief?: string;
    cards?: StepCard[];
    pending?: HeldCall[];
    drafts?: DraftOut[];
    hops?: number;
}

export interface EventSource {
    collection: string;
    id: string;
    title: string;
    ref?: string;
    leadId?: string | null;
    doc?: Record<string, unknown> | null;
}

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/** A short, safe copy of a document for the prompt: no long arrays, no secrets. */
export function trimDoc(doc: Record<string, unknown> | null | undefined): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    if (!doc) return out;
    for (const [k, v] of Object.entries(doc)) {
        if (/token|secret|password|bank|ifsc|pan$|aadhaar/i.test(k)) continue;
        if (v && typeof (v as any).toMillis === "function") { out[k] = new Date((v as any).toMillis()).toISOString(); continue; }
        const s = JSON.stringify(v);
        if (s === undefined || s.length > 600) continue;
        out[k] = v;
    }
    return out;
}

// ---------------------------------------------------------------------------
// Raising an event
// ---------------------------------------------------------------------------

/** Wakes every matching chain for one event. Returns the task ids it started. */
export async function raiseEvent(event: string, src: EventSource): Promise<string[]> {
    if (await enginePaused()) return [];
    const cards = await loadLiveCards();
    const chains = chainsFor(cards, event);
    if (!chains.size) return [];
    const started: string[] = [];
    for (const [chain, list] of chains) {
        const first = list[0]!;
        const id = taskId(`${src.collection}_${src.id}_${event}`, chain);
        const ref = db.collection(TASKS).doc(id);
        const fresh = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const prev = snap.data() as TaskDoc | undefined;
            if (prev && Date.now() - (prev.updatedAt || 0) < DEDUPE_MS) return false;
            if (prev && prev.status === "waiting_person") return false; // a person is still deciding
            const doc: TaskDoc = {
                title: src.title.slice(0, 120), ref: src.ref || "", agentId: first.id, status: "queued", note: `Woken by ${event}`,
                path: [], updatedAt: Date.now(), event, team: first.team, leadId: src.leadId || null,
                source: { collection: src.collection, id: src.id }, context: JSON.stringify(trimDoc(src.doc)).slice(0, 6000),
                cards: [], pending: [], drafts: [], hops: 0,
            };
            tx.set(ref, plain(doc));
            return true;
        });
        if (!fresh) continue;
        started.push(id);
        // Cards of the same chain that all wake on this event run one after another.
        await runChain(ref, list, cards);
    }
    return started;
}

/** Runs `queue` in order on one task, then keeps handing over to the next step while steps finish. */
async function runChain(ref: FirebaseFirestore.DocumentReference, queue: EngineCard[], cards: EngineCard[]): Promise<void> {
    const todo = [...queue];
    let hops = 0;
    while (todo.length && hops < MAX_CHAIN_HOPS) {
        const card = todo.shift()!;
        hops++;
        const status = await runCardOnTask(ref, card);
        if (status === "stuck") {
            await escalate(ref, card, cards);
            return;
        }
        if (status !== "done") return; // waiting for a person
        if (!todo.length) {
            const next = nextInChain(cards, card);
            if (next) todo.push(next);
        }
    }
}

/** A stuck worker goes to its head once (if that head is on and takes stuck tasks). */
async function escalate(ref: FirebaseFirestore.DocumentReference, card: EngineCard, cards: EngineCard[]): Promise<void> {
    const head = cards.find((c) => c.id === card.reportsTo);
    if (!head || !isLive(head) || !head.wakesOn.includes(STUCK_EVENT) || head.id === card.id) return;
    await runCardOnTask(ref, head);
}

// ---------------------------------------------------------------------------
// Running one card
// ---------------------------------------------------------------------------

async function takeRun(card: EngineCard): Promise<{ ok: true } | { ok: false; reason: string }> {
    const ref = db.collection("agent_usage").doc(todayIst());
    return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const runs = Number(snap.get(`runs.${card.id}`)) || 0;
        const can = canRun(card, runs);
        if (!can.ok) return can;
        tx.set(ref, { runs: { [card.id]: runs + 1 }, updated_at: FieldValue.serverTimestamp() }, { merge: true });
        return can;
    });
}

async function engineActor(card: EngineCard): Promise<Actor> {
    // Runs with admin reach (the card's own tool list is the real limit); undo records go to its owner.
    return { uid: card.humanOwner || "agent-engine", role: "admin", name: card.name, email: "" };
}

async function runCardOnTask(ref: FirebaseFirestore.DocumentReference, card: EngineCard): Promise<TaskStatus> {
    const snap = await ref.get();
    const task = snap.data() as TaskDoc;
    const path = appendPath(task.path, card.id);
    const slot = await takeRun(card);
    if (!slot.ok) {
        await ref.update({ agentId: card.id, status: "stuck", note: slot.reason, path, updatedAt: Date.now() });
        return "stuck";
    }
    await ref.update({ agentId: card.id, status: "working", note: `${card.name} picked it up`, waitingFor: FieldValue.delete(), path, updatedAt: Date.now() });

    let out: CardRun;
    try {
        out = await runCard(card, { ...task, path }, ref.id, async (note) => {
            await ref.update({ note: note.slice(0, 140), updatedAt: Date.now() });
        });
    } catch (err: any) {
        console.error(`[agentEngine] ${card.id} failed`, err);
        const note = err?.code === "resource-exhausted" ? "Today's AI budget is used up" : `Could not finish: ${String(err?.message || err).slice(0, 100)}`;
        await ref.update({ status: "stuck", note, updatedAt: Date.now() });
        return "stuck";
    }

    const status = finalStatus(card, out.outcome);
    const firstLine = (out.text.split("\n").find((l) => l.trim()) || `${card.name} finished`).trim().slice(0, 140);
    const reasons = [...out.held.map((h) => h.summary), ...out.drafts.map((d) => d.label)];
    const stepCard: StepCard = { agentId: card.id, name: card.name, status, output: out.text.slice(0, 4000), at: Date.now(), costUsd: Number(out.costUsd.toFixed(5)) };
    const patch: Record<string, unknown> = {
        status,
        note: status === "stuck" ? `Stuck: ${firstLine}` : firstLine,
        updatedAt: Date.now(),
        hops: FieldValue.increment(1),
        cards: FieldValue.arrayUnion(plain(stepCard)),
    };
    if (out.held.length) patch.pending = FieldValue.arrayUnion(...plain(out.held));
    if (out.drafts.length) patch.drafts = FieldValue.arrayUnion(...plain(out.drafts));
    if (status === "waiting_person") patch.waitingFor = waitingLabel(card, reasons.length ? reasons : ["checks this step"]);
    await ref.update(patch);
    return status;
}

interface CardRun { text: string; held: HeldCall[]; drafts: DraftOut[]; outcome: RunOutcome; costUsd: number }

function costOf(model: string, u: Anthropic.Usage): number {
    const p = PRICES[model] || PRICES["claude-haiku-5-5"]!;
    return (u.input_tokens || 0) * p.input + (u.output_tokens || 0) * p.output + (u.cache_read_input_tokens || 0) * p.cacheRead + (u.cache_creation_input_tokens || 0) * p.cacheWrite;
}

export function cardPrompt(card: EngineCard): string {
    const trust = {
        look: "You only read.",
        tidy: "You may make small edits inside Bill Pro (each can be undone).",
        draft: "You prepare; a person approves every change you make.",
        act: "",
    }[card.trust];
    return [
        `You are the "${card.name}" agent${card.team ? ` of the ${card.team} team` : ""} (${card.level}${card.step ? `, step ${card.step}` : ""}).`,
        `Your job: ${card.does}`,
        trust,
        card.needsPerson ? "A person decides after your step: prepare everything they need to decide quickly." : "",
        card.instructions ? `Extra instructions from the admin:\n${String(card.instructions).slice(0, 2000)}` : "",
    ].filter(Boolean).join("\n");
}

function taskBrief(task: TaskDoc): string {
    const prior = (task.cards || []).slice(-6).map((c) => `• ${c.name} (${c.status}): ${c.output.slice(0, 600)}`).join("\n");
    return [
        `Task: ${task.title}${task.ref ? ` (${task.ref})` : ""}`,
        `Event: ${task.event}`,
        task.leadId ? `lead_id: ${task.leadId}` : "",
        task.brief ? `Brief from the previous team:\n${task.brief}` : "",
        task.context && task.context !== "{}" ? `Record:\n${task.context}` : "",
        prior ? `Earlier steps on this task:\n${prior}` : "",
        `Now: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" })} (IST).`,
        "Do your step now.",
    ].filter(Boolean).join("\n\n");
}

async function runCard(card: EngineCard, task: TaskDoc, taskIdValue: string, progress: (note: string) => Promise<void>): Promise<CardRun> {
    const { ref: budgetRef } = await checkBudget();
    const model = MODELS.has(card.model) ? card.model : "claude-haiku-5-5";
    const toolNames = usableTools(card, TOOL_KINDS);
    const tools = toolNames.map((n) => TOOL_BY_NAME.get(n)!.definition);
    const actor = await engineActor(card);
    const ctx: ToolRunContext = { actor, sessionId: `agent_task:${taskIdValue}` };
    const client = new Anthropic({ apiKey: anthropicApiKey.value() });
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: taskBrief(task) }];
    const held: HeldCall[] = [];
    const drafts: DraftOut[] = [];
    const outcome: RunOutcome = { held: 0, drafts: 0, errors: 0, toolsRun: 0, failed: false };
    let spent = 0, tin = 0, tout = 0, text = "";

    try {
        for (let call = 0; call < MAX_MODEL_CALLS; call++) {
            const isSonnet = model.startsWith("claude-sonnet");
            const params = {
                model,
                max_tokens: 8000,
                thinking: { type: "adaptive" },
                output_config: { effort: card.level === "worker" ? "low" : "medium" },
                system: [
                    { type: "text", text: ENGINE_PROMPT },
                    { type: "text", text: cardPrompt(card), cache_control: { type: "ephemeral" } },
                ],
                ...(tools.length ? { tools } : {}),
                messages,
                // Sonnet: if a safety check declines, the API retries on a fallback model inside the same call.
                ...(isSonnet ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
            };
            const res = (await (isSonnet ? client.beta.messages.create(params as any) : client.messages.create(params as any))) as unknown as Anthropic.Message;
            spent += costOf(model, res.usage);
            tin += (res.usage.input_tokens || 0) + (res.usage.cache_read_input_tokens || 0) + (res.usage.cache_creation_input_tokens || 0);
            tout += res.usage.output_tokens || 0;
            messages.push({ role: "assistant", content: res.content as Anthropic.ContentBlockParam[] });
            const said = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
            if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
                text = said || (res.stop_reason === "refusal" ? "Declined this step." : "The answer got too long.");
                outcome.failed = true;
                break;
            }
            const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
            if (res.stop_reason !== "tool_use" || !uses.length) { text = said; break; }
            if (said) await progress(said.split("\n")[0]!);

            const results: Anthropic.ToolResultBlockParam[] = [];
            for (const use of uses) {
                const tool = TOOL_BY_NAME.get(use.name);
                const input = (use.input || {}) as any;
                const risky = tool?.isRiskyFor ? await tool.isRiskyFor(input, ctx) : false;
                const gate = gateTool(card, use.name, tool?.kind, risky);
                if (gate.action === "deny" || !tool) {
                    results.push({ type: "tool_result", tool_use_id: use.id, content: gate.action === "deny" ? gate.reason : "Unknown tool.", is_error: true });
                    continue;
                }
                if (gate.action === "hold") {
                    const preview = tool.preview ? await tool.preview(input, ctx) : { ok: true, summary: tool.describe(input) };
                    if (!preview.ok) { results.push({ type: "tool_result", tool_use_id: use.id, content: preview.summary, is_error: true }); continue; }
                    held.push({ agentId: card.id, tool: use.name, input, summary: preview.summary });
                    outcome.held++;
                    results.push({ type: "tool_result", tool_use_id: use.id, content: `Held for a person's approval: ${preview.summary}. It is not done yet; mention it in your card and carry on.` });
                    continue;
                }
                await progress(tool.describe(input));
                try {
                    const r = await tool.run(input, ctx);
                    outcome.toolsRun++;
                    if (r.isError) outcome.errors++;
                    if (gate.action === "draft" && !r.isError) {
                        drafts.push({ agentId: card.id, tool: use.name, label: r.label, ...(r.uiAction ? { uiAction: r.uiAction } : {}), result: r.result });
                        outcome.drafts++;
                    }
                    results.push({ type: "tool_result", tool_use_id: use.id, content: clip(JSON.stringify(r.result), 6000), ...(r.isError ? { is_error: true } : {}) });
                } catch (err: any) {
                    outcome.toolsRun++;
                    outcome.errors++;
                    results.push({ type: "tool_result", tool_use_id: use.id, content: `Tool failed: ${err?.message || "unknown error"}`, is_error: true });
                }
            }
            messages.push({ role: "user", content: results });
            if (call === MAX_MODEL_CALLS - 1) { text = "Ran out of steps before finishing."; outcome.failed = true; }
        }
    } finally {
        await addSpend(budgetRef, spent, { in: tin, out: tout }).catch((e) => console.warn("[agentEngine] spend log failed", e));
        if (spent > 0) {
            await db.collection("agent_usage").doc(todayIst()).set({ spend_usd: { [card.id]: FieldValue.increment(spent) } }, { merge: true }).catch(() => undefined);
        }
    }
    return { text, held, drafts, outcome, costUsd: spent };
}

// ---------------------------------------------------------------------------
// Bill Pro events
// ---------------------------------------------------------------------------

function leadTitle(l: Record<string, any>, what: string): string {
    const who = l.company || l.organization || l.name || "Lead";
    const qty = l.required_quantity ? ` · ${l.required_quantity} pcs` : "";
    return `${who}${l.event_name ? ` · ${l.event_name}` : ""}${qty} · ${what}`;
}

const EVENT_WORDS: Record<string, string> = {
    "lead.created": "new enquiry", "campaign.lead": "campaign lead", "lead.stage_changed": "stage changed", "lead.won": "won",
    "lead.lost": "lost", "lead.followup_due": "follow-up due", "job.stage_changed": "production step", "job.qc_failed": "QC failed",
    "job.delivered": "delivered", "design.approved": "design approved",
};

export const agentOnLeadWrite = onDocumentWritten({ document: "leads/{leadId}", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (event) => {
    const before = event.data?.before.exists ? (event.data.before.data() as Record<string, any>) : null;
    const after = event.data?.after.exists ? (event.data.after.data() as Record<string, any>) : null;
    const events = leadEvents(before, after);
    if (!events.length || !after) return;
    const id = event.params.leadId;
    for (const ev of events) {
        await raiseEvent(ev, { collection: "leads", id, leadId: id, title: leadTitle(after, EVENT_WORDS[ev] || ev), ref: after.lead_number ? `#${after.lead_number}` : "", doc: after });
    }
});

export const agentOnQuotationSaved = onDocumentCreated({ document: "quotations/{id}", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (event) => {
    const q = event.data?.data() as Record<string, any> | undefined;
    if (!q) return;
    await raiseEvent("quotation.saved", { collection: "quotations", id: event.params.id, leadId: q.lead_id || q.leadId || null, title: `Quotation ${q.number || ""} · ${q.customer_name || ""}`.trim(), ref: q.number ? String(q.number) : "", doc: q });
});

export const agentOnExpenseAdded = onDocumentCreated({ document: "expenses/{id}", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (event) => {
    const e = event.data?.data() as Record<string, any> | undefined;
    if (!e) return;
    await raiseEvent("expense.added", { collection: "expenses", id: event.params.id, title: `Expense ₹${Number(e.paid ?? e.amount) || 0} · ${e.purpose || ""}`, doc: e });
});

export const agentOnLeaveRequested = onDocumentCreated({ document: "leave_requests/{id}", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (event) => {
    const l = event.data?.data() as Record<string, any> | undefined;
    if (!l) return;
    await raiseEvent("leave.requested", { collection: "leave_requests", id: event.params.id, title: `Leave · ${l.name || "team member"} · ${l.from} to ${l.to}`, doc: l });
});

export const agentOnBankStatement = onDocumentCreated({ document: "bank_statements/{id}", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (event) => {
    const b = event.data?.data() as Record<string, any> | undefined;
    if (!b) return;
    await raiseEvent("bank.statement_uploaded", { collection: "bank_statements", id: event.params.id, title: `Bank statement · ${b.line_count || 0} lines${b.from ? ` · ${b.from} to ${b.to}` : ""}`, doc: { file_name: b.file_name, line_count: b.line_count, from: b.from, to: b.to, statement_id: event.params.id } });
});

/** A task made by create_task (kickoff) starts the target team's first hand-over step. */
export const agentOnTaskHandedOver = onDocumentCreated({ document: `${TASKS}/{id}`, region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (event) => {
    const t = event.data?.data() as TaskDoc & { kickoff?: boolean };
    if (!t?.kickoff || t.status !== "queued" || !t.team) return;
    if (await enginePaused()) return;
    const cards = await loadLiveCards();
    const first = cards
        .filter((c) => c.team === t.team && c.level === "worker" && c.wakesOn.includes(HANDOFF_EVENT))
        .sort((a, b) => a.step - b.step)[0] || cards.find((c) => c.id === `${t.team}-head` && c.wakesOn.includes(HANDOFF_EVENT));
    const ref = event.data!.ref;
    if (!first) {
        await ref.update({ note: `No ${t.team} agent is switched on; waiting for a person`, status: "waiting_person", waitingFor: `${t.team} team`, updatedAt: Date.now() });
        return;
    }
    await runChain(ref, [first], cards);
});

/** Follow-ups that fell due: one task per lead and due time. */
export const agentFollowupScan = onSchedule({ schedule: "every 30 minutes", timeZone: "Asia/Kolkata", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 540, memory: "512MiB" }, async () => {
    if (await enginePaused()) return;
    const cards = await loadLiveCards();
    if (!chainsFor(cards, "lead.followup_due").size) return;
    const now = Date.now();
    const snap = await db.collection("leads").where("next_follow_up_date", "<=", new Date(now)).get();
    for (const d of snap.docs.slice(0, 50)) {
        const l = d.data() as Record<string, any>;
        if (!followupDue(l, now)) continue;
        await d.ref.update({ agent_followup_fired_for: toMs(l.next_follow_up_date) });
        await raiseEvent("lead.followup_due", { collection: "leads", id: `${d.id}_${toMs(l.next_follow_up_date)}`, leadId: d.id, title: leadTitle(l, "follow-up due"), doc: l });
    }
});

export const agentDaily = onSchedule({ schedule: "0 9 * * *", timeZone: "Asia/Kolkata", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 540, memory: "512MiB" }, async () => {
    const day = todayIst();
    await raiseEvent("schedule.daily", { collection: "schedule", id: `daily_${day}`, title: `Morning round · ${day}` });
});

export const agentWeekly = onSchedule({ schedule: "0 9 * * 1", timeZone: "Asia/Kolkata", region: REGION, secrets: [anthropicApiKey], timeoutSeconds: 540, memory: "512MiB" }, async () => {
    const day = todayIst();
    await raiseEvent("schedule.weekly", { collection: "schedule", id: `weekly_${day}`, title: `Weekly review · ${day}` });
});

// ---------------------------------------------------------------------------
// A person decides on a waiting task
// ---------------------------------------------------------------------------

/**
 * approve: runs the held changes as the approving person (their role must allow each one),
 *          marks the drafts as seen (the person still sends or saves them on their own screen),
 *          and hands the task to the next step.
 * stop:    closes the task; nothing held is done.
 */
export const decideAgentTask = onCall({ region: REGION, cors: true, secrets: [anthropicApiKey], timeoutSeconds: 300, memory: "512MiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
    const { taskId: id, decision } = (request.data || {}) as { taskId?: string; decision?: "approve" | "stop" };
    if (!id || (decision !== "approve" && decision !== "stop")) throw new HttpsError("invalid-argument", "Give taskId and decision approve or stop.");
    const user = (await db.collection("users").doc(request.auth.uid).get()).data() as any;
    if (!user || user.is_active === false) throw new HttpsError("permission-denied", "Your account is not active.");
    const ref = db.collection(TASKS).doc(String(id));
    const task = (await ref.get()).data() as TaskDoc | undefined;
    if (!task) throw new HttpsError("not-found", "Task not found.");
    if (task.status !== "waiting_person") throw new HttpsError("failed-precondition", "This task is not waiting for a person.");
    const card = (await db.collection("agent_registry").doc(task.agentId).get()).data() as EngineCard | undefined;
    const role = String(user.role || "user").toLowerCase();
    if (role !== "admin" && card?.humanOwner !== request.auth.uid) throw new HttpsError("permission-denied", "Only the agent's owner or an admin decides this.");
    const actor: Actor = { uid: request.auth.uid, role, name: String(user.name || "Team member"), email: String(user.email || "") };

    if (decision === "stop") {
        await ref.update({ status: "done", note: `Stopped by ${actor.name}`, waitingFor: FieldValue.delete(), pending: [], decidedBy: actor.uid, updatedAt: Date.now() });
        return { ok: true, status: "done" };
    }

    const done: string[] = [];
    for (const h of task.pending || []) {
        const tool = TOOL_BY_NAME.get(h.tool);
        if (!tool || !roleAllowed(tool, role)) { done.push(`Skipped (your role can't): ${h.summary}`); continue; }
        try {
            const r = await tool.run(h.input, { actor, sessionId: `agent_task:${id}`, approved: true });
            done.push(r.label);
        } catch (err: any) {
            done.push(`Failed: ${h.summary} (${err?.message || "error"})`);
        }
    }
    await ref.update({
        status: "done", note: done.length ? done.join("; ").slice(0, 140) : `Approved by ${actor.name}`, waitingFor: FieldValue.delete(),
        pending: [], decidedBy: actor.uid, approvedResults: done, updatedAt: Date.now(),
    });
    if (card && !(await enginePaused())) {
        const cards = await loadLiveCards();
        const next = nextInChain(cards, { ...card, id: task.agentId });
        if (next) await runChain(ref, [next], cards);
    }
    return { ok: true, results: done };
});
