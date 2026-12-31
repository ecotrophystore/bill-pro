// Attendance selfies are kept 90 days, then deleted (privacy promise on the
// attendance screen). Runs every night at 2 am India time.
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getStorage } from "firebase-admin/storage";
const KEEP_DAYS = 90;
export const cleanAttendanceSelfies = onSchedule({ schedule: "0 2 * * *", timeZone: "Asia/Kolkata", region: "asia-south1" }, async () => {
    const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
    const [files] = await getStorage().bucket().getFiles({ prefix: "attendance_selfies/" });
    const old = files.filter((f) => {
        const created = Date.parse(String(f.metadata.timeCreated || ""));
        return Number.isFinite(created) && created < cutoff;
    });
    await Promise.all(old.map((f) => f.delete({ ignoreNotFound: true })));
    console.log(`Deleted ${old.length} attendance selfie(s) older than ${KEEP_DAYS} days`);
});
//# sourceMappingURL=attendanceCleanup.js.map