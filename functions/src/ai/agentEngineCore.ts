/**
 * Agent engine rules, with no Firebase or Claude in them so they can be unit tested.
 *
 * The engine (agentEngine.ts) asks these functions:
 *  - which enabled cards wake on an event (matchCards, chainsFor)
 *  - which tools a card may be given (usableTools)
 *  - what to do with each tool call Claude makes (gateTool): run it, keep its result as a
 *    draft for a person, hold it for a person's approval, or refuse it
 *  - whether the card still has runs left today (canRun)
 *  - which status the task ends in (finalStatus) and who gets it next (nextInChain)
 *
 * Safety is decided here, not in the prompt. No rule lets an agent send WhatsApp or email,
 * or save an invoice, payment, salary or access change.
 */

export type Trust = "look" | "tidy" | "draft" | "act";
export type Level = "worker" | "head" | "manager" | "chief";
export type TaskStatus = "queued" | "working" | "waiting_person" | "stuck" | "done";
/** Same kinds as agentTools.ts, plus "draft": writes a draft a person approves, never a final record. */
export type ToolKind = "read" | "write" | "risky" | "ui" | "draft";

/** A card as stored in Firestore `agent_registry` (src/utils/agentRegistry.ts AgentCard, plus admin fields). */
export interface EngineCard {
    id: string;
    name: string;
    team: string | null;
    level: Level;
    reportsTo: string | null;
    step: number;
    does: string;
    wakesOn: string[];
    tools: string[];
    trust: Trust;
    needsPerson: boolean;
    model: string;
    dailyRunLimit: number;
    enabled: boolean;
    archived?: boolean;
    /** uid of the person who approves this card's drafts. */
    humanOwner?: string;
    /** Extra brief an admin wrote for the card. */
    instructions?: string;
}

/** Tools that need a browser on screen; the engine runs without one. */
export const SCREEN_ONLY_TOOLS = new Set(["open_page", "open_lead", "operate_screen", "fill_lead_form"]);

/** UI tools whose output a person sends or saves (WhatsApp draft, pre-filled invoice/quotation). */
export const PERSON_FINISHES_TOOLS = new Set(["draft_whatsapp_message", "prefill_document"]);

/** Hand-over and alert tools: they change no business record, so a Look card may hold them. */
export const SIGNAL_TOOLS = new Set(["create_task", "raise_andon"]);

/** Tools that need an outside account Bill Pro does not have yet. Cards holding them stay off. */
export const BLOCKED_TOOLS: Record<string, string> = {
    read_bank_lines: "needs bank statement import (no bank account feed in Bill Pro yet)",
    read_ads: "needs Meta Ads reporting access (ads account token with ads_read)",
    send_meta_event: "needs the Meta Conversions API dataset and token; also sends data outside Bill Pro",
    search_story_library: "the Story library (finished-trophy photos with customer OK) is not built yet",
};

/** Events the engine turns into their own task instead of waking cards from a lead. */
export const HANDOFF_EVENT = "task.handoff";
export const STUCK_EVENT = "task.stuck";

export const LEVEL_RANK: Record<Level, number> = { worker: 0, head: 1, manager: 2, chief: 3 };

export function isLive(c: EngineCard): boolean {
    return c.enabled === true && c.archived !== true && c.trust !== "act";
}

/** Enabled cards that wake on this event, in running order (team, then step). */
export function matchCards(cards: EngineCard[], event: string): EngineCard[] {
    return cards
        .filter((c) => isLive(c) && Array.isArray(c.wakesOn) && c.wakesOn.includes(event))
        .sort((a, b) => chainKey(a).localeCompare(chainKey(b)) || LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.step - b.step || a.id.localeCompare(b.id));
}

/** One task per chain: a team's workers share one task; heads, managers and the chief get their own. */
export function chainKey(c: Pick<EngineCard, "id" | "team" | "level">): string {
    return c.level === "worker" && c.team ? c.team : c.id;
}

/** Matching cards grouped by the task they will run on. Inside a chain, the first card runs first. */
export function chainsFor(cards: EngineCard[], event: string): Map<string, EngineCard[]> {
    const out = new Map<string, EngineCard[]>();
    for (const c of matchCards(cards, event)) {
        const k = chainKey(c);
        out.set(k, [...(out.get(k) || []), c]);
    }
    return out;
}

/** The tools a card is given: only its own, only ones that exist and work without a screen, only reads for Look. */
export function usableTools(card: EngineCard, kinds: ReadonlyMap<string, ToolKind>): string[] {
    return card.tools.filter((t) => {
        const kind = kinds.get(t);
        if (!kind || SCREEN_ONLY_TOOLS.has(t) || t in BLOCKED_TOOLS) return false;
        return card.trust === "look" ? kind === "read" || SIGNAL_TOOLS.has(t) : true;
    });
}

/** Tools on the card that the engine does not have, so the card cannot be switched on. */
export function missingEngineTools(card: Pick<EngineCard, "tools">, kinds: ReadonlyMap<string, ToolKind>): string[] {
    return card.tools.filter((t) => !kinds.has(t) || t in BLOCKED_TOOLS);
}

export type Gate =
    | { action: "run" }
    /** Run it; its output is a draft a person finishes (sends / saves / approves). The task waits for them. */
    | { action: "draft"; reason: string }
    /** Don't run it; keep the call for a person's Approve. */
    | { action: "hold"; reason: string }
    | { action: "deny"; reason: string };

export function gateTool(card: EngineCard, tool: string, kind: ToolKind | undefined, riskyForInput = false): Gate {
    if (!kind) return { action: "deny", reason: `There is no tool called ${tool}.` };
    if (!card.tools.includes(tool)) return { action: "deny", reason: `${tool} is not one of this agent's tools.` };
    if (SCREEN_ONLY_TOOLS.has(tool)) return { action: "deny", reason: `${tool} needs a person's screen.` };
    if (tool in BLOCKED_TOOLS) return { action: "deny", reason: `${tool} is not available: ${BLOCKED_TOOLS[tool]}.` };
    if (card.trust === "act") return { action: "deny", reason: "Act is for people only." };
    if (card.trust === "look") return kind === "read" || SIGNAL_TOOLS.has(tool) ? { action: "run" } : { action: "deny", reason: "A Look agent can only read." };
    if (kind === "read") return { action: "run" };
    if (kind === "risky" || riskyForInput) return { action: "hold", reason: "Money, stock or closing a deal: a person approves first." };
    if (kind === "ui") {
        return PERSON_FINISHES_TOOLS.has(tool)
            ? { action: "draft", reason: tool === "draft_whatsapp_message" ? "A person reads and sends the message." : "A person checks and saves the document." }
            : { action: "deny", reason: `${tool} needs a person's screen.` };
    }
    if (kind === "draft") return { action: "draft", reason: "A person approves the draft." };
    // kind === "write"
    return card.trust === "draft" ? { action: "hold", reason: "This agent prepares changes; a person approves them." } : { action: "run" };
}

export function canRun(card: EngineCard, runsToday: number): { ok: true } | { ok: false; reason: string } {
    if (!isLive(card)) return { ok: false, reason: `${card.name} is switched off.` };
    const limit = Math.max(0, Math.floor(Number(card.dailyRunLimit) || 0));
    if (runsToday >= limit) return { ok: false, reason: `${card.name} has used all ${limit} runs for today.` };
    return { ok: true };
}

export interface RunOutcome {
    held: number;
    drafts: number;
    errors: number;
    toolsRun: number;
    /** The model could not finish (error, refusal, step limit). */
    failed: boolean;
}

export function finalStatus(card: Pick<EngineCard, "needsPerson">, o: RunOutcome): TaskStatus {
    if (o.failed) return "stuck";
    if (o.held > 0 || o.drafts > 0 || card.needsPerson) return "waiting_person";
    if (o.errors > 0 && o.toolsRun === o.errors) return "stuck";
    return "done";
}

/** The next enabled step in the same team that takes hand-overs. */
export function nextInChain(cards: EngineCard[], current: EngineCard): EngineCard | undefined {
    if (!current.team || current.level !== "worker") return undefined;
    return cards
        .filter((c) => isLive(c) && c.team === current.team && c.level === "worker" && c.step > current.step && c.wakesOn.includes(HANDOFF_EVENT))
        .sort((a, b) => a.step - b.step)[0];
}

export function appendPath(path: readonly string[] | undefined, agentId: string): string[] {
    const p = Array.isArray(path) ? [...path] : [];
    if (p[p.length - 1] !== agentId) p.push(agentId);
    return p.slice(-60);
}

/** Who a task waits for, in words for the dashboard. */
export function waitingLabel(card: EngineCard, reasons: string[]): string {
    const first = reasons[0] || "A person decides";
    const who = card.team ? `${card.team[0]!.toUpperCase()}${card.team.slice(1)} person` : "Owner";
    return `${who}: ${first}`.slice(0, 120);
}

// ---------------------------------------------------------------------------
// Bill Pro events from document changes
// ---------------------------------------------------------------------------

type Doc = Record<string, any>;

/** Events a lead write raises. A lead's stage is `status`; won/lost is `leadStatus` (or the Lost stage). */
export function leadEvents(before: Doc | null | undefined, after: Doc | null | undefined): string[] {
    if (!after) return [];
    if (after.review_status === "pending") return [];
    if (!before) {
        const ev = ["lead.created"];
        if (after.campaign || after.campaign_id || after.ad_id) ev.push("campaign.lead");
        return ev;
    }
    const ev: string[] = [];
    const stageBefore = String(before.status ?? "");
    const stageAfter = String(after.status ?? "");
    if (stageAfter && stageAfter !== stageBefore) ev.push("lead.stage_changed");
    const won = (d: Doc) => d.leadStatus === "won";
    const lost = (d: Doc) => d.leadStatus === "lost" || d.status === "lost_cancelled";
    if (won(after) && !won(before)) ev.push("lead.won");
    if (lost(after) && !lost(before)) ev.push("lead.lost");
    if (after.production_current_step_id && after.production_current_step_id !== before.production_current_step_id) ev.push("job.stage_changed");
    else if (after.production_status && after.production_status !== before.production_status && after.production_status !== "qc_failed") ev.push("job.stage_changed");
    if (after.production_status === "qc_failed" && before.production_status !== "qc_failed") ev.push("job.qc_failed");
    const delivered = (d: Doc) => d.status === "delivered" || d.production_status === "dispatched";
    if (delivered(after) && !delivered(before)) ev.push("job.delivered");
    if (after.design_status === "approved" && before.design_status !== "approved") ev.push("design.approved");
    return ev;
}

/** A follow-up is due when its time has passed and no task was raised for that same time yet. */
export function followupDue(lead: Doc, nowMs: number): boolean {
    const due = toMs(lead.next_follow_up_date);
    if (!due || due > nowMs) return false;
    if (lead.leadStatus === "won" || lead.leadStatus === "lost" || lead.status === "lost_cancelled") return false;
    return Number(lead.agent_followup_fired_for || 0) !== due;
}

export function toMs(v: any): number {
    if (!v) return 0;
    if (typeof v.toMillis === "function") return v.toMillis();
    if (typeof v.seconds === "number") return v.seconds * 1000;
    if (v instanceof Date) return v.getTime();
    if (typeof v === "number") return v;
    const parsed = Date.parse(String(v));
    return isNaN(parsed) ? 0 : parsed;
}

/** Stable task id: one per event source and chain, so a repeat event updates instead of piling up. */
export function taskId(sourceKey: string, chain: string): string {
    return `${sourceKey}__${chain}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 140);
}
