/**
 * Form autopilot: Bill Pro AI fills a form on screen, field by field, so the user watches it happen.
 *
 * The assistant calls requestFormFill('lead', {...}) and navigates to the form. The page picks the
 * request up with useFormAutopilot() and "types" each value in turn, scrolling to and highlighting
 * the field. Nothing is saved: the user checks the form and presses Save themselves, which is the
 * approval step for anything the AI fills in.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type AutopilotFormId = 'lead';

export interface AutopilotRequest {
  form: AutopilotFormId;
  fields: Record<string, string>;
  /** Shown on the form while and after filling, e.g. "Filled from your voice request". */
  note?: string;
  id: number;
  createdAt: number;
}

/** A queued fill that no form picked up within this time is dropped (so it can't appear later out of nowhere). */
const PENDING_TTL_MS = 60_000;

let pending: AutopilotRequest | null = null;
const listeners = new Set<(req: AutopilotRequest) => void>();
let nextId = 1;

/** Queue a fill for a form. Empty values are dropped. Returns false when there is nothing to fill. */
export function requestFormFill(form: AutopilotFormId, fields: Record<string, unknown>, note?: string): boolean {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields || {})) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text) clean[key] = text;
  }
  if (Object.keys(clean).length === 0) return false;
  const req: AutopilotRequest = { form, fields: clean, id: nextId++, createdAt: Date.now(), ...(note ? { note } : {}) };
  pending = req;
  // A form that is already open (same route, no remount) picks it up from here.
  listeners.forEach((fn) => fn(req));
  return true;
}

function takePending(form: AutopilotFormId): AutopilotRequest | null {
  if (pending && Date.now() - pending.createdAt > PENDING_TTL_MS) pending = null;
  if (pending && pending.form === form) {
    const req = pending;
    pending = null;
    return req;
  }
  return null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface AutopilotFieldBinding {
  /** Sets the field's value (a React state setter). */
  set: (value: string) => void;
  /** Normalise the spoken value for this field (e.g. dates to YYYY-MM-DD). Return '' to skip. */
  format?: (value: string) => string;
  /** Put the whole value in at once (dates, selects) instead of typing it. */
  instant?: boolean;
}

export interface AutopilotState {
  /** Field being filled right now (matches data-autopilot-field on the input). */
  activeField: string | null;
  /** Fields the AI filled in this run. */
  filledFields: string[];
  running: boolean;
  note: string | null;
  /** Hide the "filled by Bill Pro AI" banner. */
  dismiss: () => void;
}

/**
 * Hook for a form page. `bindings` maps field keys (as the AI sends them) to setters; the input for
 * each key should carry data-autopilot-field="<key>" so it can be scrolled to and highlighted.
 */
export function useFormAutopilot(form: AutopilotFormId, bindings: Record<string, AutopilotFieldBinding>): AutopilotState {
  const [activeField, setActiveField] = useState<string | null>(null);
  const [filledFields, setFilledFields] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const bindingsRef = useRef(bindings);
  useLayoutEffect(() => {
    bindingsRef.current = bindings;
  });
  const runRef = useRef(0);

  useEffect(() => {
    let alive = true;
    /** The fill this mount is working on, until it finishes. */
    let inProgress: AutopilotRequest | null = null;

    const run = async (req: AutopilotRequest) => {
      inProgress = req;
      const runId = ++runRef.current;
      const stillCurrent = () => alive && runRef.current === runId;
      const reduced = prefersReducedMotion();
      setRunning(true);
      setFilledFields([]);
      setNote(req.note || 'Filled by Bill Pro AI — check the details and press Save.');
      // Let the page render after navigation before the first field.
      await wait(reduced ? 50 : 450);

      for (const [key, raw] of Object.entries(req.fields)) {
        if (!stillCurrent()) return;
        const binding = bindingsRef.current[key];
        if (!binding) continue;
        const value = binding.format ? binding.format(raw) : raw;
        if (!value) continue;

        setActiveField(key);
        const el = document.querySelector<HTMLElement>(`[data-autopilot-field="${key}"]`);
        el?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        await wait(reduced ? 0 : 220);

        if (binding.instant || reduced) {
          binding.set(value);
        } else {
          // Type it in, capped at ~0.7s per field so long notes don't drag on.
          const step = Math.max(1, Math.ceil(value.length / 28));
          for (let i = step; i < value.length + step; i += step) {
            if (!stillCurrent()) return;
            binding.set(value.slice(0, Math.min(i, value.length)));
            await wait(25);
          }
        }
        setFilledFields((prev) => (prev.includes(key) ? prev : [...prev, key]));
        await wait(reduced ? 0 : 160);
      }

      if (!stillCurrent()) return;
      inProgress = null;
      setActiveField(null);
      setRunning(false);
    };

    const initial = takePending(form);
    if (initial) void run(initial);

    const onRequest = (req: AutopilotRequest) => {
      if (req.form !== form) return;
      takePending(form);
      void run(req);
    };
    listeners.add(onRequest);
    return () => {
      alive = false;
      listeners.delete(onRequest);
      // Torn down mid-fill (React dev double-mount, or a quick re-render of the route): hand the
      // request back so the next mount of this form finishes it. Expires via PENDING_TTL_MS.
      if (inProgress && !pending) pending = inProgress;
    };
  }, [form]);

  return {
    activeField,
    filledFields,
    running,
    note,
    dismiss: () => {
      setNote(null);
      setFilledFields([]);
    },
  };
}

/** Tailwind classes for an input the autopilot is filling or has filled. */
export function autopilotFieldClass(state: Pick<AutopilotState, 'activeField' | 'filledFields'>, key: string): string {
  if (state.activeField === key) return ' ring-2 ring-primary ring-offset-2 ring-offset-surface transition-shadow';
  if (state.filledFields.includes(key)) return ' bg-primary/5 border-primary/40 transition-colors';
  return '';
}

// ---------------------------------------------------------------------------------------------
// Value helpers for spoken input

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Turns "2027-01-20", "20/01/2027", "20 January", "Jan 20 2027", "tomorrow" into YYYY-MM-DD (IST). '' if unreadable. */
export function toIsoDate(input: string, today = new Date()): string {
  const s = String(input || '').trim().toLowerCase();
  if (!s) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (s === 'today') return ymd(base);
  if (s === 'tomorrow') return ymd(new Date(base.getTime() + 86400000));
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2]!)}-${pad(+m[3]!)}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const year = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    return `${year}-${pad(+m[2]!)}-${pad(+m[1]!)}`;
  }
  // "20 january 2027", "20th jan", "january 20", "jan 20, 2027"
  const monthIdx = MONTHS.findIndex((mo) => new RegExp(`\\b${mo}`).test(s));
  const dayMatch = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (monthIdx >= 0 && dayMatch) {
    const yearMatch = s.match(/\b(20\d{2})\b/);
    let year = yearMatch ? +yearMatch[1]! : base.getFullYear();
    const candidate = new Date(year, monthIdx, +dayMatch[1]!);
    // No year spoken and the date has passed: they mean next year.
    if (!yearMatch && candidate < base) year += 1;
    return `${year}-${pad(monthIdx + 1)}-${pad(+dayMatch[1]!)}`;
  }
  const parsed = Date.parse(s);
  return isNaN(parsed) ? '' : ymd(new Date(parsed));
}

/** "98765 43210", "+91-98765-43210" → "9876543210" (keeps a leading + for foreign numbers). */
export function cleanPhone(input: string): string {
  const s = String(input || '').trim();
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return s.startsWith('+') && !s.startsWith('+91') ? `+${digits}` : digits;
}

/** "₹35,000", "35k", "1.5 lakh" → "35000" / "150000"; '' when no number. */
export function cleanAmount(input: string): string {
  const s = String(input || '').toLowerCase().replace(/,/g, '');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l\b|k\b|thousand|crores?|cr\b)?/);
  if (!m) return '';
  const unit = m[2] || '';
  const mult = /^(lakh|lac|l)/.test(unit) ? 1e5 : /^(k|thousand)/.test(unit) ? 1e3 : /^(crore|cr)/.test(unit) ? 1e7 : 1;
  return String(Math.round(Number(m[1]) * mult));
}

/** A spoken/ISO date shown the way the lead form writes dates ("24 Oct 2026"); unreadable text is kept as said. */
export function toDisplayDate(input: string): string {
  const iso = toIsoDate(input);
  if (!iso) return String(input || '').trim();
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y!, mo! - 1, d!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "50 pieces", "fifty" (digits only) → "50"; '' when no number. */
export function cleanNumber(input: string): string {
  const m = String(input || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? m[0] : '';
}
