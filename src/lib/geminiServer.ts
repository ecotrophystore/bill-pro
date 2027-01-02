// Calls Gemini through the server (function geminiJson). The Gemini API key
// is kept on the server only; never put one in the website.
import { httpsCallable } from 'firebase/functions';

type GeminiFile = { data: string; mimeType: string };

/** Sends a prompt (and optionally a PDF or photo) and returns the parsed JSON reply. */
export async function geminiJson<T = unknown>(prompt: string, opts: { file?: GeminiFile; temperature?: number } = {}): Promise<T> {
  const { functions } = await import('./firebase'); // loaded on first use, so plain helpers stay testable
  const call = httpsCallable<{ prompt: string; file?: GeminiFile; temperature?: number }, { text: string }>(functions, 'geminiJson', { timeout: 125_000 });
  const res = await call({ prompt, file: opts.file, temperature: opts.temperature });
  const cleaned = res.data.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleaned) as T;
}
