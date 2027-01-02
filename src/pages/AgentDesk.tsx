// Agent desk: where people finish what the agents prepared.
//  - Waiting for you: agent tasks held for a person (drafts, risky changes). Approve runs them as you.
//  - Story library: finished trophies and the story behind each; agents add drafts, people publish.
//  - Bank statement: upload the bank's CSV so the bank line reader and payment matcher can work.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc, collection, doc, getDocs, limit, onSnapshot, orderBy, query, type DocumentData, type Query, type QuerySnapshot, serverTimestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { httpsCallable } from 'firebase/functions';
import toast from 'react-hot-toast';
import { Check, FileUp, ImagePlus, Landmark, Library, Plus, ShieldCheck, Square, X } from 'lucide-react';
import { db, functions, storage } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { askConfirm } from '../lib/askConfirm';
import { parseBankStatement, type ParsedStatement } from '../utils/bankStatement';

type Tab = 'waiting' | 'stories' | 'bank';

/**
 * onSnapshot that is safe to clean up after a failed listen. Firestore 12 crashes the whole
 * client (INTERNAL ASSERTION ca9) if you unsubscribe a listener it already closed with an
 * error, e.g. permission denied; every other listener on the page then dies too.
 */
function listen(q: Query<DocumentData>, next: (s: QuerySnapshot<DocumentData>) => void, onError: () => void = () => undefined) {
  let closed = false;
  const stop = onSnapshot(q, next, () => { closed = true; onError(); });
  return () => { if (!closed) { closed = true; stop(); } };
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const field = 'mt-1 w-full rounded-input bg-well px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-primary';
const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12);

// ---------------------------------------------------------------------------
// Waiting for you
// ---------------------------------------------------------------------------

interface HeldTask {
  id: string;
  title: string;
  ref?: string;
  agentId: string;
  note?: string;
  waitingFor?: string;
  updatedAt?: number;
  pending?: Array<{ agentId: string; tool: string; summary: string }>;
  drafts?: Array<{ agentId: string; tool: string; label: string; uiAction?: { path: string; label: string } }>;
  cards?: Array<{ agentId: string; name: string; output: string }>;
}

const decide = httpsCallable<{ taskId: string; decision: 'approve' | 'stop' }, { ok: boolean; results?: string[] }>(functions, 'decideAgentTask');

const WaitingTab: React.FC<{ names: Record<string, string> }> = ({ names }) => {
  const [tasks, setTasks] = useState<HeldTask[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => listen(
    query(collection(db, 'agent_tasks'), where('status', '==', 'waiting_person'), limit(50)),
    (s) => setTasks(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HeldTask, 'id'>) })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))),
    () => setTasks([]),
  ), []);

  const act = async (t: HeldTask, decision: 'approve' | 'stop') => {
    const changes = (t.pending || []).map((p) => `• ${p.summary}`).join('\n');
    const ok = await askConfirm(decision === 'approve'
      ? { title: 'Approve this step?', body: changes ? `These will run as you:\n${changes}` : 'The task carries on to the next agent.', confirmLabel: 'Approve' }
      : { title: 'Stop this task?', body: 'Nothing held here will run. Drafts stay as drafts.', confirmLabel: 'Stop task', danger: true });
    if (!ok) return;
    setBusy(t.id);
    try {
      const r = await decide({ taskId: t.id, decision });
      toast.success(decision === 'stop' ? 'Stopped' : r.data.results?.length ? r.data.results.join(' · ') : 'Approved');
    } catch (e) {
      toast.error((e as Error).message || 'Could not save your decision');
    } finally {
      setBusy(null);
    }
  };

  if (!tasks) return <p className="px-1 py-10 text-center text-sm text-secondary">Loading…</p>;
  if (!tasks.length) {
    return (
      <div className="rounded-card bg-paper px-6 py-12 text-center shadow-card">
        <ShieldCheck className="mx-auto h-8 w-8 text-primary" aria-hidden />
        <p className="mt-3 font-semibold text-ink">Nothing is waiting for you</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-secondary">When an agent prepares a draft or wants to change money, stock or a deal, it stops here until you decide.</p>
      </div>
    );
  }
  return (
    <ul className="space-y-3">
      {tasks.map((t) => (
        <li key={t.id} className="rounded-card bg-paper p-4 shadow-card sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-warning-dark">{t.waitingFor || 'Waiting for a person'}</p>
              <h3 className="mt-0.5 font-semibold text-ink [overflow-wrap:anywhere]">{t.title}{t.ref ? <span className="ml-1.5 font-normal text-secondary">{t.ref}</span> : null}</h3>
              <p className="mt-0.5 text-xs text-secondary">{names[t.agentId] || t.agentId}{t.note ? ` · ${t.note}` : ''}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" disabled={busy === t.id} onClick={() => act(t, 'stop')}
                className="inline-flex h-9 items-center gap-1.5 rounded-btn px-3 text-sm font-semibold text-secondary hover:bg-well hover:text-ink disabled:opacity-40">
                <Square className="h-3.5 w-3.5" aria-hidden /> Stop
              </button>
              <button type="button" disabled={busy === t.id} onClick={() => act(t, 'approve')}
                className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-40">
                <Check className="h-4 w-4" aria-hidden /> {busy === t.id ? 'Working…' : 'Approve'}
              </button>
            </div>
          </div>

          {(t.pending?.length || t.drafts?.length) ? (
            <ul className="mt-3 space-y-1.5 border-t border-black/[0.06] pt-3 text-sm">
              {(t.pending || []).map((p, i) => (
                <li key={`p${i}`} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden /><span className="text-ink">{p.summary}</span></li>
              ))}
              {(t.drafts || []).map((d, i) => (
                <li key={`d${i}`} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                  <span className="text-ink">{d.label}</span>
                  {d.uiAction?.path ? <a href={d.uiAction.path} className="ml-auto shrink-0 text-xs font-semibold text-primary hover:underline">Open</a> : null}
                </li>
              ))}
            </ul>
          ) : null}

          {t.cards?.length ? (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-xs font-semibold text-secondary hover:text-ink">What the agents did ({t.cards.length})</summary>
              <ol className="mt-2 space-y-2">
                {t.cards.slice(-4).map((c, i) => (
                  <li key={i} className="rounded-input bg-well px-3 py-2">
                    <p className="text-xs font-semibold text-secondary">{c.name}</p>
                    <p className="whitespace-pre-line text-ink [overflow-wrap:anywhere]">{c.output}</p>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </li>
      ))}
    </ul>
  );
};

// ---------------------------------------------------------------------------
// Story library
// ---------------------------------------------------------------------------

interface Story {
  id: string;
  title: string;
  story?: string;
  occasion?: string | null;
  customer_type?: string | null;
  materials?: string[];
  techniques?: string[];
  tags?: string[];
  image_urls?: string[];
  customer_name?: string | null;
  customer_ok?: boolean;
  status: 'draft' | 'published';
  drafted_by_agent?: string;
}

const emptyForm = { title: '', story: '', occasion: '', customer_type: '', materials: '', techniques: '', tags: '', customer_ok: false };

const StoriesTab: React.FC<{ canPublish: boolean }> = ({ canPublish }) => {
  const { dbUser } = useAuth();
  const [stories, setStories] = useState<Story[] | null>(null);
  const [show, setShow] = useState<'all' | 'draft' | 'published'>('all');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  // A one-time read, refreshed after each change (a live listener here crashed Firestore when denied).
  const load = useCallback(() => {
    getDocs(query(collection(db, 'story_library'), orderBy('created_at', 'desc'), limit(200)))
      .then((s) => setStories(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Story, 'id'>) }))))
      .catch(() => setStories([]));
  }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => (stories || []).filter((s) => show === 'all' || s.status === show), [stories, show]);
  const drafts = (stories || []).filter((s) => s.status === 'draft').length;

  const save = async () => {
    if (!form.title.trim() || !form.story.trim()) { toast.error('Add a title and the story'); return; }
    setSaving(true);
    try {
      const urls: string[] = [];
      for (const f of files.slice(0, 6)) {
        const r = storageRef(storage, `story_library/${Date.now()}-${f.name.replace(/[^\w.-]/g, '_')}`);
        await uploadBytes(r, f, { contentType: f.type });
        urls.push(await getDownloadURL(r));
      }
      await addDoc(collection(db, 'story_library'), {
        title: form.title.trim().slice(0, 120),
        story: form.story.trim().slice(0, 1200),
        occasion: form.occasion.trim() || null,
        customer_type: form.customer_type.trim() || null,
        materials: splitList(form.materials),
        techniques: splitList(form.techniques),
        tags: splitList(form.tags).map((t) => t.toLowerCase()),
        image_urls: urls,
        customer_ok: form.customer_ok,
        status: canPublish ? 'published' : 'draft',
        created_by: dbUser?.id || null,
        created_at: serverTimestamp(),
      });
      toast.success(canPublish ? 'Added to the Story library' : 'Saved as a draft for review');
      setForm(emptyForm); setFiles([]); setAdding(false); load();
    } catch (e) {
      toast.error((e as Error).message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const publish = async (s: Story) => {
    await updateDoc(doc(db, 'story_library', s.id), { status: 'published', needs_approval: false, published_by: dbUser?.id || null, published_at: serverTimestamp() });
    toast.success('Published');
    load();
  };
  const toggleOk = async (s: Story) => {
    await updateDoc(doc(db, 'story_library', s.id), { customer_ok: !s.customer_ok });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'draft', 'published'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}
            className={`h-9 rounded-btn px-4 text-sm font-semibold ${show === k ? 'bg-ink text-paper' : 'text-secondary hover:bg-well hover:text-ink'}`}>
            {k === 'all' ? 'All' : k === 'draft' ? `Drafts${drafts ? ` · ${drafts}` : ''}` : 'Published'}
          </button>
        ))}
        <button type="button" onClick={() => setAdding((v) => !v)}
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark">
          {adding ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} {adding ? 'Close' : 'Add a story'}
        </button>
      </div>

      {adding && (
        <section className="grid gap-3 rounded-card bg-paper p-4 shadow-card sm:grid-cols-2 sm:p-5">
          <label className="block text-xs font-semibold text-secondary sm:col-span-2">Title
            <input className={field} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Sports day torch for Sri Vidya School" />
          </label>
          <label className="block text-xs font-semibold text-secondary sm:col-span-2">The story behind it
            <textarea rows={3} className={field} value={form.story} onChange={(e) => setForm({ ...form, story: e.target.value })} placeholder="Why this shape, what it means for the customer, what made it special." />
          </label>
          <label className="block text-xs font-semibold text-secondary">Occasion
            <input className={field} value={form.occasion} onChange={(e) => setForm({ ...form, occasion: e.target.value })} placeholder="Sports day" />
          </label>
          <label className="block text-xs font-semibold text-secondary">Customer type
            <input className={field} value={form.customer_type} onChange={(e) => setForm({ ...form, customer_type: e.target.value })} placeholder="School" />
          </label>
          <label className="block text-xs font-semibold text-secondary">Materials <span className="font-normal">(comma separated)</span>
            <input className={field} value={form.materials} onChange={(e) => setForm({ ...form, materials: e.target.value })} placeholder="Acrylic, wood" />
          </label>
          <label className="block text-xs font-semibold text-secondary">Techniques
            <input className={field} value={form.techniques} onChange={(e) => setForm({ ...form, techniques: e.target.value })} placeholder="Laser cut, UV print" />
          </label>
          <label className="block text-xs font-semibold text-secondary sm:col-span-2">Tags
            <input className={field} value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="torch, fire, victory" />
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-input bg-well px-3 py-2.5 text-sm text-ink sm:col-span-2">
            <ImagePlus className="h-4 w-4 text-secondary" aria-hidden />
            {files.length ? `${files.length} photo${files.length > 1 ? 's' : ''} chosen` : 'Add photos (up to 6)'}
            <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 6))} />
          </label>
          <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={form.customer_ok} onChange={(e) => setForm({ ...form, customer_ok: e.target.checked })} className="h-4 w-4 accent-primary" />
            The customer said we may share these photos
          </label>
          <div className="flex justify-end sm:col-span-2">
            <button type="button" disabled={saving} onClick={save} className="h-10 rounded-btn bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-40">
              {saving ? 'Saving…' : canPublish ? 'Save to library' : 'Save as draft'}
            </button>
          </div>
        </section>
      )}

      {!stories ? <p className="py-10 text-center text-sm text-secondary">Loading…</p> : !shown.length ? (
        <div className="rounded-card bg-paper px-6 py-12 text-center shadow-card">
          <Library className="mx-auto h-8 w-8 text-primary" aria-hidden />
          <p className="mt-3 font-semibold text-ink">{show === 'draft' ? 'No drafts to review' : 'The Story library is empty'}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-secondary">Add finished trophies with the story behind them. The concept, reference and marketing agents learn from these.</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <li key={s.id} className="flex flex-col overflow-hidden rounded-card bg-paper shadow-card">
              <div className="aspect-[4/3] bg-well">
                {s.image_urls?.[0]
                  ? <img src={s.image_urls[0]} alt={s.title} loading="lazy" className="h-full w-full object-cover" />
                  : <div className="flex h-full items-center justify-center text-xs text-secondary">No photo yet</div>}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start gap-2">
                  <h3 className="min-w-0 flex-1 font-semibold text-ink [overflow-wrap:anywhere]">{s.title}</h3>
                  {s.status === 'draft' && <span className="shrink-0 rounded-btn bg-warning-light px-2 py-0.5 text-xs font-semibold text-warning-dark">Draft</span>}
                </div>
                <p className="mt-0.5 text-xs text-secondary">{[s.occasion, s.customer_type, s.customer_name].filter(Boolean).join(' · ') || '—'}</p>
                {s.story && <p className="mt-2 line-clamp-3 text-sm text-ink">{s.story}</p>}
                {(s.materials?.length || s.techniques?.length) ? (
                  <p className="mt-2 text-xs text-secondary">{[...(s.materials || []), ...(s.techniques || [])].join(' · ')}</p>
                ) : null}
                {s.drafted_by_agent && <p className="mt-1 text-xs text-secondary">Added by {s.drafted_by_agent}</p>}
                <div className="mt-auto flex items-center gap-2 pt-3">
                  <button type="button" disabled={!canPublish} onClick={() => toggleOk(s)}
                    className={`rounded-btn px-2.5 py-1 text-xs font-semibold disabled:cursor-default ${s.customer_ok ? 'bg-primary-light text-primary-dark' : 'bg-well text-secondary'}`}>
                    {s.customer_ok ? 'Customer OK to share' : 'Not cleared to share'}
                  </button>
                  {s.status === 'draft' && canPublish && (
                    <button type="button" onClick={() => publish(s)} className="ml-auto rounded-btn bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primary-dark">Publish</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Bank statement
// ---------------------------------------------------------------------------

interface StatementRow { id: string; file_name: string; line_count: number; from?: string | null; to?: string | null; money_in?: number; money_out?: number }

const BankTab: React.FC = () => {
  const { dbUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<(ParsedStatement & { fileName: string }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<StatementRow[]>([]);

  const loadHistory = useCallback(() => {
    getDocs(query(collection(db, 'bank_statements'), orderBy('uploaded_at', 'desc'), limit(12)))
      .then((s) => setHistory(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StatementRow, 'id'>) }))))
      .catch(() => setHistory([]));
  }, []);
  useEffect(loadHistory, [loadHistory]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const p = parseBankStatement(await f.text());
      if (!p.lines.length) throw new Error('No transaction lines found in this file.');
      setParsed({ ...p, fileName: f.name });
    } catch (e) {
      setParsed(null);
      toast.error((e as Error).message);
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const moneyIn = parsed ? parsed.lines.reduce((s, l) => s + l.credit, 0) : 0;
  const moneyOut = parsed ? parsed.lines.reduce((s, l) => s + l.debit, 0) : 0;

  const save = async () => {
    if (!parsed) return;
    const ok = await askConfirm({ title: `Save ${parsed.lines.length} bank lines?`, body: 'The bank line reader agent (if switched on) will read them and suggest payment matches. Nothing is marked paid without you.', confirmLabel: 'Save lines' });
    if (!ok) return;
    setSaving(true);
    try {
      // Lines first, the statement doc last: creating it is what wakes the agents.
      const stmt = doc(collection(db, 'bank_statements'));
      for (let i = 0; i < parsed.lines.length; i += 400) {
        const b = writeBatch(db);
        parsed.lines.slice(i, i + 400).forEach((l) => b.set(doc(collection(db, 'bank_lines')), { ...l, statement_id: stmt.id, matched: false, uploaded_by: dbUser?.id || null, created_at: serverTimestamp() }));
        await b.commit();
      }
      const b = writeBatch(db);
      b.set(stmt, { file_name: parsed.fileName.slice(0, 120), line_count: parsed.lines.length, from: parsed.from, to: parsed.to, money_in: moneyIn, money_out: moneyOut, uploaded_by: dbUser?.id || null, uploaded_at: serverTimestamp() });
      await b.commit();
      toast.success(`Saved ${parsed.lines.length} lines`);
      loadHistory();
      setParsed(null);
    } catch (e) {
      toast.error((e as Error).message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-card bg-paper p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-4">
          <Landmark className="h-8 w-8 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">Upload a bank statement</p>
            <p className="text-sm text-secondary">Download the statement as CSV from net banking (any bank) and choose it here. Bill Pro never logs in to your bank.</p>
          </div>
          <button type="button" onClick={() => input.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-btn bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark">
            <FileUp className="h-4 w-4" aria-hidden /> Choose CSV
          </button>
          <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>

        {parsed && (
          <div className="mt-4 border-t border-black/[0.06] pt-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Lines', String(parsed.lines.length)],
                ['Dates', parsed.from === parsed.to ? parsed.from : `${parsed.from} → ${parsed.to}`],
                ['Money in', inr(moneyIn)],
                ['Money out', inr(moneyOut)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-input bg-well px-3 py-2">
                  <p className="text-xs font-semibold text-secondary">{k}</p>
                  <p className="font-semibold tabular-nums text-ink">{v}</p>
                </div>
              ))}
            </div>
            {parsed.skipped > 0 && <p className="mt-2 text-xs text-warning-dark">{parsed.skipped} row{parsed.skipped > 1 ? 's' : ''} could not be read and will be left out.</p>}
            <div className="mt-3 max-h-64 overflow-auto rounded-input bg-well">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-well text-xs text-secondary"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Description</th><th className="px-3 py-2 text-right">In</th><th className="px-3 py-2 text-right">Out</th></tr></thead>
                <tbody>
                  {parsed.lines.slice(0, 50).map((l, i) => (
                    <tr key={i} className="border-t border-black/[0.04]">
                      <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-secondary">{l.date}</td>
                      <td className="max-w-[24rem] truncate px-3 py-1.5 text-ink" title={l.description}>{l.description}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-ink">{l.credit ? inr(l.credit) : ''}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-ink">{l.debit ? inr(l.debit) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setParsed(null)} className="h-10 rounded-btn px-4 text-sm font-semibold text-secondary hover:bg-well hover:text-ink">Cancel</button>
              <button type="button" disabled={saving} onClick={save} className="h-10 rounded-btn bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-40">{saving ? 'Saving…' : `Save ${parsed.lines.length} lines`}</button>
            </div>
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="rounded-card bg-paper shadow-card">
          <h3 className="border-b border-black/[0.06] px-5 py-3 text-sm font-semibold text-ink">Uploaded statements</h3>
          <ul>
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-black/[0.04] px-5 py-2.5 text-sm first:border-t-0">
                <span className="min-w-0 flex-1 truncate text-ink" title={h.file_name}>{h.file_name}</span>
                <span className="tabular-nums text-secondary">{h.from}{h.to && h.to !== h.from ? ` → ${h.to}` : ''}</span>
                <span className="tabular-nums text-secondary">{h.line_count} lines</span>
                {h.money_in !== undefined && <span className="tabular-nums text-ink">in {inr(h.money_in)} · out {inr(h.money_out || 0)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function AgentDesk() {
  const { dbUser } = useAuth();
  const role = dbUser?.role || 'user';
  const isAdmin = role === 'admin';
  const tabs = useMemo(() => {
    const t: Array<{ id: Tab; label: string }> = [];
    if (isAdmin) t.push({ id: 'waiting', label: 'Waiting for you' });
    t.push({ id: 'stories', label: 'Story library' });
    if (isAdmin || role === 'accounts') t.push({ id: 'bank', label: 'Bank statement' });
    return t;
  }, [isAdmin, role]);
  const [tab, setTab] = useState<Tab>(tabs[0].id);
  const [seen, setSeen] = useState<Set<Tab>>(() => new Set([tabs[0].id]));
  useEffect(() => { setSeen((p) => (p.has(tab) ? p : new Set(p).add(tab))); }, [tab]);
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isAdmin) return;
    return listen(collection(db, 'agent_registry'), (s) => {
      const m: Record<string, string> = {};
      s.docs.forEach((d) => { m[d.id] = String(d.get('name') || d.id); });
      setNames(m);
    });
  }, [isAdmin]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Agent desk</h1>
        <p className="mt-1 text-sm text-secondary">Agents prepare; you decide. Approve held steps, keep the Story library and feed in bank statements.</p>
      </header>
      <nav aria-label="Agent desk" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}
            className={`h-9 shrink-0 rounded-btn px-4 text-sm font-semibold ${tab === t.id ? 'bg-ink text-paper' : 'text-secondary hover:bg-well hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </nav>
      {/* Tabs stay mounted once opened, so switching never restarts their Firestore reads. */}
      {seen.has('waiting') && <div hidden={tab !== 'waiting'}><WaitingTab names={names} /></div>}
      {seen.has('stories') && <div hidden={tab !== 'stories'}><StoriesTab canPublish={isAdmin || role === 'marketing' || role === 'design'} /></div>}
      {seen.has('bank') && <div hidden={tab !== 'bank'}><BankTab /></div>}
    </div>
  );
}
