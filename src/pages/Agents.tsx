// Agents: the registry of AI agents. Every agent is a card in Firestore
// `agent_registry`. Admins add, remove (archive), pause, switch on and change
// trust and tools here. Nothing is deleted, so the agent log always has its card.
// Plan: docs/plans/agent-registry-plan.md
import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { Plus, X, UserRound, Wrench, Archive, Bot } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { askConfirm } from '../lib/askConfirm';
import {
  AGENT_SEED, AGENT_EVENTS, AVAILABLE_TOOLS, PLANNED_TOOLS, TEAM_GROUP, TEAM_LABEL, missingTools, validateCard,
  type AgentCard, type AgentEvent, type AgentTool, type TeamId, type Trust,
} from '../utils/agentRegistry';

type Stored = AgentCard & { archived?: boolean };

const TRUST_LABEL: Record<Trust, string> = { look: 'Look', tidy: 'Tidy', draft: 'Draft', act: 'Act' };
const TRUST_HINT: Record<Trust, string> = {
  look: 'Reads and counts only',
  tidy: 'Small changes, logged, with Undo',
  draft: 'Prepares; a person approves',
  act: 'People only',
};
const TRUST_STYLE: Record<Trust, string> = {
  look: 'bg-well text-secondary',
  tidy: 'bg-primary-light text-primary-dark',
  draft: 'bg-warning-light text-warning-dark',
  act: 'bg-error-light text-error-dark',
};
const TEAMS = Object.keys(TEAM_LABEL) as TeamId[];
const GROUP_LABEL = { revenue: 'Revenue', operations: 'Operations', backoffice: 'Back-office' } as const;

const eventLabel = (e: string) => e.replace('schedule.', 'every ').replace(/[._]/g, ' ');

const Switch: React.FC<{ on: boolean; onChange: () => void; label: string; disabled?: boolean }> = ({ on, onChange, label, disabled }) => (
  <button
    type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange}
    className={`relative h-6 w-11 shrink-0 rounded-btn transition-colors duration-150 disabled:opacity-40 ${on ? 'bg-primary' : 'bg-secondary/30'}`}
  >
    <span className={`absolute top-0.5 h-5 w-5 rounded-btn bg-paper shadow-card transition-transform duration-150 ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
  </button>
);

const AgentsPage: React.FC = () => {
  const { dbUser } = useAuth();
  const [cards, setCards] = useState<Stored[] | null>(null);
  const [team, setTeam] = useState<TeamId | 'all' | 'leaders'>('all');
  const [editing, setEditing] = useState<Stored | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // DEV only: /agents?preview=1 shows the draft list without reading Firestore.
  const preview = import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview');
  useEffect(() => { if (preview) setCards(AGENT_SEED.map((c) => ({ ...c }))); }, [preview]);
  useEffect(() => preview ? undefined : onSnapshot(collection(db, 'agent_registry'), (s) => {
    setCards(s.docs.map((d) => ({ ...(d.data() as Stored), id: d.id })));
  }, (e) => { console.error(e); setCards([]); toast.error('Could not load agents'); }), []);

  const live = useMemo(() => (cards ?? []).filter((c) => !c.archived), [cards]);
  const stats = useMemo(() => ({
    total: live.length,
    on: live.filter((c) => c.enabled).length,
    ready: live.filter((c) => missingTools(c).length === 0).length,
    person: live.filter((c) => c.needsPerson).length,
  }), [live]);

  const stamp = () => ({ updatedAt: serverTimestamp(), updatedBy: dbUser?.id ?? null });

  const loadDraft = async () => {
    if (!(await askConfirm({ title: `Load ${AGENT_SEED.length} draft agents?`, body: 'They are all switched off. You can change or remove any of them later.', confirmLabel: 'Load draft' }))) return;
    setSeeding(true);
    try {
      const b = writeBatch(db);
      AGENT_SEED.forEach((c) => b.set(doc(db, 'agent_registry', c.id), { ...c, archived: false, createdAt: serverTimestamp(), ...stamp() }));
      await b.commit();
      toast.success('Draft agents loaded, all off');
    } catch (e) { console.error(e); toast.error('Could not load the draft'); }
    finally { setSeeding(false); }
  };

  const toggle = async (c: Stored) => {
    const next = { ...c, enabled: !c.enabled };
    const problems = validateCard(next, live);
    if (problems.length) { toast.error(problems[0]); return; }
    try { await updateDoc(doc(db, 'agent_registry', c.id), { enabled: next.enabled, ...stamp() }); }
    catch (e) { console.error(e); toast.error('Could not save'); }
  };

  const pauseAll = async () => {
    const on = live.filter((c) => c.enabled);
    if (!on.length) return;
    if (!(await askConfirm({ title: `Pause all ${on.length} agents?`, confirmLabel: 'Pause all', danger: true }))) return;
    const b = writeBatch(db);
    on.forEach((c) => b.update(doc(db, 'agent_registry', c.id), { enabled: false, ...stamp() }));
    await b.commit();
    toast.success('All agents paused');
  };

  const shown = useMemo(() => {
    const list = team === 'all' ? live : team === 'leaders' ? live.filter((c) => c.level !== 'worker' && c.level !== 'head') : live.filter((c) => c.team === team);
    return list;
  }, [live, team]);

  const groups = useMemo(() => {
    const out: { key: string; title: string; sub: string; items: Stored[] }[] = [];
    const leaders = shown.filter((c) => c.level === 'chief' || c.level === 'manager')
      .sort((a, b) => (a.level === 'chief' ? -1 : b.level === 'chief' ? 1 : a.name.localeCompare(b.name)));
    if (leaders.length) out.push({ key: 'leaders', title: 'Chief and managers', sub: 'Watch all teams and report to you', items: leaders });
    TEAMS.forEach((t) => {
      const items = shown.filter((c) => c.team === t).sort((a, b) => a.step - b.step);
      if (items.length) out.push({ key: t, title: TEAM_LABEL[t], sub: `${GROUP_LABEL[TEAM_GROUP[t]]} · ${items.filter((i) => i.enabled).length} of ${items.length} on`, items });
    });
    return out;
  }, [shown]);

  const openNew = () => {
    const t: TeamId = team !== 'all' && team !== 'leaders' ? team : 'sales';
    const steps = live.filter((c) => c.team === t).map((c) => c.step);
    setIsNew(true);
    setEditing({
      id: '', name: '', team: t, group: TEAM_GROUP[t], level: 'worker', reportsTo: `${t}-head`, step: (steps.length ? Math.max(...steps) : 0) + 1,
      does: '', wakesOn: ['task.handoff'], tools: [], trust: 'look', needsPerson: false, model: 'claude-haiku-5-5', dailyRunLimit: 40, enabled: false,
    });
  };

  if (cards === null) {
    return <div className="p-6 text-sm text-secondary">Loading agents…</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-ink">Agents</h1>
          <p className="mt-1 max-w-[60ch] text-sm text-secondary">
            Every AI agent is a card. Switch it on or off, change what it may do, add new ones or remove old ones.
            Saving, sending, payments, salary and access always wait for a person.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {stats.on > 0 && (
            <button type="button" onClick={pauseAll} className="inline-flex h-10 items-center rounded-btn bg-error-light px-4 text-sm font-bold text-error-dark hover:bg-error hover:text-white">
              Pause all
            </button>
          )}
          {live.length > 0 && (
            <button type="button" onClick={openNew} className="inline-flex h-10 items-center gap-1.5 rounded-btn bg-primary px-4 text-sm font-bold text-white hover:bg-primary-dark">
              <Plus size={16} /> Add agent
            </button>
          )}
        </div>
      </header>

      {live.length === 0 ? (
        <section className="rounded-card bg-paper p-8 text-center shadow-card">
          <Bot size={36} className="mx-auto text-primary" />
          <h2 className="mt-3 text-lg font-bold text-ink">No agents yet</h2>
          <p className="mx-auto mt-1 max-w-[52ch] text-sm text-secondary">
            Load the first draft: {AGENT_SEED.length} agents for all seven teams, with their heads, three managers and the Chief. All of them start switched off.
          </p>
          <button type="button" disabled={seeding} onClick={loadDraft} className="mt-5 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-50">
            {seeding ? 'Loading…' : 'Load the draft agents'}
          </button>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Agents', stats.total, 'in the list'],
              ['Switched on', stats.on, stats.on ? 'working' : 'none yet'],
              ['Can run today', stats.ready, 'all their tools exist'],
              ['Ask a person', stats.person, 'have a decision point'],
            ].map(([label, n, hint]) => (
              <div key={label as string} className="rounded-card bg-paper px-4 py-3 shadow-card">
                <div className="text-xs font-semibold text-secondary">{label}</div>
                <div className="text-3xl font-bold leading-tight tabular-nums text-ink">{n}</div>
                <div className="text-xs text-secondary">{hint}</div>
              </div>
            ))}
          </section>

          <p className="rounded-card bg-warning-light px-4 py-3 text-sm text-warning-dark">
            The engine that runs agents is not built yet. Switches are saved now and take effect once it is running.
          </p>

          <nav aria-label="Teams" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
            {(['all', 'leaders', ...TEAMS] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTeam(t)} aria-pressed={team === t}
                className={`h-9 shrink-0 rounded-btn px-4 text-sm font-semibold ${team === t ? 'bg-ink text-paper' : 'text-secondary hover:bg-well hover:text-ink'}`}>
                {t === 'all' ? 'All' : t === 'leaders' ? 'Chief & managers' : TEAM_LABEL[t]}
              </button>
            ))}
          </nav>

          <div className="space-y-5">
            {groups.map((g) => (
              <section key={g.key} className="rounded-card bg-paper shadow-card">
                <header className="flex items-baseline justify-between gap-3 border-b border-black/[0.06] px-5 pb-3 pt-4">
                  <h2 className="text-base font-bold text-ink">{g.title}</h2>
                  <span className="text-xs text-secondary">{g.sub}</span>
                </header>
                <ul className="divide-y divide-black/[0.05]">
                  {g.items.map((c) => {
                    const missing = missingTools(c);
                    return (
                      <li key={c.id} className="flex items-start gap-3 px-5 py-3">
                        <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-btn text-xs font-bold tabular-nums ${c.level === 'worker' ? 'bg-well text-secondary' : 'bg-primary text-white'}`}>
                          {c.level === 'worker' ? c.step : c.level === 'head' ? 'H' : c.level === 'manager' ? 'M' : 'C'}
                        </span>
                        <button type="button" onClick={() => { setIsNew(false); setEditing(c); }} className="min-w-0 flex-1 text-left">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm font-bold text-ink">{c.name}</span>
                            <span className={`rounded-btn px-2 py-0.5 text-[11px] font-bold ${TRUST_STYLE[c.trust]}`}>{TRUST_LABEL[c.trust]}</span>
                            {c.needsPerson && <span className="inline-flex items-center gap-1 rounded-btn bg-warning-light px-2 py-0.5 text-[11px] font-bold text-warning-dark"><UserRound size={11} /> Person decides</span>}
                            {missing.length > 0 && <span className="inline-flex items-center gap-1 rounded-btn bg-well px-2 py-0.5 text-[11px] font-semibold text-secondary" title={missing.join(', ')}><Wrench size={11} /> Needs {missing.length} tool{missing.length > 1 ? 's' : ''}</span>}
                          </div>
                          <p className="mt-0.5 text-xs text-secondary [text-wrap:pretty]">{c.does}</p>
                          <p className="mt-1 text-[11px] text-secondary/80">Wakes on: {c.wakesOn.map(eventLabel).join(' · ')}</p>
                        </button>
                        <Switch on={c.enabled} onChange={() => toggle(c)} label={`${c.name} on or off`} disabled={!c.enabled && missing.length > 0} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      {editing && (
        <Editor
          card={editing} isNew={isNew} all={live}
          onClose={() => setEditing(null)}
          onSave={async (c) => {
            const problems = validateCard(c, isNew ? [...live, c] : live.map((o) => (o.id === c.id ? c : o)));
            if (problems.length) { toast.error(problems[0]); return false; }
            try {
              await setDoc(doc(db, 'agent_registry', c.id), { ...c, archived: false, ...(isNew ? { createdAt: serverTimestamp() } : {}), ...stamp() }, { merge: true });
              toast.success(isNew ? 'Agent added (off)' : 'Saved');
              return true;
            } catch (e) { console.error(e); toast.error('Could not save'); return false; }
          }}
          onRemove={async (c) => {
            if (live.some((o) => o.reportsTo === c.id)) { toast.error('Other agents report to this one. Move them first.'); return; }
            if (!(await askConfirm({ title: `Remove ${c.name}?`, body: 'It is switched off and hidden. Its history stays in the log.', confirmLabel: 'Remove', danger: true }))) return;
            await updateDoc(doc(db, 'agent_registry', c.id), { archived: true, enabled: false, ...stamp() });
            toast.success('Agent removed');
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};

const Editor: React.FC<{
  card: Stored; isNew: boolean; all: Stored[];
  onClose: () => void; onSave: (c: AgentCard) => Promise<boolean>; onRemove: (c: Stored) => void;
}> = ({ card, isNew, all, onClose, onSave, onRemove }) => {
  const [c, setC] = useState<AgentCard>(card);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof AgentCard>(k: K, v: AgentCard[K]) => setC((p) => ({ ...p, [k]: v }));
  const bosses = all.filter((o) => o.id !== c.id && o.level !== 'worker');
  const toggleIn = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const problems = validateCard(c, isNew ? [...all, c] : all.map((o) => (o.id === c.id ? c : o)));

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const field = 'mt-1 w-full rounded-input bg-well px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-primary';
  const chip = (on: boolean) => `rounded-btn px-2.5 py-1 text-xs font-semibold ${on ? 'bg-primary text-white' : 'bg-well text-secondary hover:text-ink'}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onMouseDown={onClose}>
      <aside role="dialog" aria-modal="true" aria-label={isNew ? 'Add agent' : `Edit ${card.name}`}
        className="flex h-full w-full max-w-lg flex-col bg-paper shadow-panel" onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4">
          <h2 className="text-lg font-bold text-ink">{isNew ? 'Add agent' : card.name}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-btn text-secondary hover:bg-well"><X size={18} /></button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <label className="block text-xs font-semibold text-secondary">Name
            <input className={field} value={c.name} onChange={(e) => {
              const name = e.target.value;
              setC((p) => ({ ...p, name, ...(isNew ? { id: `${p.team ?? 'agent'}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}` } : {}) }));
            }} />
          </label>
          <label className="block text-xs font-semibold text-secondary">What it does
            <textarea className={`${field} min-h-[72px]`} value={c.does} onChange={(e) => set('does', e.target.value)} />
          </label>
          {isNew && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-secondary">Team
                <select className={field} value={c.team ?? ''} onChange={(e) => {
                  const t = e.target.value as TeamId;
                  setC((p) => ({ ...p, team: t, group: TEAM_GROUP[t], reportsTo: `${t}-head`, id: p.name ? `${t}-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}` : '' }));
                }}>
                  {TEAMS.map((t) => <option key={t} value={t}>{TEAM_LABEL[t]}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-secondary">Step number
                <input type="number" min={1} className={field} value={c.step} onChange={(e) => set('step', Number(e.target.value) || 1)} />
              </label>
            </div>
          )}
          <label className="block text-xs font-semibold text-secondary">Reports to
            <select className={field} value={c.reportsTo ?? ''} disabled={c.level === 'chief'} onChange={(e) => set('reportsTo', e.target.value)}>
              {c.level === 'chief' && <option value="">You (owner)</option>}
              {bosses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>

          <fieldset>
            <legend className="text-xs font-semibold text-secondary">What it may do</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(['look', 'tidy', 'draft'] as Trust[]).map((t) => (
                <button key={t} type="button" onClick={() => set('trust', t)} aria-pressed={c.trust === t}
                  className={`rounded-card px-3 py-2 text-left ${c.trust === t ? 'bg-primary text-white' : 'bg-well text-ink hover:bg-surface-hover'}`}>
                  <div className="text-sm font-bold">{TRUST_LABEL[t]}</div>
                  <div className={`text-[11px] leading-snug ${c.trust === t ? 'text-white/85' : 'text-secondary'}`}>{TRUST_HINT[t]}</div>
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={c.needsPerson} onChange={(e) => set('needsPerson', e.target.checked)} className="h-4 w-4 accent-primary" />
              A person decides before this step finishes
            </label>
          </fieldset>

          <fieldset>
            <legend className="text-xs font-semibold text-secondary">Wakes on</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AGENT_EVENTS.map((e) => (
                <button key={e} type="button" aria-pressed={c.wakesOn.includes(e)} onClick={() => set('wakesOn', toggleIn<AgentEvent>(c.wakesOn, e))} className={chip(c.wakesOn.includes(e))}>{eventLabel(e)}</button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-xs font-semibold text-secondary">Tools it may use</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AVAILABLE_TOOLS.map((t) => (
                <button key={t} type="button" aria-pressed={c.tools.includes(t)} onClick={() => set('tools', toggleIn<AgentTool>(c.tools, t))} className={chip(c.tools.includes(t))}>{t.replace(/_/g, ' ')}</button>
              ))}
            </div>
            <p className="mt-3 text-[11px] font-semibold text-secondary">Not built yet</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {PLANNED_TOOLS.map((t) => (
                <button key={t} type="button" aria-pressed={c.tools.includes(t)} onClick={() => set('tools', toggleIn<AgentTool>(c.tools, t))} className={`${chip(c.tools.includes(t))} border border-dashed border-black/10`}>{t.replace(/_/g, ' ')}</button>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-secondary">Model
              <select className={field} value={c.model} onChange={(e) => set('model', e.target.value as AgentCard['model'])}>
                <option value="claude-haiku-5-5">Haiku (fast, cheap)</option>
                <option value="claude-sonnet-5-5">Sonnet (stronger)</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-secondary">Runs per day, at most
              <input type="number" min={1} max={500} className={field} value={c.dailyRunLimit} onChange={(e) => set('dailyRunLimit', Number(e.target.value) || 1)} />
            </label>
          </div>

          {problems.length > 0 && (
            <ul className="space-y-1 rounded-card bg-error-light px-4 py-3 text-xs text-error-dark">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-black/[0.06] px-5 py-4">
          {!isNew && c.level === 'worker' ? (
            <button type="button" onClick={() => onRemove(card)} className="inline-flex h-10 items-center gap-1.5 rounded-btn px-3 text-sm font-semibold text-error-dark hover:bg-error-light">
              <Archive size={15} /> Remove
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-10 rounded-btn px-4 text-sm font-semibold text-secondary hover:bg-well">Cancel</button>
            <button type="button" disabled={saving || problems.length > 0} onClick={async () => { setSaving(true); const ok = await onSave(c); setSaving(false); if (ok) onClose(); }}
              className="h-10 rounded-btn bg-primary px-5 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-50">
              {saving ? 'Saving…' : isNew ? 'Add agent' : 'Save'}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
};

export default AgentsPage;
