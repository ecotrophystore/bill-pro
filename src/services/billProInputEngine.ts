/**
 * Voice input for the Bill Pro AI chat.
 *
 * Bill Pro records your voice itself (MediaRecorder) and sends each request to the
 * `transcribeVoice` Cloud Function, where Gemini writes it down. Chrome's built-in speech
 * recognition isn't used: it often hears speech but returns no words, it can't follow mixed
 * Tamil–English, and it doesn't exist in the desktop app or Safari.
 *
 * Works like a call: it keeps the mic open, notices when you start talking, and sends the
 * request once you pause (short breaths between lead details stay in one request).
 */
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../lib/firebase';

export type VoicePhase = 'waiting' | 'hearing' | 'transcribing';

export interface VoiceListenHandlers {
    /** waiting for you to speak → hearing you → writing down what you said. */
    onPhase: (phase: VoicePhase) => void;
    /** What you've said so far, updated every couple of seconds while you're still talking. */
    onInterim: (text: string) => void;
    /** The written-down request. */
    onFinal: (text: string) => void;
    /** A problem that stops voice (mic blocked, no mic, unsupported). */
    onFatal: (message: string) => void;
    /** A one-off problem; it keeps listening. */
    onNotice: (message: string) => void;
    /**
     * Called once when you start talking while Bill Pro is speaking (listen with `bargeIn`).
     * The caller stops the speech; your words keep recording and arrive in onFinal as usual.
     */
    onBargeIn?: () => void;
}

/** While Bill Pro is speaking, speech must be this much louder than the room (its own voice leaks into the mic). */
const BARGE_IN_FACTOR = 5;
const BARGE_IN_MIN_LEVEL = 0.045;
/** And last at least this long, so a single echo burst doesn't cut it off. */
const BARGE_IN_SPEECH_MS = 450;

/** Silence after speech that ends a request. */
const END_PAUSE_MS = 1100;
/** Speech shorter than this is treated as a noise (a cough, a click). */
const MIN_SPEECH_MS = 350;
/** Hard limit on one request. */
const MAX_REQUEST_MS = 60_000;
/** Recording kept while nobody speaks is thrown away and restarted after this long. */
const IDLE_RESTART_MS = 20_000;
const TICK_MS = 50;
/** Silero's "this is speech" score needed to count a moment as talking (normal / while Bill Pro speaks). */
const VAD_SPEECH = 0.5;
const VAD_SPEECH_BARGE_IN = 0.8;
/** A Silero score older than this is stale (model paused or failed): fall back to loudness. */
const VAD_STALE_MS = 400;

type MicVadLike = { start: () => Promise<void>; pause: () => Promise<void>; destroy: () => Promise<void> };
/** How often the words-so-far are refreshed while you speak. */
const INTERIM_EVERY_MS = 1800;

function pickMimeType(): string {
    const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    if (typeof MediaRecorder === 'undefined') return '';
    return options.find(t => MediaRecorder.isTypeSupported(t)) || '';
}

export function isVoiceInputSupported(): boolean {
    return typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
}

function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

async function transcribe(blob: Blob, mimeType: string): Promise<string> {
    const audio = await blobToBase64(blob);
    const call = httpsCallable<{ audio: string; mimeType: string }, { text: string }>(
        getFunctions(app, 'asia-south1'),
        'transcribeVoice',
        { timeout: 60_000 }
    );
    const res = await call({ audio, mimeType });
    return (res.data?.text || '').trim();
}

export class BillProInputEngine {
    private stream: MediaStream | null = null;
    private audioCtx: AudioContext | null = null;
    private analyser: AnalyserNode | null = null;
    private samples: Float32Array<ArrayBuffer> | null = null;
    private recorder: MediaRecorder | null = null;
    private chunks: Blob[] = [];
    private mimeType = pickMimeType();
    private handlers: VoiceListenHandlers | null = null;
    private timer: number | null = null;
    private active = false;
    /** Bumped whenever a recording is abandoned, so its late data is ignored. */
    private take = 0;
    /** True while Bill Pro is speaking: only clear, sustained speech counts (and interrupts it). */
    private bargeIn = false;

    // Voice-activity state for the current recording
    private noiseFloor = 0.01;
    private speechMs = 0;
    private silenceMs = 0;
    private recordingMs = 0;
    private heardSpeech = false;
    private lastInterimAt = 0;
    private interimInFlight = false;

    // Silero voice detection (open source, runs in the browser). Loudness alone can't tell a voice
    // from a fan, traffic or Bill Pro's own speech; Silero can. If it can't load, loudness is used.
    private vad: MicVadLike | null = null;
    private vadLoading: Promise<void> | null = null;
    private vadFailed = false;
    private speechProb = 0;
    private speechProbAt = 0;

    get supported(): boolean {
        return isVoiceInputSupported() && Boolean(this.mimeType);
    }

    /** Opens the mic (asks permission the first time) and starts listening for a request. */
    async listen(handlers: VoiceListenHandlers, options: { bargeIn?: boolean } = {}): Promise<void> {
        this.handlers = handlers;
        this.bargeIn = Boolean(options.bargeIn);
        if (!this.supported) {
            handlers.onFatal('Voice is not supported in this browser. Use the latest Google Chrome, Microsoft Edge or Safari.');
            return;
        }
        this.active = true;
        try {
            await this.openMic();
        } catch (err) {
            this.active = false;
            const name = (err as DOMException)?.name;
            handlers.onFatal(
                name === 'NotAllowedError' || name === 'SecurityError'
                    ? 'Microphone access is blocked. Allow the microphone for Bill Pro (the icon at the left of the address bar), then press the mic again.'
                    : name === 'NotFoundError'
                        ? 'No microphone was found. Connect a microphone, then press the mic again.'
                        : 'The microphone could not be opened. Close other apps using it, then press the mic again.'
            );
            return;
        }
        if (!this.active) return; // stopped while the permission prompt was open
        void this.loadVad();
        this.startRecording();
    }

    /** True while a request is being recorded or written down. */
    get listening(): boolean {
        return this.active;
    }

    /** Bill Pro finished speaking without being interrupted: carry on listening with normal sensitivity. */
    endBargeIn(): void {
        if (!this.bargeIn) return;
        this.bargeIn = false;
        this.recordingMs = 0; // the idle restart counts from now
    }

    /** Stops listening and drops anything half-recorded. The mic stays open for the next turn. */
    stop(): void {
        this.active = false;
        this.take += 1;
        this.clearTimer();
        if (this.recorder && this.recorder.state !== 'inactive') {
            try { this.recorder.stop(); } catch { /* already stopped */ }
        }
        this.recorder = null;
        this.chunks = [];
    }

    /** Stops listening and closes the microphone (the browser's mic indicator goes off). */
    release(): void {
        this.stop();
        const vad = this.vad;
        this.vad = null;
        this.vadLoading = null;
        void vad?.destroy().catch(() => undefined);
        this.stream?.getTracks().forEach(t => t.stop());
        this.stream = null;
        void this.audioCtx?.close().catch(() => undefined);
        this.audioCtx = null;
        this.analyser = null;
    }

    private async openMic(): Promise<void> {
        if (this.stream && this.stream.getAudioTracks().some(t => t.readyState === 'live')) {
            if (this.audioCtx?.state === 'suspended') await this.audioCtx.resume();
            return;
        }
        this.stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioCtx = new Ctx();
        const source = this.audioCtx.createMediaStreamSource(this.stream);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 1024;
        source.connect(this.analyser);
        this.samples = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
        if (this.audioCtx.state === 'suspended') await this.audioCtx.resume();
    }

    /** Loads Silero once per open mic, sharing the same mic stream. */
    private loadVad(): Promise<void> {
        if (this.vad || this.vadFailed || !this.stream) return this.vadLoading || Promise.resolve();
        if (this.vadLoading) return this.vadLoading;
        const stream = this.stream;
        const base = `${import.meta.env.BASE_URL || '/'}vad/`;
        this.vadLoading = (async () => {
            try {
                const { MicVAD } = await import('@ricky0123/vad-web');
                const vad = await MicVAD.new({
                    model: 'v5',
                    baseAssetPath: base,
                    // The dev server won't let code import modules from public/, so in dev the
                    // runtime comes straight from node_modules; the built app serves public/vad.
                    onnxWASMBasePath: import.meta.env.DEV ? '/node_modules/onnxruntime-web/dist/' : base,
                    getStream: async () => stream,
                    // The mic belongs to this engine: Silero must never stop its tracks.
                    pauseStream: async () => undefined,
                    resumeStream: async () => stream,
                    startOnLoad: true,
                    onFrameProcessed: (probs) => {
                        this.speechProb = probs.isSpeech;
                        this.speechProbAt = performance.now();
                    },
                });
                if (this.stream !== stream) {
                    void vad.destroy();
                    return;
                }
                this.vad = vad;
            } catch (err) {
                this.vadFailed = true;
                console.warn('Silero voice detection unavailable; using loudness instead.', err);
            } finally {
                this.vadLoading = null;
            }
        })();
        return this.vadLoading;
    }

    /** Silero's latest speech score, or null when it isn't running. */
    private vadScore(): number | null {
        if (!this.vad || performance.now() - this.speechProbAt > VAD_STALE_MS) return null;
        return this.speechProb;
    }

    private startRecording(): void {
        if (!this.stream || !this.active) return;
        this.take += 1;
        const take = this.take;
        this.chunks = [];
        this.speechMs = 0;
        this.silenceMs = 0;
        this.recordingMs = 0;
        this.heardSpeech = false;
        this.lastInterimAt = 0;
        this.interimInFlight = false;

        const recorder = new MediaRecorder(this.stream, { mimeType: this.mimeType });
        recorder.ondataavailable = (e) => {
            if (take === this.take && e.data.size > 0) this.chunks.push(e.data);
        };
        recorder.onstop = () => {
            if (take !== this.take) return; // abandoned
            void this.finishRecording(new Blob(this.chunks, { type: this.mimeType }));
        };
        recorder.start(250);
        this.recorder = recorder;
        this.handlers?.onPhase('waiting');
        this.clearTimer();
        this.timer = window.setInterval(() => this.tick(), TICK_MS);
    }

    private level(): number {
        if (!this.analyser || !this.samples) return 0;
        this.analyser.getFloatTimeDomainData(this.samples);
        let sum = 0;
        for (let i = 0; i < this.samples.length; i++) sum += this.samples[i] * this.samples[i];
        return Math.sqrt(sum / this.samples.length);
    }

    private tick(): void {
        if (!this.active || !this.recorder) return;
        this.recordingMs += TICK_MS;
        const rms = this.level();
        const threshold = this.bargeIn
            ? Math.max(BARGE_IN_MIN_LEVEL, this.noiseFloor * BARGE_IN_FACTOR)
            : Math.max(0.012, this.noiseFloor * 3);
        const overThreshold = rms > threshold;
        const score = this.vadScore();
        // With Silero: it must sound like a voice. While Bill Pro speaks, it must also be loud
        // (its own voice leaking from the speakers is a voice too, but quieter than you).
        const loud = score === null
            ? overThreshold
            : this.bargeIn
                ? score >= VAD_SPEECH_BARGE_IN && overThreshold
                : score >= VAD_SPEECH && rms > 0.006;
        // Track background noise only while quiet, so speech doesn't raise the bar.
        if (!overThreshold) this.noiseFloor = this.noiseFloor * 0.95 + rms * 0.05;

        if (loud) {
            this.speechMs += TICK_MS;
            this.silenceMs = 0;
            if (!this.heardSpeech && this.speechMs >= (this.bargeIn ? BARGE_IN_SPEECH_MS : MIN_SPEECH_MS)) {
                this.heardSpeech = true;
                if (this.bargeIn) {
                    // You started talking over Bill Pro: it goes quiet and the rest of your words are normal speech.
                    this.bargeIn = false;
                    this.handlers?.onBargeIn?.();
                }
                this.handlers?.onPhase('hearing');
            }
        } else {
            this.silenceMs += TICK_MS;
            if (!this.heardSpeech && this.silenceMs > 400) this.speechMs = 0; // a click, not speech
        }

        if (this.heardSpeech && (this.silenceMs >= END_PAUSE_MS || this.recordingMs >= MAX_REQUEST_MS)) {
            this.clearTimer();
            this.recorder.stop(); // → onstop → finishRecording
            return;
        }
        if (this.heardSpeech && !this.interimInFlight && this.recordingMs - this.lastInterimAt >= INTERIM_EVERY_MS) {
            this.lastInterimAt = this.recordingMs;
            void this.refreshInterim();
        }
        if (!this.heardSpeech && this.recordingMs >= IDLE_RESTART_MS && !this.bargeIn) {
            // Nobody spoke: throw this recording away and start a fresh one.
            this.take += 1;
            try { this.recorder.stop(); } catch { /* ignore */ }
            this.startRecording();
        }
    }

    /** Writes down what's been said so far (the recording up to now), so it shows while you talk. */
    private async refreshInterim(): Promise<void> {
        const take = this.take;
        const blob = new Blob(this.chunks, { type: this.mimeType });
        if (blob.size < 2000) return;
        this.interimInFlight = true;
        try {
            const text = await transcribe(blob, this.mimeType);
            // Only show it if this request is still being recorded (the final text replaces it otherwise).
            if (take === this.take && this.active && this.recorder && text) this.handlers?.onInterim(text);
        } catch {
            // Words-so-far are a nicety; the final transcription reports real problems.
        } finally {
            if (take === this.take) this.interimInFlight = false;
        }
    }

    private async finishRecording(blob: Blob): Promise<void> {
        const take = this.take;
        this.recorder = null;
        if (!this.active) return;
        this.handlers?.onPhase('transcribing');
        try {
            const text = await transcribe(blob, this.mimeType);
            if (take !== this.take || !this.active) return;
            if (text) {
                this.handlers?.onFinal(text);
                return; // the caller stops listening while the agent works, then listens again
            }
        } catch (err) {
            if (take !== this.take || !this.active) return;
            const e = err as { code?: string; message?: string };
            const notDeployed = e?.code === 'functions/not-found' || (e?.code === 'functions/internal' && /^internal$/i.test(e?.message || ''));
            this.handlers?.onNotice(
                notDeployed
                    ? "Voice isn't set up on the server yet (the transcribeVoice function isn't deployed)."
                    : e?.message || "Couldn't turn that into text. Please say it again."
            );
        }
        // Nothing usable: keep listening.
        if (this.active) this.startRecording();
    }

    private clearTimer(): void {
        if (this.timer !== null) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
    }
}
