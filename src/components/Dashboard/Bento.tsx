// Bento tiles for the dashboard: a big "money received" tile with the period
// picker and collection bar, and small stat tiles. Every tile opens the
// records behind it.
import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { inr } from '../../utils/dashboardMoves';

type Tone = 'good' | 'bad' | 'plain';
const toneText = (t: Tone) => (t === 'bad' ? 'text-error' : t === 'good' ? 'text-success' : 'text-secondary');
const changeText = (c: number) => `${c > 0 ? '↑' : c < 0 ? '↓' : ''}${Math.abs(c)}%`;

export function StatTile({ label, value, sub, change = null, tone = 'plain', accent, onClick, className = '' }: {
  label: string; value: string; sub?: ReactNode; change?: number | null; tone?: Tone; accent?: string; onClick: () => void; className?: string;
}) {
  return (
    <button type="button" onClick={onClick}
      className={`group relative flex min-w-0 flex-col justify-between rounded-card bg-paper p-4 text-left shadow-card transition-shadow hover:shadow-card-hover sm:p-5 ${className}`}>
      <span className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-medium text-secondary">
          {accent && <span aria-hidden className={`h-2 w-2 rounded-full ${accent}`} />}{label}
        </span>
        <ArrowUpRight size={15} className="shrink-0 text-secondary/50 transition-colors group-hover:text-primary" aria-hidden />
      </span>
      <span className="mt-3 block">
        <span className="block truncate text-2xl font-semibold tabular-nums tracking-tight text-ink" title={value}>{value}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-secondary">
          {change !== null && <span className={`font-semibold tabular-nums ${toneText(tone)}`}>{changeText(change)}</span>}
          {sub && <span className="min-w-0 truncate">{sub}</span>}
        </span>
      </span>
    </button>
  );
}

export function ReceivedTile({ heading, received, change, tone, owed, picker, onReceived, onOwed, className = '' }: {
  heading: string; received: number; change: number | null; tone: Tone; owed: number; picker: ReactNode;
  onReceived: () => void; onOwed: () => void; className?: string;
}) {
  const share = received + owed > 0 ? Math.round((received / (received + owed)) * 100) : 0;
  return (
    <section aria-labelledby="received-title" className={`flex min-w-0 flex-col rounded-card bg-paper p-4 shadow-card sm:p-5 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="received-title" className="!text-xs font-semibold uppercase tracking-wider !text-secondary">{heading}</h2>
      </div>
      <div className="mt-3">{picker}</div>
      <button type="button" onClick={onReceived} className="group mt-5 text-left">
        <span className="flex items-center gap-1 text-xs font-medium text-secondary">Money received <ArrowUpRight size={13} className="text-secondary/50 group-hover:text-primary" aria-hidden /></span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="text-4xl font-semibold tabular-nums tracking-tight text-ink">{inr(received)}</span>
          {change !== null && <span className={`text-sm font-semibold tabular-nums ${toneText(tone)}`}>{changeText(change)}</span>}
        </span>
      </button>
      <div className="mt-auto pt-5">
        <div className="flex h-2 overflow-hidden rounded-full bg-well" role="img" aria-label={`${share}% collected`}>
          <span className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs">
          <span className="text-secondary"><span className="font-semibold text-ink tabular-nums">{share}%</span> collected</span>
          <button type="button" onClick={onOwed} className="font-semibold tabular-nums text-error hover:underline">{inr(owed)} still owed</button>
        </div>
      </div>
    </section>
  );
}
