// Dashboard blocks: the ranked "next moves" list and the money cards. Every
// row and card ends in one action that opens the records behind it.
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { inr, type MoveAction, type Pulse, type TeamMove } from '../../utils/dashboardMoves';

export function NextMoves({ moves, onAction, emptyText }: { moves: TeamMove[]; onAction: (a: MoveAction) => void; emptyText?: string }) {
  return (
    <section aria-labelledby="moves-title" className="rounded-card bg-paper shadow-card">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-5">
        <h2 id="moves-title" className="text-base font-semibold text-ink">Your next moves</h2>
        {moves.length > 0 && <span className="text-xs text-secondary">Most urgent first</span>}
      </div>
      {moves.length === 0 ? (
        <p className="flex items-center gap-2 px-4 pb-5 pt-3 text-sm text-secondary sm:px-5">
          <CheckCircle2 size={16} className="text-primary" aria-hidden /> {emptyText || 'All caught up: nothing waiting on you right now.'}
        </p>
      ) : (
        <ol className="mt-2 divide-y divide-ink/[0.06]">
          {moves.map((m, i) => (
            <li key={m.id}>
              <button type="button" onClick={() => onAction(m.action)}
                className="group flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface/60 sm:px-5">
                <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${m.urgent ? 'bg-error/10 text-error' : 'bg-surface text-secondary'}`}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{m.title}</span>
                  <span className="block text-xs text-secondary">{m.urgent && <span className="font-semibold text-error">Urgent · </span>}{m.detail}</span>
                </span>
                <span className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-primary sm:inline-flex">
                  {m.actionLabel} <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <ArrowRight size={16} className="shrink-0 text-primary sm:hidden" aria-label={m.actionLabel} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function PulseCards({ cards, periodLabel, onAction }: { cards: Pulse[]; periodLabel: string; onAction: (a: MoveAction) => void }) {
  return (
    <section aria-labelledby="pulse-title">
      <h2 id="pulse-title" className="mb-2 text-base font-semibold text-ink">{periodLabel}</h2>
      <div className={`grid grid-cols-2 gap-3 ${cards.length > 2 ? 'xl:grid-cols-4' : ''}`}>
        {cards.map((c) => (
          <article key={c.id} className="flex min-w-0 flex-col rounded-card bg-paper p-3.5 shadow-card sm:p-4">
            <p className="text-xs font-medium text-secondary">{c.label}</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <p className={`text-xl font-bold tabular-nums sm:text-2xl ${c.id === 'left' && c.tone === 'bad' ? 'text-error' : 'text-ink'}`}>{c.id === 'leads' ? c.value.toLocaleString('en-IN') : inr(c.value)}</p>
              {c.change !== null && (
                <span className={`text-xs font-semibold tabular-nums ${c.tone === 'bad' ? 'text-error' : c.tone === 'good' ? 'text-primary' : 'text-secondary'}`}>
                  {c.change > 0 ? '↑' : c.change < 0 ? '↓' : ''}{Math.abs(c.change)}% vs last period
                </span>
              )}
            </div>
            {c.before !== null && <p className="mt-0.5 text-xs tabular-nums text-secondary">Last period: {c.id === 'leads' ? c.before.toLocaleString('en-IN') : inr(c.before)}</p>}
            <p className="mt-2 flex-1 text-xs text-secondary sm:text-sm">{c.note}</p>
            <button type="button" onClick={() => onAction(c.action)}
              className="group mt-3 inline-flex min-h-10 items-center gap-1 self-start text-sm font-semibold text-primary hover:text-primary-dark">
              {c.actionLabel} <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
