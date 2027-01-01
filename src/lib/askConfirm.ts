// Promise-based dialogs that replace window.confirm() and window.prompt().
// Rendered by <ConfirmHost/> (mounted once in App). See DESIGN.md → Feedback.
export type ConfirmOptions = { title: string; body?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean };
export type TextOptions = ConfirmOptions & { defaultValue?: string; placeholder?: string; required?: boolean; multiline?: boolean };
export type Pending =
  | ({ id: number; kind: 'confirm'; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ id: number; kind: 'text'; resolve: (v: string | null) => void } & TextOptions);
let nextId = 1;
type Listener = (p: Pending | null) => void;

let listener: Listener | null = null;
const queue: Pending[] = [];
const show = () => listener?.(queue[0] ?? null);

// "Delete …?" / "Remove …?" questions get a red button named after the action.
function fromText(text: string): ConfirmOptions {
  const [first, ...rest] = text.split(/\n\s*\n/);
  const t = text.toLowerCase();
  const verb = /\bdelete\b/.test(t) ? 'Delete' : /\bremove\b/.test(t) ? 'Remove' : /\bdisconnect\b/.test(t) ? 'Disconnect'
    : /\bunsubscribe\b/.test(t) ? 'Unsubscribe' : /\bblock\b/.test(t) ? 'Block' : /\bclear\b/.test(t) ? 'Clear' : null;
  return { title: first.trim(), body: rest.join('\n\n').trim() || undefined, danger: !!verb, confirmLabel: verb || 'Yes, go ahead' };
}

export function askConfirm(opts: ConfirmOptions | string): Promise<boolean> {
  const o = typeof opts === 'string' ? fromText(opts) : opts;
  return new Promise((resolve) => {
    if (!listener) { resolve(window.confirm(o.body ? `${o.title}\n\n${o.body}` : o.title)); return; }
    queue.push({ id: nextId++, kind: 'confirm', ...o, resolve });
    if (queue.length === 1) show();
  });
}

/** Asks for one line (or paragraph) of text. Resolves null when cancelled. */
export function askText(opts: TextOptions | string, defaultValue?: string): Promise<string | null> {
  const o: TextOptions = typeof opts === 'string' ? { title: opts, defaultValue } : opts;
  return new Promise((resolve) => {
    if (!listener) { resolve(window.prompt(o.title, o.defaultValue ?? '')); return; }
    queue.push({ id: nextId++, kind: 'text', confirmLabel: 'Save', ...o, resolve });
    if (queue.length === 1) show();
  });
}

export function answer(value: boolean | string | null) {
  const p = queue.shift();
  if (p?.kind === 'confirm') p.resolve(value === true);
  else if (p?.kind === 'text') p.resolve(typeof value === 'string' ? value : null);
  show();
}

export function subscribeConfirm(l: Listener) {
  listener = l; show();
  return () => { if (listener === l) listener = null; };
}
