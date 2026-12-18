/**
 * Server-side versions of the lead writes the web app makes (pipeline board, side panel, notes),
 * so the Bill Pro agent writes exactly the same fields the UI does.
 *
 * Mirrors:
 *  - executeManualStageMove   (src/services/stageNotificationService.ts) — without sending messages
 *  - follow-up fields         (src/components/Pipeline/DealSidePanel.tsx)
 *  - createLeadNote           (src/services/leadNoteService.ts)
 *
 * Every write records what it changed in an UndoRecorder so the agent can offer "Undo".
 */
import { type DocumentReference } from "firebase-admin/firestore";
export interface Actor {
    uid: string;
    name: string;
    email: string;
    role: string;
}
/** Snapshot of documents before an agent write, so the write can be reverted. */
export declare class UndoRecorder {
    private before;
    private created;
    /** Remember a document's current contents (once) before changing it. */
    capture(ref: DocumentReference): Promise<void>;
    /** Remember a document the write created, so undo can delete it. */
    markCreated(ref: DocumentReference): void;
    isEmpty(): boolean;
    /** Saves the undo record and returns its id. */
    save(actor: Actor, sessionId: string, toolName: string, label: string): Promise<string>;
}
/** Reverts an agent action saved by UndoRecorder.save(). */
export declare function undoAgentActionById(actionId: string, uid: string): Promise<string>;
export interface StageRef {
    id: string;
    label: string;
    required_fields?: string[];
}
/** Moves a lead to another stage without messaging the customer (same fields as the pipeline board). */
export declare function moveLeadStage(params: {
    leadId: string;
    lead: Record<string, any>;
    fromStage: StageRef;
    toStage: StageRef;
    pipelineId: string;
    reason?: string | undefined;
    actor: Actor;
    undo: UndoRecorder;
}): Promise<void>;
/** Sets the next follow-up on a lead (same fields as the deal side panel). */
export declare function setLeadFollowUp(params: {
    leadId: string;
    when: Date;
    note?: string | undefined;
    actor: Actor;
    undo: UndoRecorder;
}): Promise<void>;
/** Adds a note to a lead (same shape as createLeadNote in the web app). */
export declare function addLeadNote(params: {
    leadId: string;
    lead: Record<string, any>;
    content: string;
    actor: Actor;
    undo: UndoRecorder;
}): Promise<void>;
//# sourceMappingURL=leadWrites.d.ts.map