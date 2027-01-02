// Dashboard tiles for moves. BriefHero: the one move to do first (the focal
// point). UpNextList: the rest, tagged by team. Both fill their grid cell.
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type { MoveAction, TeamMove } from '../../utils/dashboardMoves';

type Team = { label: string; dot: string };
const TEAMS: Record<string, Team> = {
  money: { label: 'Money', dot: 'bg-primary' },
  sales: { label: 'Sales', dot: 'bg-tertiary' },
  design: { label: 'Design', dot: 'bg-secondary' },
  production: { label: 'Production', dot: 'bg-warning' },
  hr: { label: 'Team', dot: 'bg-success' },
};
function teamOf(id: string): Team {
  if (['collect', 'accepted', 'advances'].includes(id)) return TEAMS.money;
  if (['followups', 'waiting', 'l_new'].includes(id)) return TEAMS.sales;
  if (id.startsWith('d_')) return TEAMS.design;
  if (id.startsWith('p_') || id === 'production') return TEAMS.production;
  if (id.startsWith('h_')) return TEAMS.hr;
  return TEAMS.money;
}

export function BriefHero({ moves, onAction, emptyText, className = '' }: { moves: TeamMove[]; onAction: (a: MoveAction) => void; emptyText?: string; className?: string }) {
  const [first, ...rest] = moves;
  const urgentLeft = rest.filter((m) => m.urgent).length;
  return (
    <section aria-labelledby="brief-title" className={`relative flex flex-col justify-between overflow-hidden rounded-card bg-primary-dark p-5 text-white shadow-card sm:p-7 ${className}`}>
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border-[32px] border-white/[0.05]" />
      <span aria-hidden className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full border-[24px] border-white/[0.04]" />
      {first ? (
        <>
          <div className="relative min-w-0">
            <p id="brief-title" className="text-xs font-semibold uppercase tracking-wider text-white/60">Do this first · {teamOf(first.id).label}</p>
            <h2 className="mt-3 max-w-xl text-2xl font-semibold leading-tight tracking-tight !text-white [text-wrap:balance] sm:text-3xl xl:text-4xl">{first.title}</h2>
            <p className="mt-2 text-sm text-white/70">{first.detail}</p>
          </div>
          <div className="relative mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => onAction(first.action)}
              className="group inline-flex h-11 items-center gap-2 rounded-btn bg-white px-5 text-sm font-semibold text-primary-dark transition-transform active:scale-[0.97]">
              {first.actionLabel} <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>
            {rest.length > 0 && <p className="text-xs text-white/60">{rest.length} more {rest.length === 1 ? 'move' : 'moves'} waiting{urgentLeft ? ` · ${urgentLeft} urgent` : ''}</p>}
          </div>
        </>
      ) : (
        <p id="brief-title" className="relative flex items-center gap-2 text-lg font-semibold">
          <CheckCircle2 size={20} aria-hidden /> {emptyText || 'All caught up: nothing waiting on you right now.'}
        </p>
      )}
    </section>
  );
}

export function UpNextList({ moves, onAction, className = '' }: { moves: TeamMove[]; onAction: (a: MoveAction) => void; className?: string }) {
  if (moves.length === 0) return null;
  return (
    <section aria-labelledby="next-title" className={`flex flex-col rounded-card bg-paper shadow-card ${className}`}>
      <div className="flex items-baseline justify-between px-4 pb-1 pt-4 sm:px-5">
        <h2 id="next-title" className="!text-xs font-semibold uppercase tracking-wider !text-secondary">Up next</h2>
        <span className="text-xs tabular-nums text-secondary">{moves.length}</span>
      </div>
      <ol className="flex-1">
        {moves.map((m) => {
          const t = teamOf(m.id);
          return (
            <li key={m.id} className="border-t border-ink/[0.06] first:border-t-0">
              <button type="button" onClick={() => onAction(m.action)}
                className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 text-left transition-colors hover:bg-surface/60 sm:px-5">
                <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{m.title}</span>
                  <span className="block truncate text-xs text-secondary">
                    <span className="font-medium">{t.label}</span>
                    {m.urgent && <span className="font-semibold text-error"> · Urgent</span>} · {m.detail}
                  </span>
                </span>
                <ArrowRight size={15} className="text-primary transition-transform group-hover:translate-x-0.5" aria-label={m.actionLabel} />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
