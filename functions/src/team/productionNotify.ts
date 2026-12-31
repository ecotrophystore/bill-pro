// When an order moves to another production step (from the board, the lead
// page or the agent), tell the salesperson who owns the lead. The in-app
// notification it writes also reaches their phone through push.ts.
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";

type Step = { id: string; name: string };

export const notifyProductionStepChange = onDocumentUpdated(
  { document: "leads/{leadId}", region: "asia-south1" },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    const doneNow = !before.production_all_done_at && after.production_all_done_at;
    const stepChanged = before.production_current_step_id !== after.production_current_step_id && after.production_current_step_id;
    if (!doneNow && !stepChanged) return;

    const ownerId: string | undefined = after.owner_id;
    if (!ownerId) return;

    const steps: Step[] = Array.isArray(after.production_batch_stages) ? after.production_batch_stages : [];
    const idx = steps.findIndex((s) => s.id === after.production_current_step_id);
    const stepName = doneNow ? "All production steps done" : steps[idx]?.name || "next step";
    const orderName = after.company_name || after.name || "An order";
    const position = !doneNow && idx >= 0 && steps.length ? ` (step ${idx + 1} of ${steps.length})` : "";

    await db.collection("notifications").add({
      user_id: ownerId,
      type: "production",
      title: `${orderName}: ${stepName}`,
      message: doneNow ? "Production is finished. Plan the dispatch with the customer." : `Production moved to "${stepName}"${position}.`,
      link: `/leads/${event.params.leadId}`,
      is_read: false,
      created_at: FieldValue.serverTimestamp(),
    });
  }
);
