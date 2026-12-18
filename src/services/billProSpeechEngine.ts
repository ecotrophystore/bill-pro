import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../lib/firebase';

/**
 * Text-to-speech for Bill Pro AI replies.
 *
 * Replies are spoken with Gemini's natural voice (the `speakText` Cloud Function), which reads
 * Tamil, English and Tanglish clearly; the browser's built-in Tamil voices sound slurred. The first
 * sentence is requested on its own so speech starts quickly, and the rest are fetched while it
 * plays. If the server voice fails, the browser's own voice (speechSynthesis) takes over.
 *
 * - Reads the reply as plain speech: markdown, tables and emoji are dropped, ₹ amounts read naturally.
 * - Speaks sentence by sentence (Chrome cuts long utterances off after ~15s otherwise).
 * - Picks a Tamil voice for Tamil text and an Indian-English voice otherwise.
 * - Stopping or replacing speech never fires the old reply's "done" callback, so the mic
 *   doesn't switch back on while the next reply is still being read.
 */

export interface SpeakCallbacks {
    onStart?: () => void;
    onDone?: () => void;
}

const TAMIL = /[஀-௿]/;
/** Longest wait for the first sentence of server speech before the browser voice takes over. */
const FIRST_AUDIO_TIMEOUT_MS = 3500;

/** Turns a chat reply into something pleasant to listen to. */
export function toSpokenText(text: string): string {
    return text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/(?:^[ \t]*\|.*\|[ \t]*(?:\n|$))+/gm, 'The details are in the chat.\n') // tables
        .replace(/^\s*[-*•]\s+/gm, '')                // bullets
        .replace(/^\s*#+\s*/gm, '')                   // headings
        .replace(/\*\*|__|\*|`|~~/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')      // links → text
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
        .replace(/\u{FE0F}/gu, '')
        .replace(/₹\s?([\d,]+(?:\.\d+)?)/g, '$1 rupees')
        .replace(/\s+→\s+/g, ' to ')
        .replace(/\n{2,}/g, '. ')
        .replace(/\n/g, ', ')
        .replace(/:\s*[,.]\s*/g, ': ')
        .replace(/(?:\s*,\s*){2,}/g, ', ')
        .replace(/\s*,\s*\./g, '.')
        .replace(/\.\s*,\s*/g, '. ')
        .replace(/\.(?:\s*\.)+/g, '.')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function splitSentences(text: string): string[] {
    const parts = text.match(/[^.!?।]+[.!?।]*\s*/g) || [text];
    const chunks: string[] = [];
    let current = '';
    for (const part of parts) {
        if ((current + part).length > 220 && current) {
            chunks.push(current.trim());
            current = part;
        } else {
            current += part;
        }
    }
    if (current.trim()) chunks.push(current.trim());
    // Speak the very first sentence on its own so the voice starts as soon as possible.
    if (chunks.length && parts.length > 1 && chunks[0].length > (parts[0] || '').trim().length + 5) {
        const first = (parts[0] || '').trim();
        chunks[0] = chunks[0].slice(chunks[0].indexOf(first) + first.length).trim();
        chunks.unshift(first);
    }
    return chunks.filter(Boolean);
}

/** Fetches one sentence of speech from the server as a playable URL. */
async function fetchSpeech(text: string): Promise<string> {
    const call = httpsCallable<{ text: string }, { audio: string; mimeType: string }>(
        getFunctions(app, 'asia-south1'),
        'speakText',
        { timeout: 30_000 }
    );
    const res = await call({ text });
    const bytes = Uint8Array.from(atob(res.data.audio), c => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: res.data.mimeType || 'audio/wav' }));
}

export class BillProSpeechEngine {
    private synth: SpeechSynthesis | null = null;
    private generation = 0;
    private audio: HTMLAudioElement | null = null;
    private urls: string[] = [];
    /** Set after the server voice fails, so later replies go straight to the browser voice. */
    private serverVoiceDown = false;

    constructor() {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            this.synth = window.speechSynthesis;
            this.synth.getVoices(); // Chrome loads voices asynchronously; this starts it early.
        }
    }

    get supported(): boolean {
        return true;
    }

    speak(text: string, callbacks: SpeakCallbacks = {}): void {
        this.stop();
        const spoken = toSpokenText(text);
        if (!spoken) {
            callbacks.onDone?.();
            return;
        }
        const gen = ++this.generation;
        const chunks = splitSentences(spoken);
        callbacks.onStart?.();
        if (this.serverVoiceDown) {
            this.speakWithBrowser(chunks, 0, gen, callbacks);
            return;
        }

        // Start fetching every sentence now (first one first); play them in order as they arrive.
        const pending = chunks.map(chunk => fetchSpeech(chunk));
        pending.forEach(p => p.then(url => { if (gen === this.generation) this.urls.push(url); else URL.revokeObjectURL(url); }).catch(() => undefined));

        const playFrom = async (index: number) => {
            if (gen !== this.generation) return;
            if (index >= chunks.length) {
                callbacks.onDone?.();
                return;
            }
            let url: string;
            try {
                // Don't leave the user in silence: if the first sentence is slow, use the browser voice.
                url = index === 0
                    ? await Promise.race([
                        pending[0],
                        new Promise<string>((_, reject) => setTimeout(() => reject(new Error('slow')), FIRST_AUDIO_TIMEOUT_MS)),
                    ])
                    : await pending[index];
            } catch {
                if (gen !== this.generation) return;
                console.warn('Server voice failed; using the browser voice.');
                this.speakWithBrowser(chunks, index, gen, callbacks);
                return;
            }
            if (gen !== this.generation) return;
            const audio = new Audio(url);
            this.audio = audio;
            audio.onended = () => void playFrom(index + 1);
            audio.onerror = () => void playFrom(index + 1);
            audio.play().catch(() => {
                // Playback blocked (no user gesture yet): read it with the browser voice instead.
                if (gen === this.generation) this.speakWithBrowser(chunks, index, gen, callbacks);
            });
        };
        void playFrom(0);
    }

    stop(): void {
        this.generation += 1;
        if (this.audio) {
            this.audio.onended = null;
            this.audio.onerror = null;
            this.audio.pause();
            this.audio = null;
        }
        this.urls.forEach(u => URL.revokeObjectURL(u));
        this.urls = [];
        this.synth?.cancel();
    }

    private pickVoice(tamil: boolean): SpeechSynthesisVoice | undefined {
        const voices = this.synth?.getVoices() || [];
        const prefs = tamil ? ['ta-IN', 'ta'] : ['en-IN', 'en-GB', 'en-US', 'en'];
        for (const pref of prefs) {
            const v = voices.find(voice => voice.lang.replace('_', '-').startsWith(pref));
            if (v) return v;
        }
        return undefined;
    }

    /** Fallback: the browser's own voice, sentence by sentence. */
    private speakWithBrowser(chunks: string[], start: number, gen: number, callbacks: SpeakCallbacks): void {
        if (!this.synth) {
            callbacks.onDone?.();
            return;
        }
        let index = start;
        const next = () => {
            if (gen !== this.generation) return;
            if (index >= chunks.length) {
                callbacks.onDone?.();
                return;
            }
            const chunk = chunks[index++];
            const tamil = TAMIL.test(chunk);
            const voice = this.pickVoice(tamil);
            const utterance = new SpeechSynthesisUtterance(chunk);
            if (voice) utterance.voice = voice;
            utterance.lang = voice?.lang || (tamil ? 'ta-IN' : 'en-IN');
            utterance.onend = next;
            utterance.onerror = next;
            this.synth!.speak(utterance);
        };
        next();
    }
}
