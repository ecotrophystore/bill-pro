/**
 * transcribeVoice: turns a short voice clip from the Bill Pro AI chat into text.
 *
 * The browser records the clip itself (so voice works in Chrome, Safari and the desktop app alike)
 * and sends it here; Gemini transcribes it. Handles English, Tamil and Tanglish (mixed) speech.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { GoogleGenAI } from "@google/genai";
import { GoogleAuth } from "google-auth-library";

const genAiKey = defineSecret("GOOGLE_GENAI_API_KEY");

const MODEL = "gemini-flash-latest";
const MAX_AUDIO_BASE64 = 7_000_000; // ~5 MB of audio: far more than a spoken request needs
const ALLOWED_TYPES = /^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)/;

const PROMPT = `Transcribe this voice message from a user of Bill Pro, an Indian trophy and awards business app.
They give instructions about leads, customers, quotations, invoices, payments and follow-ups.
Rules:
- Write exactly what was said. Don't answer it, summarise it or add anything.
- English words stay in English. Tamil speech is written in Tamil script. Mixed speech stays mixed.
- Write numbers, amounts, quantities, dates and phone numbers as digits (e.g. 12 pieces, 25000, 94430 11122, 15 Feb).
- Keep names, company names and places as heard, with normal capitalisation.
- If there is no clear speech, return nothing at all.
Return only the transcript.`;

export const transcribeVoice = onCall(
    { region: "asia-south1", secrets: [genAiKey], timeoutSeconds: 60, memory: "256MiB" },
    async (request) => {
        if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in to use voice.");
        const audio = typeof request.data?.audio === "string" ? request.data.audio : "";
        const mimeType = (String(request.data?.mimeType || "").split(";")[0] ?? "").trim();
        if (!audio) throw new HttpsError("invalid-argument", "No audio was sent.");
        if (audio.length > MAX_AUDIO_BASE64) throw new HttpsError("invalid-argument", "That voice message is too long. Keep it under a minute.");
        if (!ALLOWED_TYPES.test(mimeType)) throw new HttpsError("invalid-argument", `Unsupported audio type: ${mimeType || "unknown"}.`);

        const ai = new GoogleGenAI({ apiKey: genAiKey.value() });
        try {
            const contents = [{ role: "user", parts: [{ inlineData: { mimeType, data: audio } }, { text: PROMPT }] }];
            // Transcription needs no reasoning: skip thinking so the words come back fast.
            const result = await ai.models
                .generateContent({ model: MODEL, contents, config: { temperature: 0, thinkingConfig: { thinkingBudget: 0 } } })
                .catch(() => ai.models.generateContent({ model: MODEL, contents, config: { temperature: 0 } }));
            const text = (result.text || "").replace(/^["'\s]+|["'\s]+$/g, "").trim();
            return { text };
        } catch (err) {
            console.error("[transcribeVoice] failed:", (err as Error)?.message || err);
            throw new HttpsError("unavailable", "Couldn't turn that into text. Please try again.");
        }
    }
);

// ---------------------------------------------------------------------------------------------
// speakText: reads a Bill Pro AI reply aloud in a natural voice (Google Cloud Text-to-Speech,
// Chirp 3 HD). The browser's built-in Tamil voices sound slurred; Gemini's own speech model was
// clear but took 9-12 s per sentence. Cloud TTS answers in about a second. The app asks for one
// sentence at a time so speech starts quickly.

const TAMIL_SCRIPT = /[\u0B80-\u0BFF]/;
const TTS_VOICES = { tamil: "ta-IN-Chirp3-HD-Kore", english: "en-IN-Chirp3-HD-Kore" };
const MAX_TTS_CHARS = 600;
const ttsAuth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

export const speakText = onCall(
    { region: "asia-south1", timeoutSeconds: 30, memory: "256MiB" },
    async (request) => {
        if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in to use voice.");
        const text = String(request.data?.text || "").trim().slice(0, MAX_TTS_CHARS);
        if (!text) throw new HttpsError("invalid-argument", "Nothing to say.");

        const tamil = TAMIL_SCRIPT.test(text);
        const voiceName = tamil ? TTS_VOICES.tamil : TTS_VOICES.english;
        const client = await ttsAuth.getClient();
        const token = (await client.getAccessToken()).token;
        const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({
                input: { text },
                voice: { languageCode: tamil ? "ta-IN" : "en-IN", name: voiceName },
                audioConfig: { audioEncoding: "MP3", speakingRate: 1.05 },
            }),
        });
        const body = (await res.json().catch(() => ({}))) as { audioContent?: string; error?: { message?: string } };
        if (!res.ok || !body.audioContent) {
            const message = body.error?.message || `HTTP ${res.status}`;
            console.error("[speakText] Cloud TTS failed:", message);
            if (/has not been used|is disabled|SERVICE_DISABLED/i.test(message)) {
                throw new HttpsError("failed-precondition", "The Cloud Text-to-Speech API is not enabled for this project.");
            }
            throw new HttpsError("unavailable", "Couldn't create the voice reply.");
        }
        return { audio: body.audioContent, mimeType: "audio/mpeg" };
    }
);
