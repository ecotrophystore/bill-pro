// Admin: price approval requests from sales. Shows the real margin (admin
// only) worked out from today's costs, and approve / not approve with a note.
import React, { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { computeQuote, costPerPiece, latestPurchasePrice, type RateCard } from '../../utils/pricingEngine';
import type { CostsDoc, PriceApproval } from '../../services/pricingService';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const REASON = { discount: 'discount above limit', margin: 'low margin', no_cost: 'no cost set' } as const;

export function PriceApprovals({ list, card, costs, products, onDecide }: {
  list: PriceApproval[];
  card: RateCard;
  costs: CostsDoc;
  products: Array<{ id: string; costPrice?: number; priceHistory?: Array<{ date: unknown; price: number }> }>;
  onDecide: (a: PriceApproval, approve: boolean, note: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const pending = list.filter((a) => a.status === 'pending');
  const done = list.filter((a) => a.status !== 'pending').slice(0, 15);

  function margin(a: PriceApproval) {
    const piece = costPerPiece(costs.items[a.input.itemId], (id) => latestPurchasePrice(byId.get(id)));
    const q = computeQuote(card, a.input, { isAdmin: true, costs: { itemCostPerPiece: piece === undefined ? {} : { [a.input.itemId]: piece }, extraCost: costs.extras } });
    return q.ok ? q : undefined;
  }

  async function decide(a: PriceApproval, approve: boolean) {
    setBusy(a.id);
    try { await onDecide(a, approve, notes[a.id] ?? ''); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-card bg-paper shadow-card">
        <h2 className="px-4 pt-4 text-sm font-bold text-ink">Waiting for you <span className="font-normal text-secondary">({pending.length})</span></h2>
        {pending.length === 0 && <p className="p-6 text-center text-sm text-secondary">Nothing to approve.</p>}
        <ul className="divide-y divide-black/[0.06]">
          {pending.map((a) => {
            const q = margin(a);
            return (
              <li key={a.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 text-sm font-semibold text-ink [overflow-wrap:anywhere]">{a.quantity} × {a.item_name}</p>
                  <p className="shrink-0 text-lg font-bold tabular-nums text-ink">{inr(a.total)}</p>
                </div>
                <p className="text-xs text-secondary">
                  {a.requested_by_name}{a.customer_name ? ` for ${a.customer_name}` : ''} · {inr(a.per_piece)}/pc
                  {a.discount_pct ? ` · ${a.discount_pct}% discount` : ''} · {a.reasons.map((r) => REASON[r]).join(', ')}
                </p>
                {q && (
                  <p className="text-xs tabular-nums text-secondary">
                    Today's cost {q.cost !== undefined ? inr(q.cost) : '—'} · margin{' '}
                    <b className={q.marginPct !== undefined && q.marginPct < (q.minMarginPct ?? 0) ? 'text-error' : 'text-primary-dark'}>{q.marginPct !== undefined ? `${q.marginPct}%` : 'unknown'}</b>
                    {q.minMarginPct !== undefined && ` (minimum ${q.minMarginPct}%)`}
                  </p>
                )}
                {a.note && <p className="rounded-input bg-surface p-2 text-sm text-ink">“{a.note}”</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <input className="h-9 min-w-[10rem] flex-1 rounded-input bg-surface px-2.5 text-sm text-ink" placeholder="Note to them (optional)" value={notes[a.id] ?? ''} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                  <button type="button" disabled={busy === a.id} onClick={() => decide(a, false)} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3 text-xs font-semibold text-error hover:bg-well disabled:opacity-50"><X size={14} /> Not approved</button>
                  <button type="button" disabled={busy === a.id} onClick={() => decide(a, true)} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-3 text-xs font-semibold text-white active:scale-[0.97] disabled:opacity-50"><Check size={14} /> Approve</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {done.length > 0 && (
        <section className="overflow-hidden rounded-card bg-paper shadow-card">
          <h2 className="px-4 pt-4 text-sm font-bold text-ink">Decided</h2>
          <ul className="divide-y divide-black/[0.06]">
            {done.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 truncate text-ink">{a.quantity} × {a.item_name} <span className="text-secondary">· {a.requested_by_name}</span></span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${a.status === 'approved' ? 'bg-primary/10 text-primary-dark' : 'bg-error/10 text-error'}`}>{a.status === 'approved' ? 'Approved' : 'Not approved'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
