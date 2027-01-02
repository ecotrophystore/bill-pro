// Live agent workspace: an isometric floor, one island per team, a desk and a
// small figure per agent. Work moves from desk to desk as the engine updates
// `agent_tasks`. While no agent is switched on it plays a clearly labelled demo.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { AlertTriangle, Pause, Play, UserRound, X } from 'lucide-react';
import { db } from '../../lib/firebase';
import { AGENT_SEED, type AgentCard } from '../../utils/agentRegistry';
import {
  DEMO_STEPS, ISLANDS, STATUS_LABEL, demoTask, islandStats, seatAgents, type AgentTask, type Island, type Seat,
} from '../../utils/agentWorkspace';

const W = 22, H = 11, SLAB = 10;
const P = (x: number, y: number, z = 0): [number, number] => [(x - y) * W, (x + y) * H - z];
const pts = (a: [number, number][]) => a.map((p) => p.join(',')).join(' ');
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const STATUS_DOT: Record<AgentTask['status'], string> = {
  queued: '#9FB3B1', working: '#5FD3C6', waiting_person: '#F5B547', stuck: '#F07A6A', done: '#8FB98A',
};

function IslandSlab({ isl, selected }: { isl: Island; selected: boolean }) {
  const { x, y, w, d } = isl;
  return (
    <g>
      <polygon points={pts([P(x, y + d), P(x + w, y + d), P(x + w, y + d, -SLAB), P(x, y + d, -SLAB)])} fill={isl.edge} />
      <polygon points={pts([P(x + w, y), P(x + w, y + d), P(x + w, y + d, -SLAB), P(x + w, y, -SLAB)])} fill={isl.edge} opacity={0.8} />
      <polygon points={pts([P(x, y), P(x + w, y), P(x + w, y + d), P(x, y + d)])} fill={isl.tint}
        stroke={selected ? '#5FD3C6' : 'rgba(255,255,255,0.06)'} strokeWidth={selected ? 2 : 1} />
    </g>
  );
}

function Desk({ seat, card, task, onPick, picked }: {
  seat: Seat; card: AgentCard; task?: AgentTask; onPick: (id: string) => void; picked: boolean;
}) {
  const { x, y } = seat;
  const active = !!task;
  const lead = card.level !== 'worker';
  const glow = task ? STATUS_DOT[task.status] : card.enabled ? '#5FD3C6' : 'rgba(255,255,255,0.18)';
  const top = [P(x - 0.45, y - 0.25, 6), P(x + 0.45, y - 0.25, 6), P(x + 0.45, y + 0.2, 6), P(x - 0.45, y + 0.2, 6)] as [number, number][];
  const [mx, my] = P(x, y - 0.25, 6);
  const [fx, fy] = P(x, y + 0.55, 0);
  const s = lead ? 1.15 : 1;
  return (
    <g role="button" tabIndex={0} aria-label={`${card.name}${task ? `: ${STATUS_LABEL[task.status]}` : ''}`} className="cursor-pointer outline-none focus-visible:[&_.ring]:opacity-100"
      onClick={() => onPick(card.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(card.id); } }}>
      {/* desk */}
      <polygon points={pts([P(x - 0.45, y + 0.2, 6), P(x + 0.45, y + 0.2, 6), P(x + 0.45, y + 0.2, 0), P(x - 0.45, y + 0.2, 0)])} fill="#B89A74" />
      <polygon points={pts(top)} fill="#E6D3B3" />
      {/* monitor */}
      <rect x={mx - 7} y={my - 13} width={14} height={9} rx={1.5} fill={active ? '#0F1A1A' : '#2A2F30'} stroke={glow} strokeWidth={active ? 1.4 : 0.8} />
      {active && <rect x={mx - 5} y={my - 11} width={10} height={1.4} rx={0.7} fill={glow} opacity={0.9} />}
      {/* person */}
      <g transform={`translate(${fx.toFixed(1)},${fy.toFixed(1)}) scale(${s})`}>
        <ellipse cx={0} cy={1} rx={5} ry={2} fill="#000" opacity={0.25} />
        <g className={active && !reduceMotion() ? 'animate-[bob_1.1s_ease-in-out_infinite_alternate]' : ''}>
          <rect x={-3.5} y={-9} width={7} height={9} rx={3} fill={lead ? '#F2C28B' : '#E9A7A0'} />
          <circle cx={0} cy={-12} r={3.4} fill="#4A2F22" />
        </g>
        <circle className="ring" cx={0} cy={-6} r={9} fill="none" stroke="#5FD3C6" strokeWidth={1.2} opacity={picked ? 1 : 0} />
      </g>
      {task && (task.status === 'waiting_person' || task.status === 'stuck') && (
        <g transform={`translate(${mx.toFixed(1)},${(my - 26).toFixed(1)})`}>
          <polygon points="0,-9 8,5 -8,5" fill={task.status === 'stuck' ? '#F07A6A' : '#F5B547'} stroke="#1B1F20" strokeWidth={0.8} />
          <rect x={-0.9} y={-4} width={1.8} height={5} fill="#1B1F20" /><circle cx={0} cy={3} r={0.9} fill="#1B1F20" />
        </g>
      )}
    </g>
  );
}

function Pill({ x, y, text, tone }: { x: number; y: number; text: string; tone: 'lead' | 'active' }) {
  const w = text.length * 5.6 + 14;
  return (
    <g transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`} pointerEvents="none">
      <rect x={-w / 2} y={-9} width={w} height={15} rx={7.5} fill={tone === 'active' ? '#F3E9DD' : 'rgba(20,28,29,0.85)'} stroke="rgba(255,255,255,0.12)" />
      <text y={2} textAnchor="middle" fontSize={8.5} fontWeight={700} letterSpacing={0.3} fill={tone === 'active' ? '#1F2E2D' : '#DCE7E5'}>{text.toUpperCase()}</text>
    </g>
  );
}

export const AgentWorkspace: React.FC = () => {
  const [registry, setRegistry] = useState<AgentCard[] | null>(null);
  const [liveTasks, setLiveTasks] = useState<AgentTask[]>([]);
  const [demoStep, setDemoStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [parcel, setParcel] = useState<[number, number] | null>(null);
  const [trail, setTrail] = useState<string>('');
  const prevSeat = useRef<Seat | null>(null);

  useEffect(() => onSnapshot(collection(db, 'agent_registry'), (s) => {
    const list = s.docs.map((d) => ({ ...(d.data() as AgentCard & { archived?: boolean }), id: d.id })).filter((c) => !c.archived);
    setRegistry(list);
  }, () => setRegistry([])), []);

  useEffect(() => onSnapshot(query(collection(db, 'agent_tasks'), orderBy('updatedAt', 'desc'), limit(30)), (s) => {
    setLiveTasks(s.docs.map((d) => ({ ...(d.data() as AgentTask), id: d.id })));
  }, () => setLiveTasks([])), []);

  const cards = registry && registry.length ? registry : AGENT_SEED;
  const usingDraft = !registry || registry.length === 0;
  const demo = liveTasks.length === 0;
  const tasks: AgentTask[] = demo ? [demoTask(demoStep)] : liveTasks.filter((t) => t.status !== 'done');
  const feed: AgentTask[] = demo
    ? DEMO_STEPS.slice(0, demoStep + 1).map((_, i) => demoTask(i)).reverse()
    : liveTasks;

  // demo clock
  useEffect(() => {
    if (!demo || !playing) return;
    const t = setTimeout(() => setDemoStep((s) => (s + 1) % DEMO_STEPS.length), demoStep === DEMO_STEPS.length - 1 ? 4500 : 2800);
    return () => clearTimeout(t);
  }, [demo, playing, demoStep]);

  const seats = useMemo(() => seatAgents(cards), [cards]);
  const seatOf = useMemo(() => new Map(seats.map((s) => [s.agentId, s])), [seats]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const taskAt = useMemo(() => new Map(tasks.map((t) => [t.agentId, t])), [tasks]);
  const stats = useMemo(() => islandStats(cards, tasks), [cards, tasks]);

  // walk the lead task's parcel from the previous desk to the current one
  const lead = tasks[0];
  useEffect(() => {
    const to = lead && seatOf.get(lead.agentId);
    if (!to) { setParcel(null); setTrail(''); return; }
    const end = P(to.x + 0.55, to.y + 0.5, 4);
    const from = prevSeat.current;
    prevSeat.current = to;
    if (!from || from.agentId === to.agentId || reduceMotion()) { setParcel(end); setTrail(''); return; }
    const a = P(from.x + 0.55, from.y + 0.5, 4), mid = P(to.x + 0.55, from.y + 0.5, 4);
    setTrail(pts([a, mid, end]));
    const seg1 = Math.hypot(mid[0] - a[0], mid[1] - a[1]), seg2 = Math.hypot(end[0] - mid[0], end[1] - mid[1]);
    const L = seg1 + seg2 || 1, dur = Math.min(1600, 500 + L * 2.2), t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, s = e * L;
      const p: [number, number] = s <= seg1
        ? [a[0] + (mid[0] - a[0]) * (s / (seg1 || 1)), a[1] + (mid[1] - a[1]) * (s / (seg1 || 1))]
        : [mid[0] + (end[0] - mid[0]) * ((s - seg1) / (seg2 || 1)), mid[1] + (end[1] - mid[1]) * ((s - seg1) / (seg2 || 1))];
      setParcel(p);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lead?.agentId, lead, seatOf]);

  const vx0 = Math.min(...ISLANDS.map((i) => P(i.x, i.y + i.d)[0])) - 16;
  const vx1 = Math.max(...ISLANDS.map((i) => P(i.x + i.w, i.y)[0])) + 16;
  const vy0 = Math.min(...ISLANDS.map((i) => P(i.x, i.y)[1])) - 50;
  const vy1 = Math.max(...ISLANDS.map((i) => P(i.x + i.w, i.y + i.d)[1])) + SLAB + 34;
  const islandsSorted = [...ISLANDS].sort((a, b) => a.x + a.y - (b.x + b.y));
  const seatsSorted = [...seats].sort((a, b) => a.x + a.y - (b.x + b.y));
  const pickedCard = picked ? byId.get(picked) : undefined;
  const pickedTask = picked ? taskAt.get(picked) : undefined;
  const pickedIsland = pickedCard ? seatOf.get(pickedCard.id)?.island : undefined;

  const totals = tasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const onCount = cards.filter((c) => c.enabled).length;

  return (
    <section aria-label="Agent workspace" className="overflow-hidden rounded-card bg-night text-night-text shadow-card">
      <style>{'@keyframes bob{to{transform:translateY(-1.5px)}}'}</style>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-white">Agent workspace</h2>
            {demo ? (
              <span className="rounded-btn bg-signal-wait/15 px-2.5 py-0.5 text-xs font-bold text-signal-wait">Demo · no agents switched on yet</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-btn bg-signal-live/15 px-2.5 py-0.5 text-xs font-bold text-signal-live">
                <span className="h-1.5 w-1.5 rounded-btn bg-signal-live" /> Live
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-night-muted">
            {cards.length} agents{usingDraft ? ' (draft list)' : ''} · {onCount} switched on · tap a figure to see what it's doing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          {([['working', 'Working'], ['waiting_person', 'Waiting for you'], ['stuck', 'Stuck']] as const).map(([k, l]) => (
            <span key={k} className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
              <span className="h-2 w-2 rounded-btn" style={{ background: STATUS_DOT[k] }} />
              <b className="text-white">{totals[k] ?? 0}</b> {l}
            </span>
          ))}
          {demo && (
            <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause demo' : 'Play demo'}
              className="flex h-9 w-9 items-center justify-center rounded-btn bg-white/[0.06] text-white hover:bg-white/[0.12]">
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
          )}
        </div>
      </header>

      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative min-w-0">
          <div className="overflow-x-auto overscroll-x-contain">
          <svg viewBox={`${vx0} ${vy0} ${vx1 - vx0} ${vy1 - vy0}`} className="block h-auto w-full min-w-[620px] lg:min-w-0" role="img" aria-label="Office floor with agent desks">
            <defs>
              <radialGradient id="aw-floor" cx="50%" cy="45%" r="65%">
                <stop offset="0%" stopColor="#1E2829" /><stop offset="100%" stopColor="#141C1D" />
              </radialGradient>
            </defs>
            <rect x={vx0} y={vy0} width={vx1 - vx0} height={vy1 - vy0} fill="url(#aw-floor)" />
            {islandsSorted.map((isl) => <IslandSlab key={isl.id} isl={isl} selected={pickedIsland === isl.id} />)}
            {trail && <polyline points={trail} fill="none" stroke="#F5B547" strokeWidth={2} strokeDasharray="1 6" strokeLinecap="round" opacity={0.9} />}
            {seatsSorted.map((s) => {
              const c = byId.get(s.agentId); if (!c) return null;
              return <Desk key={s.agentId} seat={s} card={c} task={taskAt.get(s.agentId)} onPick={(id) => setPicked((p) => (p === id ? null : id))} picked={picked === s.agentId} />;
            })}
            {/* island labels + stats */}
            {ISLANDS.map((isl) => {
              const [lx, ly] = P(isl.x, isl.y + isl.d, -SLAB);
              const st = stats[isl.id];
              return (
                <g key={isl.id} transform={`translate(${lx.toFixed(1)},${(ly + 16).toFixed(1)})`} pointerEvents="none">
                  <text fontSize={11} fontWeight={800} fill="#FFFFFF" letterSpacing={0.4}>{isl.label.toUpperCase()}</text>
                  <text y={13} fontSize={9} fill="#9FB3B1">{st.agents} agents · {st.doing} doing · {st.waiting} waiting</text>
                </g>
              );
            })}
            {/* pills: leaders always, plus whoever holds work */}
            {seats.map((s) => {
              const c = byId.get(s.agentId); if (!c) return null;
              const t = taskAt.get(s.agentId);
              if (!t && c.level !== 'head' && c.level !== 'chief') return null;
              const [px, py] = P(s.x, s.y - 0.25, 6);
              return <Pill key={`p-${s.agentId}`} x={px} y={py - (t && (t.status === 'waiting_person' || t.status === 'stuck') ? 44 : 22)} text={c.name.replace(' agent', '')} tone={t ? 'active' : 'lead'} />;
            })}
            {parcel && lead && (
              <g transform={`translate(${parcel[0].toFixed(1)},${parcel[1].toFixed(1)})`} pointerEvents="none">
                <ellipse cx={0} cy={5} rx={8} ry={3} fill="#000" opacity={0.3} />
                <rect x={-7} y={-9} width={14} height={12} rx={2} fill="#F5B547" stroke="#8A5300" strokeWidth={0.8} />
                <line x1={0} y1={-9} x2={0} y2={3} stroke="#8A5300" strokeWidth={0.8} />
                {lead.ref && <text y={-13} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#F5B547">{lead.ref}</text>}
              </g>
            )}
          </svg>
          </div>

          {pickedCard && (
            <div className="absolute bottom-3 left-3 right-3 max-w-sm rounded-card bg-surface p-4 text-ink shadow-panel sm:right-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold">{pickedCard.name}</div>
                  <div className="text-xs text-secondary">{pickedCard.does}</div>
                </div>
                <button type="button" onClick={() => setPicked(null)} aria-label="Close" className="-mr-2 -mt-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-btn text-secondary hover:bg-well"><X size={16} /></button>
              </div>
              <div className="mt-3 rounded-input bg-paper px-3 py-2 text-xs">
                {pickedTask ? (
                  <>
                    <div className="font-bold" style={{ color: pickedTask.status === 'stuck' ? '#B3261E' : pickedTask.status === 'waiting_person' ? '#8A5300' : '#004D40' }}>{STATUS_LABEL[pickedTask.status]}</div>
                    <div className="mt-0.5">{pickedTask.note}</div>
                    {pickedTask.waitingFor && <div className="mt-1 inline-flex items-center gap-1 font-semibold text-warning-dark"><UserRound size={12} /> {pickedTask.waitingFor}</div>}
                  </>
                ) : <span className="text-secondary">{pickedCard.enabled ? 'Free: waiting for work' : 'Switched off'}</span>}
              </div>
              <Link to="/agents" className="mt-3 inline-flex text-xs font-bold text-primary hover:text-primary-dark">Open in Agents →</Link>
            </div>
          )}
        </div>

        <aside aria-label="Work feed" className="border-t border-white/[0.06] lg:border-l lg:border-t-0">
          <div className="px-5 pb-2 pt-4 text-xs font-bold text-night-muted">{demo ? 'Demo order: every step' : 'Latest work'}</div>
          <ol className="max-h-[420px] space-y-1 overflow-y-auto px-3 pb-4">
            {feed.slice(0, 18).map((t, i) => {
              const c = byId.get(t.agentId);
              const current = i === 0;
              return (
                <li key={`${t.id}-${t.agentId}-${i}`}>
                  <button type="button" onClick={() => setPicked(t.agentId)}
                    className={`flex w-full items-start gap-2.5 rounded-input px-2 py-2 text-left ${current ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]'}`}>
                    <span className="mt-1 h-2 w-2 shrink-0 rounded-btn" style={{ background: STATUS_DOT[t.status] }} />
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
