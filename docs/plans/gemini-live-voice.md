# Bill Pro AI voice → Gemini Live (plan, 2026-12-19)

Decision: the user chose **Gemini Live** for voice (fast, natural Tamil; Tanglish a little less natural than Sarvam, accepted).
Nothing is built yet. This is the plan to agree on first.

---

## Your steps (உங்க வேலை — 4 steps)

1. **Sign in.** Google AI Studio is open in the browser pane inside the Claude app. Sign in with the Google account that owns the `ecotrophy-inventory` project. (I don't type passwords.)
2. **Hear it.** In AI Studio, open **Stream / Live** and talk in Tanglish for one minute, for example: "இன்னைக்கு எத்தனை leads வந்துச்சு? quotation stage-ல யார் இருக்காங்க?"
   Try 2–3 voices and **tell me the voice name you like**.
3. **Check the key (don't paste it in chat).** In AI Studio → **Get API key**, see that a key exists for the `ecotrophy-inventory` project. Bill Pro's server already has a Gemini key (the secret `GOOGLE_GENAI_API_KEY`, used for speech-to-text today). If it's the same project, we need nothing new.
4. **Say "go ahead"** (or tell me what to change in this plan). Then I build it locally first, you test with your mic, and we deploy only when you say so.

---

## How it will work

**Today (slow, 6–12 s):** your speech → Gemini writes text → Claude Haiku thinks (2–3 calls) → Google "Kore" voice reads it.

**New (target: reply starts in about 1 second):** your voice streams straight to Gemini Live, and it answers in its own voice. Listening, thinking and speaking happen in one place.

### The key idea: Gemini talks, Claude still does the work
- **Talk, questions, small answers** → Gemini Live answers by itself, instantly.
- **Any work in Bill Pro** (look up leads, move a stage, fill a form, "select this, turn that off") → Gemini calls one tool, `ask_bill_pro`, which hands the request to the existing Claude agent (`billProAgent`).
  That keeps everything we already built and tested: lookups, screen control (`operate_screen`), the on-screen pointer, **Approve cards**, and **Undo**.
- While Claude works, Gemini says something short ("ஒரு நிமிஷம், பார்க்கிறேன்…"), then speaks the result.
- **Saving, sending, deleting, paying still need your OK.** Gemini can never approve by itself. The Approve card shows on screen; you tap it, or say "approve", and only then does it go through.

Why not move everything to Gemini? Rebuilding all tools, approvals and undo for Gemini is weeks of work and re-testing. This hybrid gets the speed where you feel it (the voice) without breaking what works.

### Chat always shows text
Gemini Live sends a written transcript of what you said and what it said. Both go into the same chat, like now.

### Interrupting
Gemini Live stops speaking by itself when you start talking (barge-in is built in). Stop and Mute buttons stay.

---

## What gets built

| Part | Where | What |
|---|---|---|
| Safe token | `functions/src/ai/voice.ts` | New callable `mintLiveToken`: uses the server's Gemini key to make a short-lived, one-use token locked to our model and settings. The real key never goes to the browser. |
| Live session | `src/services/geminiLive.ts` (new) | Connects with the token (`@google/genai` live API), streams mic audio (16 kHz), plays Gemini's audio (24 kHz), receives transcripts, handles interruption. |
| Bridge tool | same file | `ask_bill_pro(request)` → calls `billProAgent` → returns Claude's short answer to Gemini to speak. Approval results come back the same way. |
| Voice panel | `AiContext.tsx`, `VoiceAssistantPanel.tsx` | The mic button uses Gemini Live. Text chat stays on Claude. Old voice path kept behind a switch as a fallback. |
| Instructions | system prompt for Live | Reply in the user's language (Tamil / English / Tanglish), short spoken answers, never claim something is saved or sent unless the tool says so. |

## Checks before deploy
- Local build and type checks clean.
- You test by voice: a question, a lead lookup, a screen action ("select …"), and a save that must show the Approve card. Tests use cash memos / TEST leads only, never invoices.
- Measure time from end of speech to first sound.
- Deploy (functions + hosting) only when you say so.

## Open questions
1. Which voice name did you like in AI Studio?
2. Keep the old voice as a backup switch, or remove it after a week?
3. Should "approve" by voice be allowed, or only tapping the button? (Safer: button only.)

## Notes
- Google says not to put API keys in the browser; use ephemeral tokens. That's why `mintLiveToken` exists.
- The Live native-audio models are still marked preview in Google's docs. We pick the newest one listed in AI Studio when we build.
- Sources: [Live API get started](https://ai.google.dev/api/multimodal-live), [Live API WebSockets](https://ai.google.dev/gemini-api/docs/live-api/get-started-websocket.md.txt), [Live API tools](https://cloud.google.com/vertex-ai/generative-ai/docs/live-api/tools).
