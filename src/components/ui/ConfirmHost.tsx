// The dialog behind askConfirm() and askText(). Mounted once in App.
import { useEffect, useRef, useState } from 'react';
import { answer, subscribeConfirm, type Pending } from '../../lib/askConfirm';

export function ConfirmHost() {
  const [open, setOpen] = useState<Pending | null>(null);
  useEffect(() => subscribeConfirm(setOpen), []);
  if (!open) return null;
  return <Dialog key={open.id} p={open} />;
}

function Dialog({ p }: { p: Pending }) {
  const [text, setText] = useState(p.kind === 'text' ? p.defaultValue ?? '' : '');
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const blocked = p.kind === 'text' && p.required && !text.trim();
  const ok = () => { if (!blocked) answer(p.kind === 'text' ? text : true); };
  const cancel = () => answer(p.kind === 'text' ? null : false);

  useEffect(() => {
    if (p.kind === 'text') { inputRef.current?.focus(); inputRef.current?.select(); }
    else (p.danger ? cancelRef : confirmRef).current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const field = 'mt-3 w-full rounded-input bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-ink/30 p-4 sm:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) cancel(); }}>
      <form role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby={p.body ? 'dlg-body' : undefined}
        onSubmit={(e) => { e.preventDefault(); ok(); }}
        className="w-full max-w-sm rounded-card bg-paper p-5 shadow-panel">
        <h2 id="dlg-title" className="whitespace-pre-line text-base font-semibold text-ink">{p.title}</h2>
        {p.body && <p id="dlg-body" className="mt-1.5 whitespace-pre-line text-sm text-secondary">{p.body}</p>}
        {p.kind === 'text' && (p.multiline
          ? <textarea ref={inputRef} aria-label={p.title} rows={3} className={`${field} py-2`} placeholder={p.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
          : <input ref={inputRef} aria-label={p.title} className={`${field} h-10`} placeholder={p.placeholder} value={text} onChange={(e) => setText(e.target.value)} />)}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={cancel} className="h-10 rounded-btn px-4 text-sm font-semibold text-secondary transition-colors hover:text-ink">{p.cancelLabel || 'Cancel'}</button>
          <button ref={confirmRef} type="submit" disabled={blocked}
            className={`h-10 rounded-btn px-5 text-sm font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-40 ${p.danger ? 'bg-error' : 'bg-primary'}`}>{p.confirmLabel || 'OK'}</button>
        </div>
      </form>
    </div>
  );
}
