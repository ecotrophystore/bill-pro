// Dashboard blocks. TodayBrief: the one move to do first (the focal point),
// then the rest as a short list tagged by team. MoneyLedger: the period's
// numbers in one card, each row opening the records behind it.
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { inr, type MoveAction, type Pulse, type TeamMove } from '../../utils/dashboardMoves';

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

export function TodayBrief({ moves, onAction, emptyText }: { moves: TeamMove[]; onAction: (a: MoveAction) => void; emptyText?: string }) {
  const [first, ...rest] = moves;
  const urgentLeft = rest.filter((m) => m.urgent).length;
  return (
    <div className="space-y-4">
      <section aria-labelledby="brief-title" className="relative overflow-hidden rounded-card bg-primary-dark p-5 text-white shadow-card-hover sm:p-7">
        <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border-[28px] border-white/[0.05]" />
        {first ? (
          <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <p id="brief-title" className="text-xs font-semibold uppercase tracking-wider text-white/60">
                Do this first · {teamOf(first.id).label}
              </p>
              <h2 className="mt-2 text-2xl font-semibold leading-tight tracking-tight !text-white [text-wrap:balance] sm:text-[32px]">{first.title}</h2>
              <p className="mt-1.5 text-sm text-white/70">{first.detail}</p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-2 md:items-end">
              <button type="button" onClick={() => onAction(first.action)}
                className="group inline-flex h-11 items-center gap-2 rounded-btn bg-white px-5 text-sm font-semibold text-primary-dark transition-transform active:scale-[0.97]">
                {first.actionLabel} <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
              </button>
              {rest.length > 0 && (
                <p className="text-xs text-white/60">
                  {rest.length} more {rest.length === 1 ? 'move' : 'moves'} below{urgentLeft ? ` · ${urgentLeft} urgent` : ''}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p id="brief-title" className="relative flex items-center gap-2 text-lg font-semibold">
            <CheckCircle2 size={20} aria-hidden /> {emptyText || 'All caught up: nothing waiting on you right now.'}
          </p>
        )}
      </section>

      {rest.length > 0 && (
        <section aria-labelledby="next-title" className="rounded-card bg-paper shadow-card">
          <h2 id="next-title" className="px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-secondary sm:px-5">Up next</h2>
          <ol>
            {rest.map((m) => {
              const t = teamOf(m.id);
              return (
                <li key={m.id} className="border-t border-ink/[0.06] first:border-t-0">
                  <button type="button" onClick={() => onAction(m.action)}
                    className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5 text-left transition-colors hover:bg-surface/60 sm:px-5">
                    <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">{m.title}</span>
                      <span className="block truncate text-xs text-secondary">
                        <span className="font-medium">{t.label}</span>
                        {m.urgent && <span className="font-semibold text-error"> · Urgent</span>} · {m.detail}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                      <span className="hidden sm:inline">{m.actionLabel}</span>
                      <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-label={m.actionLabel} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}

export function MoneyLedger({ cards, title, controls, onAction, onWiden }: { cards: Pulse[]; title: string; controls: ReactNode; onAction: (a: MoveAction) => void; onWiden?: () => void }) {
  const quiet = cards.every((c) => c.value === 0);
  return (
    <section aria-labelledby="ledger-title" className="rounded-card bg-paper shadow-card">
      <div className="space-y-3 px-4 pt-4 sm:px-5">
        <h2 id="ledger-title" className="text-xs font-semibold uppercase tracking-wider text-secondary">{title}</h2>
        {controls}
      </div>
      {quiet ? (
        <div className="px-4 pb-5 pt-4 sm:px-5">
          <p className="text-sm text-ink">Nothing billed, received or spent yet in this period.</p>
          {cards.find((c) => c.id === 'received')?.note && <p className="mt-1 text-xs text-secondary">{cards.find((c) => c.id === 'received')?.note}</p>}
          {onWiden && (
            <button type="button" onClick={onWiden} className="group mt-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary">
              See the financial year <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>
          )}
        </div>
      ) : (
      <ul className="mt-2">
        {cards.map((c) => {
          const bad = c.tone === 'bad';
          const value = c.id === 'leads' ? c.value.toLocaleString('en-IN') : inr(c.value);
          return (
            <li key={c.id} className="border-t border-ink/[0.06] first:border-t-0">
              <button type="button" onClick={() => onAction(c.action)}
                className="group w-full px-4 py-3.5 text-left transition-colors hover:bg-surface/60 sm:px-5">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-medium text-secondary">{c.label}</span>
                  {c.change !== null && (
                    <span className={`text-xs font-semibold tabular-nums ${bad ? 'text-error' : c.tone === 'good' ? 'text-success' : 'text-secondary'}`}>
                      {c.change > 0 ? '↑' : c.change < 0 ? '↓' : ''}{Math.abs(c.change)}%
                    </span>
                  )}
                </span>
                <span className={`mt-0.5 block text-2xl font-semibold tabular-nums tracking-tight ${c.id === 'left' && bad ? 'text-error' : 'text-ink'}`}>{value}</span>
                <span className="mt-0.5 block text-xs text-secondary">
                  {c.note}{c.before !== null && <> · Last period {c.id === 'leads' ? c.before.toLocaleString('en-IN') : inr(c.before)}</>}
                </span>
                <span className="mt-1.5 inline-flex min-h-6 items-center gap-1 text-xs font-semibold text-primary">
                  {c.actionLabel} <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      )}
    </section>
  );
}
