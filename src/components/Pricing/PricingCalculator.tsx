// Sales pricing calculator: pick the trophy, quantity, extras and date; see
// the price with GST, the next quantity slab, and whether it needs approval.
// "Make quotation" only fills the quotation form; a person still saves and sends it.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock3, FileText, Lightbulb, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import {
  computeQuote, costPerPiece, latestPurchasePrice, quoteKey,
  type QuoteInput, type QuoteResult, type RateCard, type ResolvedCosts,
} from '../../utils/pricingEngine';
import type { CheckResponse, CostsDoc, PriceApproval } from '../../services/pricingService';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const input = 'h-10 w-full rounded-input bg-surface px-3 text-sm text-ink';
const REASON: Record<QuoteResult['reasons'][number], string> = {
  discount: 'Discount is above your limit',
  margin: 'Price is below the minimum margin',
  no_cost: 'This item has no cost set yet, so admin must check the price',
};

type Props = {
  card: RateCard;
  uid: string;
  isAdmin: boolean;
  /** Admin only: costs and product prices, so the margin shows right here. */
  costs?: CostsDoc;
  products?: Array<{ id: string; costPrice?: number; priceHistory?: Array<{ date: unknown; price: number }> }>;
  myApprovals: PriceApproval[];
  check: (input: QuoteInput, extra?: { requestApproval?: boolean; note?: string; customerName?: string }) => Promise<CheckResponse>;
  onMakeQuotation: (result: QuoteResult, customerName: string) => void;
};

function daysUntil(dateStr: string): number | undefined {
  if (!dateStr) return undefined;
  const d = new Date(`${dateStr}T00:00:00`);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400e3);
}

export function PricingCalculator({ card, uid, isAdmin, costs, products, myApprovals, check, onMakeQuotation }: Props) {
  const items = useMemo(() => card.items.filter((i) => i.active !== false && i.basePrice > 0), [card.items]);
  const [pickedId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [zone, setZone] = useState('');
  const [date, setDate] = useState('');
  const [discount, setDiscount] = useState('');
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const [server, setServer] = useState<{ key: string; res?: CheckResponse; error?: string; loading: boolean } | null>(null);
  const [asking, setAsking] = useState(false);

  const itemId = items.some((i) => i.id === pickedId) ? pickedId : items[0]?.id ?? '';

  const quoteInput = useMemo<QuoteInput>(() => {
    const q: QuoteInput = { itemId, quantity: Number(qty) || 0, extraIds, discountPct: Number(discount) || 0 };
    if (zone) q.deliveryZoneId = zone;
    const d = daysUntil(date);
    if (d !== undefined) q.daysToDelivery = d;
    return q;
  }, [itemId, qty, extraIds, discount, zone, date]);
  const key = quoteKey(quoteInput);

  // Admin sees the real margin right away from their own costs.
  const resolved = useMemo<ResolvedCosts | undefined>(() => {
    if (!isAdmin || !costs) return undefined;
    const byId = new Map((products ?? []).map((p) => [p.id, p]));
    const piece = costPerPiece(costs.items[itemId], (id) => latestPurchasePrice(byId.get(id)));
    return { itemCostPerPiece: piece === undefined ? {} : { [itemId]: piece }, extraCost: costs.extras };
  }, [isAdmin, costs, products, itemId]);

  const local = useMemo(() => computeQuote(card, quoteInput, { uid, isAdmin, ...(resolved ? { costs: resolved } : {}) }), [card, quoteInput, uid, isAdmin, resolved]);

  // Sales: ask the server whether the margin is fine (debounced).
  const seq = useRef(0);
  useEffect(() => {
    if (isAdmin || !local.ok) return;
    const n = ++seq.current;
    const t = setTimeout(() => {
      check(quoteInput)
        .then((res) => { if (n === seq.current) setServer({ key, res, loading: false }); })
        .catch((e: unknown) => { if (n === seq.current) setServer({ key, loading: false, error: e instanceof Error ? e.message : 'Could not check the price' }); });
    }, 700);
    return () => clearTimeout(t);
  }, [key, isAdmin, local.ok, check, quoteInput]);

  const shown: QuoteResult = !isAdmin && server?.key === key && server.res ? server.res.result : local;
  const approval = myApprovals.find((a) => a.key === key) ?? (server?.key === key && server.res?.approval ? { status: server.res.approval.status } as Pick<PriceApproval, 'status'> : undefined);
  const checking = !isAdmin && local.ok && (!server || server.key !== key || server.loading);
  const needs = shown.needsApproval;
  const canQuote = shown.ok && !checking && !server?.error && (!needs || approval?.status === 'approved');

  async function askApproval() {
    setAsking(true);
    try {
      const res = await check(quoteInput, { requestApproval: true, note, customerName: customer });
      setServer({ key, res, loading: false });
    } catch (e) {
      setServer({ key, loading: false, error: e instanceof Error ? e.message : 'Could not send the request' });
    } finally { setAsking(false); }
  }

  if (items.length === 0) {
    return (
      <div className="rounded-card bg-paper p-6 text-center shadow-card">
        <p className="text-sm font-semibold text-ink">The rate card is empty</p>
        <p className="mt-1 text-sm text-secondary">{isAdmin ? 'Add trophy types and prices in the Rate card tab first.' : 'Ask admin to fill in the rate card.'}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      {/* Inputs */}
      <div className="space-y-4 rounded-card bg-paper p-4 shadow-card sm:p-5">
        <label className="block">
          <span className="text-xs font-semibold text-secondary">Trophy type</span>
          <select className={`${input} mt-1`} value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.map((i) => <option key={i.id} value={i.id}>{i.name}{i.size ? ` · ${i.size}` : ''} — {inr(i.basePrice)}</option>)}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-semibold text-secondary">Quantity</span>
            <input className={`${input} mt-1 tabular-nums`} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, ''))} placeholder="e.g. 50" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-secondary">Delivery date</span>
            <input type="date" className={`${input} mt-1`} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        {card.extras.length > 0 && (
          <fieldset>
            <legend className="text-xs font-semibold text-secondary">Extras</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {card.extras.map((ex) => {
                const on = extraIds.includes(ex.id);
                return (
                  <button key={ex.id} type="button" aria-pressed={on}
                    onClick={() => setExtraIds(on ? extraIds.filter((x) => x !== ex.id) : [...extraIds, ex.id])}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${on ? 'bg-ink text-white' : 'bg-surface text-secondary hover:text-ink'}`}>
                    {ex.name} · {inr(ex.price)}{ex.per === 'piece' ? '/pc' : ''}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="grid grid-cols-2 gap-3">
          {card.delivery.length > 0 && (
            <label className="block">
              <span className="text-xs font-semibold text-secondary">Delivery</span>
              <select className={`${input} mt-1`} value={zone} onChange={(e) => setZone(e.target.value)}>
                <option value="">Customer collects / not decided</option>
                {card.delivery.map((z) => <option key={z.id} value={z.id}>{z.name} — {inr(z.charge)}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="text-xs font-semibold text-secondary">Discount %{!isAdmin && <span className="font-normal"> (your limit {local.discountLimitPct}%)</span>}</span>
            <input className={`${input} mt-1 tabular-nums`} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-semibold text-secondary">Customer (optional)</span>
          <input className={`${input} mt-1`} value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Name or company, to fill the quotation" />
        </label>
      </div>

      {/* Result */}
      <div className="space-y-3">
        <div className="rounded-card bg-paper p-4 shadow-card sm:p-5">
          {!shown.ok ? (
            <p className="text-sm text-secondary">{shown.error}</p>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">Total with GST</p>
              <p className="mt-0.5 text-3xl font-bold tracking-tight text-ink tabular-nums">{inr(shown.total)}</p>
              <p className="mt-1 text-sm text-secondary tabular-nums">
                {inr(shown.perPiece)} per piece{shown.slabPct > 0 && <> · {shown.slabPct}% quantity price</>}
              </p>

              {shown.nextSlab && (
                <p className="mt-3 flex gap-2 rounded-input bg-primary/5 p-2.5 text-xs text-primary-dark">
                  <Lightbulb size={15} className="mt-px shrink-0" />
                  <span>Order <b className="tabular-nums">{shown.nextSlab.quantity}</b> instead of {quoteInput.quantity} to get <b className="tabular-nums">{inr(shown.nextSlab.savePerPiece)}</b> off each.</span>
                </p>
              )}

              <dl className="mt-3 divide-y divide-black/[0.06] text-sm">
                {shown.lines.map((l) => (
                  <div key={l.key} className="flex items-baseline justify-between gap-3 py-1.5">
                    <dt className="min-w-0 text-ink [overflow-wrap:anywhere]">{l.description}<span className="text-secondary"> · {l.quantity} × {inr(l.rate)}</span></dt>
                    <dd className="shrink-0 tabular-nums text-ink">{inr(l.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between py-1.5 text-secondary"><dt>GST</dt><dd className="tabular-nums">{inr(shown.gstTotal)}</dd></div>
              </dl>

              {isAdmin && shown.marginPct !== undefined && (
                <p className="mt-2 text-xs text-secondary tabular-nums">Admin only: cost {inr(shown.cost ?? 0)} · margin <b className={shown.marginPct < (shown.minMarginPct ?? 0) ? 'text-error' : 'text-primary-dark'}>{shown.marginPct}%</b> (minimum {shown.minMarginPct}%)</p>
              )}
              {isAdmin && shown.marginPct === undefined && (
                <p className="mt-2 text-xs text-secondary">Admin only: no cost set for this item, so no margin yet.</p>
              )}
            </>
          )}
        </div>

        {shown.ok && (
          <div className="rounded-card bg-paper p-4 shadow-card">
            {checking ? (
              <p className="flex items-center gap-2 text-sm text-secondary"><Loader2 size={16} className="animate-spin" /> Checking the price…</p>
            ) : server?.error ? (
              <p className="flex items-start gap-2 text-sm text-error"><XCircle size={16} className="mt-0.5 shrink-0" /> {server.error}</p>
            ) : !needs ? (
              <p className="flex items-center gap-2 text-sm font-semibold text-primary-dark"><CheckCircle2 size={16} /> Price OK</p>
            ) : (
              <div className="space-y-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-[#8A5300]"><ShieldAlert size={16} /> Needs approval</p>
                <ul className="list-disc space-y-0.5 pl-6 text-xs text-secondary">{shown.reasons.map((r) => <li key={r}>{REASON[r]}</li>)}</ul>
                {approval?.status === 'approved' ? (
                  <p className="flex items-center gap-2 text-sm font-semibold text-primary-dark"><CheckCircle2 size={16} /> Approved by admin</p>
                ) : approval?.status === 'pending' ? (
                  <p className="flex items-center gap-2 text-sm text-secondary"><Clock3 size={16} /> Waiting for admin. You'll get a notification.</p>
                ) : (
                  <>
                    {approval?.status === 'rejected' && <p className="text-xs text-error">Admin did not approve the last request. Change the price or ask again.</p>}
                    <textarea className="w-full rounded-input bg-surface p-2.5 text-sm text-ink" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this price? (e.g. repeat customer, 300 pieces next month)" />
                    <button type="button" onClick={askApproval} disabled={asking} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3 text-xs font-semibold text-ink hover:bg-well disabled:opacity-50">
                      {asking ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />} Ask admin to approve
                    </button>
                  </>
                )}
              </div>
            )}

            <button type="button" disabled={!canQuote} onClick={() => onMakeQuotation(shown, customer)}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-white transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40">
              <FileText size={16} /> Make quotation
            </button>
            <p className="mt-1.5 text-center text-[11px] text-secondary">Fills the quotation form. You still check, save and send it.</p>
          </div>
        )}
      </div>
    </div>
  );
}
