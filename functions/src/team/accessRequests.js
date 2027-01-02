// When someone who signed up sends their access request, tell every admin.
// The notification lands in the bell drawer and, through sendPushForNotification,
// on their phones.
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
export const notifyAdminsOfAccessRequest = onDocumentUpdated({ document: "users/{uid}", region: "asia-south1" }, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after || after.role !== "user")
        return;
    if (after.access_status !== "pending" || before?.access_status === "pending")
        return;
    const admins = await db.collection("users").where("role", "==", "admin").where("is_active", "==", true).get();
    const who = String(after.name || after.personal_email || after.phone || "Someone");
    const batch = db.batch();
    admins.docs.forEach((a) => {
        batch.set(db.collection("notifications").doc(), {
            user_id: a.id,
            type: "team",
            title: "New access request",
            message: `${who} wants to join Bill Pro. Pick their team and approve.`,
            link: "/settings?tab=hr_team",
            is_read: false,
            created_at: FieldValue.serverTimestamp(),
        });
    });
    await batch.commit();
});
//# sourceMappingURL=accessRequests.js.map