// Every morning: remind HR and admin 15 days before a contract ends
// (and again on the last day). Only notifies — it changes nothing.
import { onSchedule } from "firebase-functions/v2/scheduler";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
const REMIND_AT_DAYS = [15, 0];
function istToday() {
    return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
}
function daysBetween(a, b) {
    return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);
}
export const remindContractEnds = onSchedule({ schedule: "0 9 * * *", timeZone: "Asia/Kolkata", region: "asia-south1" }, async () => {
    const today = istToday();
    const contracts = await db.collection("salaries").where("work_type", "==", "contract").get();
    const due = contracts.docs
        .map((d) => ({ uid: d.id, end: String(d.get("contract_end") || "") }))
        .filter((c) => c.end && REMIND_AT_DAYS.includes(daysBetween(today, c.end)));
    if (due.length === 0)
        return;
    const staff = await db.collection("users").where("is_active", "==", true).get();
    const managers = staff.docs.filter((u) => ["admin", "hr"].includes(String(u.get("role"))));
    const nameOf = new Map(staff.docs.map((u) => [u.id, String(u.get("name") || u.get("email") || "A team member")]));
    const batch = db.batch();
    for (const c of due) {
        const days = daysBetween(today, c.end);
        const name = nameOf.get(c.uid) ?? "A team member";
        for (const m of managers) {
            if (m.id === c.uid)
                continue;
            batch.set(db.collection("notifications").doc(), {
                user_id: m.id,
                type: "contract_ending",
                title: days === 0 ? `${name}'s contract ends today` : `${name}'s contract ends in ${days} days`,
                message: `Contract end date: ${c.end}. Renew, extend or plan the handover.`,
                link: "/hr",
                is_read: false,
                created_at: FieldValue.serverTimestamp(),
            });
        }
    }
    await batch.commit();
    console.log(`Contract reminders: ${due.length} contract(s), ${managers.length} recipient(s)`);
});
//# sourceMappingURL=contractReminder.js.map