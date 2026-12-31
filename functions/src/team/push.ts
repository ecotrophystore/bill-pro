// Sends a phone push for every in-app notification addressed to a person.
// The notification doc is the single source: the bell drawer reads it in the
// app, and this trigger forwards it to that person's installed devices.
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { db } from "../config.js";

const APP_ORIGIN = "https://ecotrophy-inventory.web.app";

type NotificationDoc = {
  title?: string;
  message?: string;
  type?: string;
  link?: string;
  user_id?: string;
};

export const sendPushForNotification = onDocumentCreated(
  { document: "notifications/{notifId}", region: "asia-south1" },
  async (event) => {
    const n = event.data?.data() as NotificationDoc | undefined;
    const uid = n?.user_id;
    if (!n || !uid || uid === "system" || uid === "all") return;

    const userSnap = await db.collection("users").doc(uid).get();
    if (!userSnap.exists || userSnap.get("is_active") === false) return;
    const prefsSnap = await db.collection("users").doc(uid).collection("private").doc("prefs").get();
    const prefs = (prefsSnap.get("notify") || {}) as Record<string, boolean>;
    if (n.type && prefs[n.type] === false) return;

    const tokensSnap = await db.collection("users").doc(uid).collection("push_tokens").get();
    if (tokensSnap.empty) return;

    const link = n.link && n.link.startsWith("/") ? n.link : "/";
    const res = await getMessaging().sendEachForMulticast({
      tokens: tokensSnap.docs.map((d) => String(d.get("token"))),
      notification: { title: n.title || "Bill Pro", body: (n.message || "").slice(0, 240) },
      data: { url: link, tag: `${n.type || "general"}-${event.params.notifId}` },
      webpush: { fcmOptions: { link: `${APP_ORIGIN}${link}` } },
    });

    // Forget devices that uninstalled the app or revoked permission.
    const stale = res.responses
      .map((r, i) => (!r.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error?.code || "") ? tokensSnap.docs[i]?.ref ?? null : null))
      .filter((ref): ref is FirebaseFirestore.DocumentReference => ref !== null);
    await Promise.all(stale.map((ref) => ref.delete()));
  }
);
