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
export declare const SCREEN_ONLY_TOOLS: Set<string>;
/** UI tools whose output a person sends or saves (WhatsApp draft, pre-filled invoice/quotation). */
export declare const PERSON_FINISHES_TOOLS: Set<string>;
/** Hand-over and alert tools: they change no business record, so a Look card may hold them. */
export declare const SIGNAL_TOOLS: Set<string>;
/** Tools that need an outside account Bill Pro does not have yet. Cards holding them stay off. */
export declare const BLOCKED_TOOLS: Record<string, string>;
/** Events the engine turns into their own task instead of waking cards from a lead. */
export declare const HANDOFF_EVENT = "task.handoff";
export declare const STUCK_EVENT = "task.stuck";
export declare const LEVEL_RANK: Record<Level, number>;
export declare function isLive(c: EngineCard): boolean;
/** Enabled cards that wake on this event, in running order (team, then step). */
export declare function matchCards(cards: EngineCard[], event: string): EngineCard[];
/** One task per chain: a team's workers share one task; heads, managers and the chief get their own. */
export declare function chainKey(c: Pick<EngineCard, "id" | "team" | "level">): string;
/** Matching cards grouped by the task they will run on. Inside a chain, the first card runs first. */
export declare function chainsFor(cards: EngineCard[], event: string): Map<string, EngineCard[]>;
/** The tools a card is given: only its own, only ones that exist and work without a screen, only reads for Look. */
export declare function usableTools(card: EngineCard, kinds: ReadonlyMap<string, ToolKind>): string[];
/** Tools on the card that the engine does not have, so the card cannot be switched on. */
export declare function missingEngineTools(card: Pick<EngineCard, "tools">, kinds: ReadonlyMap<string, ToolKind>): string[];
export type Gate = {
    action: "run";
}
/** Run it; its output is a draft a person finishes (sends / saves / approves). The task waits for them. */
 | {
    action: "draft";
    reason: string;
}
/** Don't run it; keep the call for a person's Approve. */
 | {
    action: "hold";
    reason: string;
} | {
    action: "deny";
    reason: string;
};
export declare function gateTool(card: EngineCard, tool: string, kind: ToolKind | undefined, riskyForInput?: boolean): Gate;
export declare function canRun(card: EngineCard, runsToday: number): {
    ok: true;
} | {
    ok: false;
    reason: string;
};
export interface RunOutcome {
    held: number;
    drafts: number;
    errors: number;
    toolsRun: number;
    /** The model could not finish (error, refusal, step limit). */
    failed: boolean;
}
export declare function finalStatus(card: Pick<EngineCard, "needsPerson">, o: RunOutcome): TaskStatus;
/** The next enabled step in the same team that takes hand-overs. */
export declare function nextInChain(cards: EngineCard[], current: EngineCard): EngineCard | undefined;
export declare function appendPath(path: readonly string[] | undefined, agentId: string): string[];
/** Who a task waits for, in words for the dashboard. */
export declare function waitingLabel(card: EngineCard, reasons: string[]): string;
type Doc = Record<string, any>;
/** Events a lead write raises. A lead's stage is `status`; won/lost is `leadStatus` (or the Lost stage). */
export declare function leadEvents(before: Doc | null | undefined, after: Doc | null | undefined): string[];
/** A follow-up is due when its time has passed and no task was raised for that same time yet. */
export declare function followupDue(lead: Doc, nowMs: number): boolean;
export declare function toMs(v: any): number;
/** Stable task id: one per event source and chain, so a repeat event updates instead of piling up. */
export declare function taskId(sourceKey: string, chain: string): string;
export {};
//# sourceMappingURL=agentEngineCore.d.ts.map