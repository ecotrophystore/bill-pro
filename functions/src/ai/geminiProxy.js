// geminiJson: the website's only way to call Gemini. The API key stays on the
// server (secret GOOGLE_GENAI_API_KEY); the browser never sees it.
// Signed-in team members only, with input size limits and a daily cap per
// person so a stolen login can't run up the bill.
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { GoogleGenAI } from "@google/genai";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
const genAiKey = defineSecret("GOOGLE_GENAI_API_KEY");
const MODELS = ["gemini-2.5-flash", "gemini-flash-latest"];
const MAX_PROMPT_CHARS = 60_000;
const MAX_FILE_BASE64 = 14_000_000; // about 10 MB of file
const FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const DAILY_CAP = 400;
function istDay() {
    return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}
export const geminiJson = onCall({ region: "asia-south1", secrets: [genAiKey], timeoutSeconds: 120, memory: "512MiB" }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid)
        throw new HttpsError("unauthenticated", "Please sign in.");
    const user = await db.collection("users").doc(uid).get();
    if (!user.exists || !user.data()?.role || user.data()?.is_active === false) {
        throw new HttpsError("permission-denied", "Only team members can use Bill Pro AI.");
    }
    const { prompt, file, temperature } = (request.data || {});
    if (typeof prompt !== "string" || !prompt.trim())
        throw new HttpsError("invalid-argument", "Missing prompt.");
    if (prompt.length > MAX_PROMPT_CHARS)
        throw new HttpsError("invalid-argument", "Prompt is too long.");
    const parts = [{ text: prompt }];
    if (file) {
        if (typeof file.data !== "string" || typeof file.mimeType !== "string")
            throw new HttpsError("invalid-argument", "Bad file.");
        if (!FILE_TYPES.has(file.mimeType))
            throw new HttpsError("invalid-argument", "Only PDF and photos can be read.");
        if (file.data.length > MAX_FILE_BASE64)
            throw new HttpsError("invalid-argument", "File is too large (10 MB max).");
        parts.push({ inlineData: { data: file.data, mimeType: file.mimeType } });
    }
    const temp = typeof temperature === "number" && temperature >= 0 && temperature <= 1 ? temperature : 0.2;
    // Daily cap per person.
    const usageRef = db.collection("ai_usage").doc(`${uid}_${istDay()}`);
    const used = await db.runTransaction(async (tx) => {
        const snap = await tx.get(usageRef);
        const n = (snap.exists ? Number(snap.data()?.gemini_json || 0) : 0) + 1;
        if (n > DAILY_CAP)
            return n;
        tx.set(usageRef, { uid, day: istDay(), gemini_json: FieldValue.increment(1), updated_at: FieldValue.serverTimestamp() }, { merge: true });
        return n;
    });
    if (used > DAILY_CAP)
        throw new HttpsError("resource-exhausted", "Daily AI limit reached. It resets at midnight.");
    const ai = new GoogleGenAI({ apiKey: genAiKey.value() });
    let lastError = null;
    for (const model of MODELS) {
        try {
            const res = await ai.models.generateContent({
                model,
                contents: [{ role: "user", parts }],
                config: { responseMimeType: "application/json", temperature: temp },
            });
            const text = res.text || "";
            if (text)
                return { text, model };
        }
        catch (err) {
            lastError = err;
        }
    }
    console.error("[geminiJson] all models failed", lastError instanceof Error ? lastError.message : lastError);
    throw new HttpsError("unavailable", "AI is busy right now. Please try again in a minute.");
});
//# sourceMappingURL=geminiProxy.js.map