// Live agent workspace: an isometric office floor, one lit island per team, a
// desk, glowing screen and seated figure per agent. Work moves from desk to
// desk as the engine updates `agent_tasks`. While no agent is switched on it
// plays a clearly labelled demo order.
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { AlertTriangle, Pause, Play, UserRound, X } from 'lucide-react';
import { db } from '../../lib/firebase';
import { AGENT_SEED, type AgentCard } from '../../utils/agentRegistry';
import {
  DEMO_STEPS, ISLANDS, STATUS_LABEL, demoTask, islandStats, seatAgents, type AgentTask, type IslandId,
} from '../../utils/agentWorkspace';

const AgentScene3D = lazy(() => import('./AgentScene3D'));

const STATUS_DOT: Record<AgentTask['status'], string> = {
  queued: '#9FB3B1', working: '#5FD3C6', waiting_person: '#F5B547', stuck: '#F07A6A', done: '#8FB98A',
};
export const AgentWorkspace: React.FC = () => {
  const [registry, setRegistry] = useState<AgentCard[] | null>(null);
  const [liveTasks, setLiveTasks] = useState<AgentTask[]>([]);
  const [demoStep, setDemoStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [focusIsland, setFocusIsland] = useState<IslandId | null>(null);

  useEffect(() => onSnapshot(collection(db, 'agent_registry'), (s) => {
    setRegistry(s.docs.map((d) => ({ ...(d.data() as AgentCard & { archived?: boolean }), id: d.id })).filter((c) => !c.archived));
  }, () => setRegistry([])), []);

  useEffect(() => onSnapshot(query(collection(db, 'agent_tasks'), orderBy('updatedAt', 'desc'), limit(30)), (s) => {
    setLiveTasks(s.docs.map((d) => ({ ...(d.data() as AgentTask), id: d.id })));
  }, () => setLiveTasks([])), []);

  const cards = registry && registry.length ? registry : AGENT_SEED;
  const usingDraft = !registry || registry.length === 0;
  const demo = liveTasks.length === 0;
  const tasks: AgentTask[] = useMemo(() => (demo ? [demoTask(demoStep)] : liveTasks.filter((t) => t.status !== 'done')), [demo, demoStep, liveTasks]);
  const feed: AgentTask[] = demo ? DEMO_STEPS.slice(0, demoStep + 1).map((_, i) => demoTask(i)).reverse() : liveTasks;

  useEffect(() => {
    if (!demo || !playing) return;
    const t = setTimeout(() => setDemoStep((s) => (s + 1) % DEMO_STEPS.length), demoStep === DEMO_STEPS.length - 1 ? 7000 : 6500);
    return () => clearTimeout(t);
  }, [demo, playing, demoStep]);

  const seats = useMemo(() => seatAgents(cards), [cards]);
  const seatOf = useMemo(() => new Map(seats.map((s) => [s.agentId, s])), [seats]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const taskAt = useMemo(() => new Map(tasks.map((t) => [t.agentId, t])), [tasks]);
  const stats = useMemo(() => islandStats(cards, tasks), [cards, tasks]);
  const doneByIsland = useMemo(() => {
    const m: Partial<Record<IslandId, number>> = {};
    const path = demo ? demoTask(demoStep).path.slice(0, -1) : liveTasks.filter((t) => t.status === 'done').map((t) => t.agentId);
    path.forEach((id) => { const s = seatOf.get(id); if (s) m[s.island] = (m[s.island] ?? 0) + 1; });
    return m;
  }, [demo, demoStep, liveTasks, seatOf]);

  const lead = tasks[0];
  const pickedCard = picked ? byId.get(picked) : undefined;
  const pickedTask = picked ? taskAt.get(picked) : undefined;
  const pickedIsland = focusIsland ?? (pickedCard ? seatOf.get(pickedCard.id)?.island : undefined);
  const totals = tasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const onCount = cards.filter((c) => c.enabled).length;

  return (
    <section aria-label="Agent workspace" className="overflow-hidden rounded-card bg-night text-night-text shadow-card">
      <style>{`
        @keyframes awBob { to { transform: translateY(-1.6px) } }
        @keyframes awFloat { to { transform: translateY(-3px) } }
        @keyframes awDash { to { stroke-dashoffset: -14 } }
        @keyframes awPulse { 0%,100% { opacity: .35 } 50% { opacity: 1 } }
        .aw-desk:focus-visible .aw-ring { opacity: 1 }
        @media (prefers-reduced-motion: reduce) { .aw-motion { animation: none !important } }
      `}</style>

      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-white">Agent workspace</h2>
            {demo ? (
              <span className="rounded-btn border border-signal-wait/30 bg-signal-wait/10 px-2.5 py-0.5 text-xs font-bold text-signal-wait">Demo · no agents switched on yet</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-btn border border-signal-live/30 bg-signal-live/10 px-2.5 py-0.5 text-xs font-bold text-signal-live">
                <span className="aw-motion h-1.5 w-1.5 rounded-btn bg-signal-live" style={{ animation: 'awPulse 1.6s ease-in-out infinite' }} /> Live
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-night-muted">
            {cards.length} agents{usingDraft ? ' (draft list)' : ''} · {onCount} switched on · tap anyone to see what they're doing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([['working', 'Working'], ['waiting_person', 'Waiting for you'], ['stuck', 'Stuck']] as const).map(([k, l]) => (
            <span key={k} className="inline-flex items-center gap-2 whitespace-nowrap rounded-btn border border-white/[0.08] bg-night-raised px-3 py-1.5 text-xs tabular-nums">
              <span className="h-2 w-2 rounded-btn" style={{ background: STATUS_DOT[k], boxShadow: `0 0 8px ${STATUS_DOT[k]}` }} />
              <b className="text-sm text-white">{totals[k] ?? 0}</b> {l}
            </span>
          ))}
          {demo && (
            <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause demo' : 'Play demo'}
              className="flex h-9 w-9 items-center justify-center rounded-btn border border-white/[0.08] bg-night-raised text-white transition-colors duration-150 hover:bg-white/[0.12] active:scale-[0.97]">
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
          )}
        </div>
      </header>

      <div className="grid items-start gap-3 px-3 pb-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">

        <div className="relative min-w-0 overflow-hidden rounded-card border border-white/[0.06]">
          <div className="h-[420px] sm:h-[480px] lg:h-[540px]" role="img" aria-label="3D office with one desk per agent. Drag to turn, pinch or scroll to zoom, tap a team to go inside.">
            <Suspense fallback={<div className="flex h-full items-center justify-center text-xs text-night-muted">Opening the office…</div>}>
              <AgentScene3D cards={cards} seats={seats} taskAt={taskAt} lead={lead} picked={picked} focus={focusIsland}
                onPickAgent={(id) => { setPicked(id); }}
                onFocus={(id) => { setFocusIsland(id); setPicked(null); }} />
            </Suspense>
          </div>
          {focusIsland && (
            <button type="button" onClick={() => setFocusIsland(null)}
              className="absolute left-3 top-3 z-30 rounded-btn border border-white/[0.1] bg-night-raised px-3.5 py-2 text-xs font-bold text-white shadow-card transition-colors duration-150 hover:bg-white/[0.12] active:scale-[0.97]">
              ← Whole office
            </button>
          )}
          <p className="pointer-events-none absolute right-3 top-3 z-30 hidden rounded-btn bg-night-raised/90 px-3 py-1.5 text-xs text-night-muted sm:block">Drag to turn · scroll to zoom · tap a team</p>

          {pickedCard && (
            <div className="absolute bottom-3 left-3 right-3 max-w-sm rounded-card border border-white/[0.08] bg-night-raised p-4 text-night-text shadow-panel sm:right-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">{pickedCard.name}</div>
                  <div className="text-xs text-night-muted [text-wrap:pretty]">{pickedCard.does}</div>
                </div>
                <button type="button" onClick={() => setPicked(null)} aria-label="Close" className="-mr-2 -mt-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-btn text-night-muted hover:bg-white/[0.08]"><X size={16} /></button>
              </div>
              <div className="mt-3 rounded-input border border-white/[0.06] bg-night px-3 py-2 text-xs">
                {pickedTask ? (
                  <>
                    <div className="inline-flex items-center gap-1.5 font-bold" style={{ color: STATUS_DOT[pickedTask.status] }}>
                      <span className="h-1.5 w-1.5 rounded-btn" style={{ background: STATUS_DOT[pickedTask.status] }} />{STATUS_LABEL[pickedTask.status]}
                    </div>
                    <div className="mt-1 text-night-text">{pickedTask.note}</div>
                    {pickedTask.waitingFor && <div className="mt-1.5 inline-flex items-center gap-1 font-semibold text-signal-wait"><UserRound size={12} /> {pickedTask.waitingFor}</div>}
                  </>
                ) : <span className="text-night-muted">{pickedCard.enabled ? 'Free, waiting for work' : 'Switched off'}</span>}
              </div>
              <Link to="/agents" className="mt-3 inline-flex text-xs font-bold text-signal-live hover:text-white">Open in Agents →</Link>
            </div>
          )}
        </div>

        <nav aria-label="Teams" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ISLANDS.map((isl) => {
            const st = stats[isl.id];
            const done = doneByIsland[isl.id] ?? 0;
            const on = pickedIsland === isl.id;
            return (
              <button key={isl.id} type="button" onClick={() => { setFocusIsland((f) => (f === isl.id ? null : isl.id)); setPicked(null); }}
                className={`rounded-card border px-3 py-2.5 text-left transition-colors duration-150 ${on ? 'border-signal-live/50 bg-white/[0.07]' : 'border-white/[0.06] bg-night-raised hover:bg-white/[0.05]'}`}>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-btn" style={{ background: isl.tint, boxShadow: `0 0 0 2px ${isl.edge}` }} />
                  <span className="text-xs font-bold uppercase tracking-wide text-white">{isl.label}</span>
                  <span className="ml-auto text-xs tabular-nums text-night-muted">{st.agents}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 whitespace-nowrap text-xs tabular-nums text-night-muted">
                  <span><b className="text-night-text">{st.doing}</b> doing</span>
                  <span><b className="text-signal-wait">{st.waiting + st.stuck}</b> waiting</span>
                  <span><b className="text-night-text">{done}</b> done</span>
                </div>
              </button>
            );
          })}
        </nav>
        </div>

        <aside aria-label="Work feed" className="flex min-w-0 flex-col rounded-card border border-white/[0.06] bg-night-raised">
          <div className="flex items-center justify-between px-4 pb-2 pt-3.5">
            <span className="text-xs font-bold uppercase tracking-wide text-night-muted">{demo ? 'Demo order' : 'Latest work'}</span>
            {demo && <span className="text-xs tabular-nums text-night-muted">{demoStep + 1}/{DEMO_STEPS.length}</span>}
          </div>
          {demo && (
            <div className="mx-4 mb-2 h-1 overflow-hidden rounded-btn bg-white/[0.06]">
              <div className="h-full rounded-btn bg-signal-live transition-[width] duration-500 ease-out" style={{ width: `${((demoStep + 1) / DEMO_STEPS.length) * 100}%` }} />
            </div>
          )}
          <ol className="max-h-[440px] flex-1 space-y-1 overflow-y-auto px-2 pb-3">
            {feed.slice(0, 18).map((t, i) => {
              const c = byId.get(t.agentId);
              const current = i === 0;
              return (
                <li key={`${t.id}-${t.agentId}-${i}`}>
                  <button type="button" onClick={() => { setPicked(t.agentId); setFocusIsland(null); }}
                    className={`flex w-full items-start gap-2.5 rounded-input px-2.5 py-2 text-left transition-colors duration-150 ${current ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'}`}>
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-btn" style={{ background: STATUS_DOT[t.status], boxShadow: current ? `0 0 8px ${STATUS_DOT[t.status]}` : undefined }} />
                    <span className="min-w-0">
                      <span className={`block text-xs font-bold ${current ? 'text-white' : 'text-night-soft'}`}>{c?.name ?? t.agentId}</span>
                      <span className="block text-xs text-night-muted [text-wrap:pretty]">{t.note}</span>
                      {t.waitingFor && current && (
                        <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-signal-wait">
                          {t.status === 'stuck' ? <AlertTriangle size={11} /> : <UserRound size={11} />} {t.waitingFor}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
    </section>
  );
};

export default AgentWorkspace;
