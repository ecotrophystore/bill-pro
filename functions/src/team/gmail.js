// Each team member connects their own Gmail once, and Bill Pro sends emails
// from it, so customers reply to that person. Only the "send email" Gmail
// permission is asked for; the inbox is never read.
//
// The Google refresh token is encrypted (AES-256-GCM) and kept in
// gmail_tokens/{uid}, a collection no browser can read (see firestore.rules).
// The app sees only users/{uid}/private/gmail = { connected, email }.
//
// Needs three secrets, set once:
//   firebase functions:secrets:set GMAIL_OAUTH_CLIENT_ID
//   firebase functions:secrets:set GMAIL_OAUTH_CLIENT_SECRET
//   firebase functions:secrets:set GMAIL_TOKEN_KEY   (any long random string)
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { FieldValue } from "firebase-admin/firestore";
import { OAuth2Client } from "google-auth-library";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "../config.js";
const clientId = defineSecret("GMAIL_OAUTH_CLIENT_ID");
const clientSecret = defineSecret("GMAIL_OAUTH_CLIENT_SECRET");
const tokenKey = defineSecret("GMAIL_TOKEN_KEY");
const SECRETS = [clientId, clientSecret, tokenKey];
const REGION = "asia-south1";
const PROJECT = process.env.GCLOUD_PROJECT || "ecotrophy-inventory";
const REDIRECT_URI = `https://${REGION}-${PROJECT}.cloudfunctions.net/gmailOAuthCallback`;
const APP_ORIGIN = "https://ecotrophy-inventory.web.app";
const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "openid", "email"];
const oauth = () => new OAuth2Client(clientId.value().trim(), clientSecret.value().trim(), REDIRECT_URI);
const key = () => createHash("sha256").update(tokenKey.value()).digest();
function encrypt(plain) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key(), iv);
    const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
function decrypt(packed) {
    const [iv, tag, body] = packed.split(".").map((p) => Buffer.from(p, "base64"));
    if (!iv || !tag || !body)
        throw new Error("Bad token record");
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}
// state = uid.expiry.signature, so the callback knows whose Gmail this is
// and nobody can forge a connection for someone else.
function signState(uid) {
    const exp = Date.now() + 10 * 60 * 1000;
    const payload = `${uid}.${exp}`;
    return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}
function readState(state) {
    const [uid, exp, sig] = state.split(".");
    if (!uid || !exp || !sig || Number(exp) < Date.now())
        return null;
    const want = createHmac("sha256", key()).update(`${uid}.${exp}`).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(want);
    return a.length === b.length && timingSafeEqual(a, b) ? uid : null;
}
async function requireActiveUser(uid) {
    if (!uid)
        throw new HttpsError("unauthenticated", "Sign in first");
    const u = await db.collection("users").doc(uid).get();
    if (!u.exists || u.get("is_active") === false)
        throw new HttpsError("permission-denied", "Your account is not active");
    return u;
}
export const gmailAuthUrl = onCall({ region: REGION, secrets: SECRETS }, async (req) => {
    const u = await requireActiveUser(req.auth?.uid);
    const hint = String(u.get("email") || "");
    const url = oauth().generateAuthUrl({
        access_type: "offline",
        prompt: "consent",
        scope: SCOPES,
        state: signState(req.auth.uid),
        include_granted_scopes: false,
        ...(hint ? { login_hint: hint } : {}),
    });
    return { url };
});
export const gmailOAuthCallback = onRequest({ region: REGION, secrets: SECRETS }, async (req, res) => {
    const back = (q) => res.redirect(302, `${APP_ORIGIN}/me?gmail=${q}`);
    try {
        const uid = readState(String(req.query.state || ""));
        if (!uid)
            return back("expired");
        if (req.query.error)
            return back("cancelled");
        const { tokens } = await oauth().getToken(String(req.query.code || ""));
        if (!tokens.refresh_token)
            return back("no_refresh");
        if (!String(tokens.scope || "").includes("gmail.send"))
            return back("no_send_permission");
        let email = "";
        if (tokens.id_token) {
            const ticket = await oauth().verifyIdToken({ idToken: tokens.id_token, audience: clientId.value().trim() });
            email = ticket.getPayload()?.email || "";
        }
        await db.collection("gmail_tokens").doc(uid).set({ refresh: encrypt(tokens.refresh_token), email, updated_at: FieldValue.serverTimestamp() });
        await db.collection("users").doc(uid).collection("private").doc("gmail").set({ connected: true, email, connected_at: FieldValue.serverTimestamp() });
        return back("connected");
    }
    catch (err) {
        console.error("Gmail connect failed", err);
        return back("error");
    }
});
export const gmailDisconnect = onCall({ region: REGION, secrets: SECRETS }, async (req) => {
    await requireActiveUser(req.auth?.uid);
    const uid = req.auth.uid;
    const rec = await db.collection("gmail_tokens").doc(uid).get();
    if (rec.exists) {
        try {
            await oauth().revokeToken(decrypt(String(rec.get("refresh"))));
        }
        catch { /* already revoked */ }
        await rec.ref.delete();
    }
    await db.collection("users").doc(uid).collection("private").doc("gmail").set({ connected: false, email: null, disconnected_at: FieldValue.serverTimestamp() });
    return { ok: true };
});
const encodeHeader = (v) => (/^[\x20-\x7E]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, "utf8").toString("base64")}?=`);
const cleanAddr = (v) => v.replace(/[\r\n]/g, "").trim();
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
function buildMime(from, to, cc, subject, text, html, files) {
    const mixed = `mixed_${randomBytes(8).toString("hex")}`;
    const alt = `alt_${randomBytes(8).toString("hex")}`;
    const lines = [
        `From: ${from}`,
        `To: ${to.join(", ")}`,
        ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
        `Subject: ${encodeHeader(subject)}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/mixed; boundary="${mixed}"`,
        "",
        `--${mixed}`,
        `Content-Type: multipart/alternative; boundary="${alt}"`,
        "",
        `--${alt}`,
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from(text, "utf8").toString("base64"),
    ];
    if (html)
        lines.push(`--${alt}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", Buffer.from(html, "utf8").toString("base64"));
    lines.push(`--${alt}--`);
    for (const f of files) {
        const name = encodeHeader(f.filename.replace(/["\r\n]/g, ""));
        lines.push(`--${mixed}`, `Content-Type: ${f.mimeType.replace(/[\r\n]/g, "")}; name="${name}"`, `Content-Disposition: attachment; filename="${name}"`, "Content-Transfer-Encoding: base64", "", f.base64.replace(/(.{76})/g, "$1\r\n"));
    }
    lines.push(`--${mixed}--`);
    return lines.join("\r\n");
}
/** Sends one email from the caller's own Gmail. The person presses Send; this never runs on its own. */
export const sendFromMyGmail = onCall({ region: REGION, secrets: SECRETS, memory: "512MiB" }, async (req) => {
    const user = await requireActiveUser(req.auth?.uid);
    const uid = req.auth.uid;
    const d = (req.data || {});
    const to = (d.to || []).map(cleanAddr).filter(Boolean);
    const cc = (d.cc || []).map(cleanAddr).filter(Boolean);
    if (to.length === 0 || [...to, ...cc].some((a) => !EMAIL.test(a)))
        throw new HttpsError("invalid-argument", "Check the email addresses");
    if (to.length + cc.length > 20)
        throw new HttpsError("invalid-argument", "Too many recipients");
    const subject = String(d.subject || "").replace(/[\r\n]/g, " ").trim();
    if (!subject)
        throw new HttpsError("invalid-argument", "Add a subject");
    const files = Array.isArray(d.attachments) ? d.attachments.slice(0, 5) : [];
    const size = files.reduce((n, f) => n + (f.base64?.length || 0), 0);
    if (size > 14 * 1024 * 1024)
        throw new HttpsError("invalid-argument", "Attachments are too large (max about 10 MB)");
    const rec = await db.collection("gmail_tokens").doc(uid).get();
    if (!rec.exists)
        throw new HttpsError("failed-precondition", "Connect your Gmail first (My account → Gmail)");
    const client = oauth();
    client.setCredentials({ refresh_token: decrypt(String(rec.get("refresh"))) });
    let accessToken;
    try {
        accessToken = (await client.getAccessToken()).token;
    }
    catch {
        await db.collection("users").doc(uid).collection("private").doc("gmail").set({ connected: false, needs_reconnect: true }, { merge: true });
        throw new HttpsError("failed-precondition", "Your Gmail connection expired. Connect Gmail again on My account.");
    }
    const fromEmail = String(rec.get("email") || user.get("email") || "");
    const fromName = String(user.get("name") || "").replace(/["\r\n]/g, "");
    const from = fromName ? `"${encodeHeader(fromName)}" <${fromEmail}>` : fromEmail;
    const raw = Buffer.from(buildMime(from, to, cc, subject, String(d.text || ""), d.html, files)).toString("base64url");
    const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }),
    });
    if (!r.ok) {
        const body = await r.text();
        console.error("Gmail send failed", r.status, body.slice(0, 500));
        throw new HttpsError("internal", r.status === 403 ? "Gmail refused to send. Reconnect Gmail and allow sending." : "Gmail could not send this email");
    }
    const sent = (await r.json());
    const log = {
        sent_by: uid, sent_by_name: fromName, from: fromEmail, to, cc, subject,
        attachments: files.map((f) => f.filename), gmail_id: sent.id || null, thread_id: sent.threadId || null,
        lead_id: d.leadId || null, created_at: FieldValue.serverTimestamp(),
    };
    await db.collection("email_log").add(log);
    if (d.leadId) {
        await db.collection("activities").add({
            lead_id: d.leadId, type: "email_sent",
            content: `✉️ Email "${subject}" sent to ${to.join(", ")} from ${fromEmail}${files.length ? ` with ${files.map((f) => f.filename).join(", ")}` : ""}.`,
            user_id: uid, user_name: fromName, created_at: FieldValue.serverTimestamp(),
        });
    }
    return { ok: true, id: sent.id };
});
//# sourceMappingURL=gmail.js.map