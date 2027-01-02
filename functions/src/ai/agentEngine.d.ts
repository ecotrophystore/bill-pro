import { type EngineCard, type ToolKind } from "./agentEngineCore.js";
export declare const TOOL_KINDS: ReadonlyMap<string, ToolKind>;
export interface EventSource {
    collection: string;
    id: string;
    title: string;
    ref?: string;
    leadId?: string | null;
    doc?: Record<string, unknown> | null;
}
/** A short, safe copy of a document for the prompt: no long arrays, no secrets. */
export declare function trimDoc(doc: Record<string, unknown> | null | undefined): Record<string, unknown>;
/** Wakes every matching chain for one event. Returns the task ids it started. */
export declare function raiseEvent(event: string, src: EventSource): Promise<string[]>;
export declare function cardPrompt(card: EngineCard): string;
export declare const agentOnLeadWrite: import("firebase-functions").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").Change<import("firebase-functions/v2/firestore").DocumentSnapshot> | undefined, {
    leadId: string;
}>>;
export declare const agentOnQuotationSaved: import("firebase-functions").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    id: string;
}>>;
export declare const agentOnExpenseAdded: import("firebase-functions").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    id: string;
}>>;
export declare const agentOnLeaveRequested: import("firebase-functions").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    id: string;
}>>;
export declare const agentOnBankStatement: import("firebase-functions").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    id: string;
}>>;
/** A task made by create_task (kickoff) starts the target team's first hand-over step. */
export declare const agentOnTaskHandedOver: import("firebase-functions").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    id: string;
}>>;
/** Follow-ups that fell due: one task per lead and due time. */
export declare const agentFollowupScan: import("firebase-functions/v2/scheduler").ScheduleFunction;
export declare const agentDaily: import("firebase-functions/v2/scheduler").ScheduleFunction;
export declare const agentWeekly: import("firebase-functions/v2/scheduler").ScheduleFunction;
/**
 * approve: runs the held changes as the approving person (their role must allow each one),
 *          marks the drafts as seen (the person still sends or saves them on their own screen),
 *          and hands the task to the next step.
 * stop:    closes the task; nothing held is done.
 */
export declare const decideAgentTask: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    ok: boolean;
    status: string;
    results?: never;
} | {
    ok: boolean;
    results: string[];
    status?: never;
}>, unknown>;
//# sourceMappingURL=agentEngine.d.ts.map