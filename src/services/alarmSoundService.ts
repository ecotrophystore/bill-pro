// Web Audio API Synthesizer for Reminder Alarms & Notification Sounds

let activeAudioCtx: AudioContext | null = null;
let activeAlarmInterval: any = null;
let isAlarmPlaying = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtxClass) return null;

  if (!activeAudioCtx || activeAudioCtx.state === 'closed') {
    activeAudioCtx = new AudioCtxClass();
  }
  if (activeAudioCtx.state === 'suspended') {
    activeAudioCtx.resume().catch(() => {});
  }
  return activeAudioCtx;
}

/**
 * Play a single audio burst based on sound type
 */
export function playTone(type: 'chime' | 'digital' | 'bell' | 'urgent' = 'chime') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (type === 'chime') {
      // Gentle 4-note notification chime
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0, now + idx * 0.08);
        gain.gain.linearRampToValueAtTime(0.25, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.6);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.7);
      });
    } else if (type === 'bell') {
      // Harmonic bell tone
      const freqs = [880, 1760, 2640];
      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);

        const initialVol = 0.3 / (i + 1);
        gain.gain.setValueAtTime(initialVol, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 1.2);
      });
    } else if (type === 'digital') {
      // Digital watch double beep
      [0, 0.15].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1046.5, now + offset); // C6

        gain.gain.setValueAtTime(0.15, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + 0.1);
      });
    } else if (type === 'urgent') {
      // Urgent high-priority alarm pulses
      [0, 0.12, 0.24, 0.36].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(idx % 2 === 0 ? 1200 : 900, now + offset);

        gain.gain.setValueAtTime(0.2, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + 0.1);
      });
    }
  } catch (err) {
    console.warn('Could not play tone:', err);
  }
}

/**
 * Start repeating alarm sequence until stopped
 */
export function startAlarmLoop(type: 'chime' | 'digital' | 'bell' | 'urgent' = 'digital') {
  stopAlarmLoop();
  isAlarmPlaying = true;
  playTone(type);

  const intervalMs = type === 'urgent' ? 1200 : 2500;
  activeAlarmInterval = setInterval(() => {
    if (isAlarmPlaying) {
      playTone(type);
    }
  }, intervalMs);
}

/**
 * Stop repeating alarm sequence
 */
export function stopAlarmLoop() {
  isAlarmPlaying = false;
  if (activeAlarmInterval) {
    clearInterval(activeAlarmInterval);
    activeAlarmInterval = null;
  }
}

/**
 * Request native browser notification permission
 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission !== 'denied') {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }
  return false;
}

/**
 * Send native browser push notification
 */
export function sendBrowserNotification(title: string, options?: NotificationOptions) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        ...options,
      });
    } catch (e) {
      console.warn('Failed to send browser notification:', e);
    }
  }
}

let lastPlayedSoundTime = 0;
let lastPlayedSoundType = '';

/**
 * Play authentic resonant Temple Bell (Ghanti / Bronze Bell) sound for newly created SQL leads
 */
export function playTempleBell() {
  try {
    const nowMs = Date.now();
    if (lastPlayedSoundType === 'temple_bell' && nowMs - lastPlayedSoundTime < 1500) {
      return; // Debounce rapid triggers within 1.5s
    }
    lastPlayedSoundTime = nowMs;
    lastPlayedSoundType = 'temple_bell';

    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Resonant acoustic partials of a brass temple bell
    // Fundamental ~587.33 Hz (D5) with slight detuning for authentic shimmering vibrato
    const partials = [
      { freq: 293.66, type: 'sine' as OscillatorType, vol: 0.18, decay: 2.8 }, // Warm low sub-hum
      { freq: 587.33, type: 'sine' as OscillatorType, vol: 0.35, decay: 2.6 }, // Primary strike fundamental
      { freq: 589.20, type: 'sine' as OscillatorType, vol: 0.28, decay: 2.4 }, // Detuned fundamental (temple bell beat)
      { freq: 880.00, type: 'sine' as OscillatorType, vol: 0.22, decay: 2.0 }, // Perfect fifth resonance
      { freq: 1174.66, type: 'triangle' as OscillatorType, vol: 0.18, decay: 1.6 }, // Bright octave chime
      { freq: 1760.00, type: 'sine' as OscillatorType, vol: 0.12, decay: 1.1 }, // Higher harmonic overtone
      { freq: 2349.32, type: 'sine' as OscillatorType, vol: 0.08, decay: 0.7 }, // Metallic high shimmer attack
    ];

    partials.forEach(({ freq, type, vol, decay }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.008); // Instant metallic strike
      gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + decay + 0.1);
    });
  } catch (err) {
    console.warn('Could not play temple bell sound:', err);
  }
}

/**
 * Play clear double-beep warning tone for rejected / below MOV inquiries
 */
export function playRejectionBeep() {
  try {
    const nowMs = Date.now();
    if (lastPlayedSoundType === 'rejection_beep' && nowMs - lastPlayedSoundTime < 1500) {
      return; // Debounce rapid triggers within 1.5s
    }
    lastPlayedSoundTime = nowMs;
    lastPlayedSoundType = 'rejection_beep';

    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Two descending warning pulses: 440 Hz -> 280 Hz
    const pulses = [
      { freq: 440, offset: 0, duration: 0.12, vol: 0.22 },
      { freq: 280, offset: 0.14, duration: 0.18, vol: 0.26 },
    ];

    pulses.forEach(({ freq, offset, duration, vol }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now + offset);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + offset);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(vol, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + offset);
      osc.stop(now + offset + duration + 0.05);
    });
  } catch (err) {
    console.warn('Could not play rejection beep:', err);
  }
}
