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
import { FieldValue, Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { db } from "../config.js";

export interface Actor {
    uid: string;
    name: string;
    email: string;
    role: string;
}

/** Snapshot of documents before an agent write, so the write can be reverted. */
export class UndoRecorder {
    private before = new Map<string, Record<string, unknown> | null>();
    private created: string[] = [];

    /** Remember a document's current contents (once) before changing it. */
    async capture(ref: DocumentReference): Promise<void> {
        if (this.before.has(ref.path)) return;
        const snap = await ref.get();
        this.before.set(ref.path, snap.exists ? (snap.data() as Record<string, unknown>) : null);
    }

    /** Remember a document the write created, so undo can delete it. */
    markCreated(ref: DocumentReference): void {
        this.created.push(ref.path);
    }

    isEmpty(): boolean {
        return this.before.size === 0 && this.created.length === 0;
    }

    /** Saves the undo record and returns its id. */
    async save(actor: Actor, sessionId: string, toolName: string, label: string): Promise<string> {
        const ref = db.collection("ai_agent_actions").doc();
        await ref.set({
            uid: actor.uid,
            session_id: sessionId,
            tool: toolName,
            label,
            restore: Array.from(this.before.entries()).map(([path, data]) => ({ path, data })),
            created_paths: this.created,
            undone: false,
            created_at: FieldValue.serverTimestamp(),
        });
        return ref.id;
    }
}

/** Reverts an agent action saved by UndoRecorder.save(). */
export async function undoAgentActionById(actionId: string, uid: string): Promise<string> {
    const ref = db.collection("ai_agent_actions").doc(actionId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error("That change can no longer be undone.");
    const data = snap.data() as any;
    if (data.uid !== uid) throw new Error("You can only undo your own changes.");
    if (data.undone) return `${data.label} was already undone.`;
    const ageMs = Date.now() - (data.created_at?.toMillis?.() ?? Date.now());
    if (ageMs > 24 * 60 * 60 * 1000) throw new Error("Changes can only be undone within 24 hours.");

    const batch = db.batch();
    for (const entry of data.restore || []) {
        const docRef = db.doc(entry.path);
        if (entry.data === null) batch.delete(docRef);
        else batch.set(docRef, entry.data);
    }
    for (const path of data.created_paths || []) {
        batch.delete(db.doc(path));
    }
    batch.update(ref, { undone: true, undone_at: FieldValue.serverTimestamp() });
    await batch.commit();
    return `Undid: ${data.label}`;
}

export interface StageRef {
    id: string;
    label: string;
    required_fields?: string[];
}

/** Moves a lead to another stage without messaging the customer (same fields as the pipeline board). */
export async function moveLeadStage(params: {
    leadId: string;
    lead: Record<string, any>;
    fromStage: StageRef;
    toStage: StageRef;
    pipelineId: string;
    reason?: string | undefined;
    actor: Actor;
    undo: UndoRecorder;
}): Promise<void> {
    const { leadId, lead, fromStage, toStage, pipelineId, reason, actor, undo } = params;
    const leadRef = db.collection("leads").doc(leadId);
    await undo.capture(leadRef);

    const historyEntry = {
        from_stage: fromStage.label || fromStage.id,
        to_stage: toStage.label || toStage.id,
        changed_by: actor.uid,
        changed_by_name: actor.name,
        changed_at: Timestamp.now(),
        note: reason || `Moved to ${toStage.label} by Bill Pro AI`,
        notification_triggered: false,
    };

    const update: Record<string, unknown> = {
        pipeline_id: pipelineId,
        status: toStage.id,
        stage_history: [historyEntry, ...(Array.isArray(lead.stage_history) ? lead.stage_history : [])],
        stageEnteredAt: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
    };
    if (reason) update.reason = reason;
    await leadRef.update(update);

    const activityRef = db.collection("activities").doc();
    undo.markCreated(activityRef);
    await activityRef.set({
        lead_id: leadId,
        type: "lead.updated",
        message: `Stage moved: "${fromStage.label}" ➔ "${toStage.label}" by ${actor.name} via Bill Pro AI (no customer message).`,
        actor: actor.uid,
        created_at: FieldValue.serverTimestamp(),
    });
}

/** Sets the next follow-up on a lead (same fields as the deal side panel). */
export async function setLeadFollowUp(params: {
    leadId: string;
    when: Date;
    note?: string | undefined;
    actor: Actor;
    undo: UndoRecorder;
}): Promise<void> {
    const { leadId, when, note, actor, undo } = params;
    const leadRef = db.collection("leads").doc(leadId);
    await undo.capture(leadRef);
    await leadRef.update({
        next_follow_up_date: Timestamp.fromDate(when),
        followup_reason: note || "Follow up",
        updated_at: FieldValue.serverTimestamp(),
    });

    const activityRef = db.collection("activities").doc();
    undo.markCreated(activityRef);
    await activityRef.set({
        lead_id: leadId,
        type: "followup_scheduled",
        message: `Follow-up set for ${when.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} by ${actor.name} via Bill Pro AI${note ? `: ${note}` : ""}`,
        actor: actor.uid,
        created_at: FieldValue.serverTimestamp(),
    });
}

/** Adds a note to a lead (same shape as createLeadNote in the web app). */
export async function addLeadNote(params: {
    leadId: string;
    lead: Record<string, any>;
    content: string;
    actor: Actor;
    undo: UndoRecorder;
}): Promise<void> {
    const { leadId, lead, content, actor, undo } = params;
    const leadRef = db.collection("leads").doc(leadId);
    await undo.capture(leadRef);

    const noteRef = db.collection("lead_notes").doc();
    undo.markCreated(noteRef);
    await noteRef.set({
        lead_id: leadId,
        lead_name: lead.name || "Customer Lead",
        company: lead.company || "",
        phone: lead.phone || "",
        pipeline_id: lead.pipeline_id || "regular_order",
        stage_id: lead.status || "new_enquiry",
        stage_name: lead.status || "New Enquiry",
        author_id: actor.uid,
        author_name: actor.name,
        author_email: actor.email,
        content: content.trim(),
        category: "general",
        priority: "medium",
        is_pinned: false,
        tagged_users: [],
        has_reminder: false,
        reminder_datetime: null,
        alarm_enabled: false,
        alarm_sound: "chime",
        checklist: [],
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
    });
    await leadRef.update({
        notes_count: (Number(lead.notes_count) || 0) + 1,
        updated_at: FieldValue.serverTimestamp(),
    });
}
