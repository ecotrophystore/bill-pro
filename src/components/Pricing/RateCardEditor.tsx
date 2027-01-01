// Admin: the rate card sales price from (prices, quantity slabs, extras,
// delivery, rush, limits) and the costs behind the margin check (admin only).
// Costs can be linked to Product Library items, so they follow the latest
// purchase bill price instead of a fixed number.
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, PackagePlus, Plus, Save, Trash2 } from 'lucide-react';
import {
  costPerPiece, latestPurchasePrice,
  type DeliveryZone, type ItemCost, type QuantitySlab, type RateCard, type RateExtra, type RateItem,
} from '../../utils/pricingEngine';
import type { CostsDoc } from '../../services/pricingService';

type ProductLite = { id: string; name: string; retail_price?: number; tax_percentage?: number; hsn_code?: string; unit?: string; size?: string; category?: string; costPrice?: number; priceHistory?: Array<{ date: unknown; price: number }> };
type Member = { uid: string; name: string };

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const cell = 'h-9 rounded-input bg-surface px-2.5 text-sm text-ink';
const num = (v: string) => (v === '' ? 0 : Number(v.replace(/[^0-9.]/g, '')) || 0);
const newId = () => Math.random().toString(36).slice(2, 10);

function Section({ title, hint, children, action }: { title: string; hint?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-card bg-paper p-4 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-secondary">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const smallBtn = 'inline-flex h-8 items-center gap-1.5 rounded-btn bg-surface px-3 text-xs font-semibold text-ink hover:bg-well';
const iconBtn = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-btn text-secondary hover:bg-surface hover:text-error';

export function RateCardEditor({ card, costs, products, team, onSave }: {
  card: RateCard;
  costs: CostsDoc;
  products: ProductLite[];
  team: Member[];
  onSave: (card: RateCard, costs: CostsDoc) => Promise<void>;
}) {
  const [c, setC] = useState<RateCard>(card);
  const [k, setK] = useState<CostsDoc>(costs);
  const [open, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickQuery, setPickQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const dirty = JSON.stringify(c) !== JSON.stringify(card) || JSON.stringify(k) !== JSON.stringify(costs);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const live = (id: string) => latestPurchasePrice(byId.get(id));

  const setItem = (id: string, patch: Partial<RateItem>) => setC({ ...c, items: c.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const setCost = (id: string, next: ItemCost) => setK({ ...k, items: { ...k.items, [id]: next } });
  const costOf = (id: string): ItemCost => k.items[id] ?? { parts: [], labourPerPiece: 0 };

  function addFromProducts(ids: string[]) {
    const have = new Set(c.items.map((i) => i.id));
    const add: RateItem[] = [];
    const nextCosts = { ...k.items };
    for (const id of ids) {
      const p = byId.get(id);
      if (!p || have.has(`p_${id}`)) continue;
      const item: RateItem = { id: `p_${id}`, name: p.name, basePrice: Number(p.retail_price) || 0, gst: Number(p.tax_percentage) || 18, active: true };
      if (p.category) item.category = p.category;
      if (p.size) item.size = p.size;
      if (p.hsn_code) item.hsn = p.hsn_code;
      if (p.unit) item.unit = p.unit;
      add.push(item);
      nextCosts[item.id] = { parts: [{ name: p.name, productId: p.id, qty: 1, unitCost: Number(p.costPrice) || 0 }], labourPerPiece: 0 };
    }
    setC({ ...c, items: [...c.items, ...add] });
    setK({ ...k, items: nextCosts });
    setPicking(false);
  }

  async function save() {
    setSaving(true); setSaved(null);
    try {
      // Clean before saving: slabs sorted, empty rows dropped.
      const clean: RateCard = {
        ...c,
        items: c.items.filter((i) => i.name.trim()),
        slabs: c.slabs.filter((s) => s.minQty > 1).sort((a, b) => a.minQty - b.minQty),
        extras: c.extras.filter((e) => e.name.trim()),
        delivery: c.delivery.filter((z) => z.name.trim()),
      };
      await onSave(clean, k);
      setC(clean);
      setSaved('Saved');
    } catch (e) {
      setSaved(e instanceof Error ? e.message : 'Could not save');
    } finally { setSaving(false); }
  }

  const pickList = products.filter((p) => !pickQuery || p.name.toLowerCase().includes(pickQuery.toLowerCase())).slice(0, 60);
  const limits = c.discountLimits.byUser ?? {};

  return (
    <div className="space-y-4 pb-20">
      <Section
        title="Trophy types and prices"
        hint="Selling price per piece before GST. Open a row to set its cost: link materials from the Product Library and the cost follows the latest purchase bill."
        action={<button type="button" className={smallBtn} onClick={() => setPicking((v) => !v)}><PackagePlus size={14} /> Add from Product Library</button>}
      >
        {picking && (
          <div className="mb-3 rounded-input bg-surface p-3">
            <input className={cell + ' w-full bg-paper'} placeholder="Search products" value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} />
            <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
              {pickList.map((p) => (
                <button key={p.id} type="button" onClick={() => addFromProducts([p.id])} disabled={c.items.some((i) => i.id === `p_${p.id}`)}
                  className="flex w-full items-center justify-between gap-3 rounded-input px-2 py-1.5 text-left text-sm text-ink hover:bg-paper disabled:opacity-40">
                  <span className="min-w-0 truncate">{p.name}{p.size ? ` · ${p.size}` : ''}</span>
                  <span className="shrink-0 tabular-nums text-secondary">{inr(Number(p.retail_price) || 0)}</span>
                </button>
              ))}
              {pickList.length === 0 && <p className="p-2 text-xs text-secondary">No products match.</p>}
            </div>
          </div>
        )}

        <div className="divide-y divide-black/[0.06]">
          {c.items.length === 0 && <p className="py-4 text-center text-sm text-secondary">No trophy types yet. Add from the Product Library or add one by hand.</p>}
          {c.items.map((i) => {
            const cost = costOf(i.id);
            const piece = costPerPiece(cost, live);
            const margin = piece && i.basePrice > 0 ? Math.round(((i.basePrice - piece) / i.basePrice) * 100) : undefined;
            const isOpen = open === i.id;
            return (
              <div key={i.id} className="py-2">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setOpen(isOpen ? null : i.id)} className="inline-flex h-9 w-7 shrink-0 items-center justify-center text-secondary hover:text-ink" aria-label={isOpen ? 'Close cost' : 'Open cost'}>
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                  <input className={cell + ' min-w-0 flex-[3]'} value={i.name} onChange={(e) => setItem(i.id, { name: e.target.value })} placeholder="Name on the quotation" />
                  <input className={cell + ' hidden min-w-0 flex-1 sm:block'} value={i.size ?? ''} onChange={(e) => setItem(i.id, { size: e.target.value })} placeholder="Size" />
                  <input className={cell + ' w-24 shrink-0 tabular-nums'} inputMode="decimal" value={i.basePrice || ''} onChange={(e) => setItem(i.id, { basePrice: num(e.target.value) })} placeholder="Price" aria-label="Price per piece" />
                  <span className={`hidden w-20 shrink-0 text-right text-xs tabular-nums md:block ${margin === undefined ? 'text-secondary' : margin < (i.minMarginPct ?? c.defaultMinMarginPct) ? 'text-error' : 'text-primary-dark'}`}>
                    {margin === undefined ? 'no cost' : `${margin}% margin`}
                  </span>
                  <button type="button" className={iconBtn} aria-label="Remove" onClick={() => setC({ ...c, items: c.items.filter((x) => x.id !== i.id) })}><Trash2 size={15} /></button>
                </div>

                {isOpen && (
                  <div className="ml-9 mt-2 space-y-3 rounded-input bg-surface p-3">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      <label className="text-[11px] font-semibold text-secondary">Category<input className={cell + ' w-full mt-0.5 bg-paper'} value={i.category ?? ''} onChange={(e) => setItem(i.id, { category: e.target.value })} /></label>
                      <label className="text-[11px] font-semibold text-secondary sm:hidden">Size<input className={cell + ' w-full mt-0.5 bg-paper'} value={i.size ?? ''} onChange={(e) => setItem(i.id, { size: e.target.value })} /></label>
                      <label className="text-[11px] font-semibold text-secondary">GST %<input className={cell + ' w-full mt-0.5 bg-paper tabular-nums'} value={i.gst} onChange={(e) => setItem(i.id, { gst: num(e.target.value) })} /></label>
                      <label className="text-[11px] font-semibold text-secondary">HSN<input className={cell + ' w-full mt-0.5 bg-paper'} value={i.hsn ?? ''} onChange={(e) => setItem(i.id, { hsn: e.target.value })} /></label>
                      <label className="text-[11px] font-semibold text-secondary">Min margin %<input className={cell + ' w-full mt-0.5 bg-paper tabular-nums'} value={i.minMarginPct ?? ''} placeholder={String(c.defaultMinMarginPct)} onChange={(e) => {
                        const next = { ...i }; if (e.target.value === '') delete next.minMarginPct; else next.minMarginPct = num(e.target.value);
                        setC({ ...c, items: c.items.map((x) => (x.id === i.id ? next : x)) });
                      }} /></label>
                      <label className="flex items-end gap-2 pb-2 text-xs font-semibold text-ink">
                        <input type="checkbox" checked={i.active !== false} onChange={(e) => setItem(i.id, { active: e.target.checked })} /> Sales can pick it
                      </label>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">Cost per piece (admin only)</p>
                      <div className="mt-1.5 space-y-1.5">
                        {cost.parts.map((part, idx) => {
                          const lp = part.productId ? live(part.productId) : undefined;
                          const setPart = (patch: Partial<typeof part>) => setCost(i.id, { ...cost, parts: cost.parts.map((x, j) => (j === idx ? { ...x, ...patch } : x)) });
                          return (
                            <div key={idx} className="flex flex-wrap items-center gap-2">
                              <input className={cell + ' min-w-[8rem] flex-[2] bg-paper'} value={part.name} onChange={(e) => setPart({ name: e.target.value })} placeholder="Material or job, e.g. acrylic 3mm" />
                              <select className={cell + ' min-w-[8rem] flex-[2] bg-paper'} value={part.productId ?? ''} onChange={(e) => {
                                const next = { ...part }; if (e.target.value) next.productId = e.target.value; else delete next.productId;
                                setCost(i.id, { ...cost, parts: cost.parts.map((x, j) => (j === idx ? next : x)) });
                              }}>
                                <option value="">Typed cost (not linked)</option>
                                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                              </select>
                              <input className={cell + ' w-16 bg-paper tabular-nums'} value={part.qty} onChange={(e) => setPart({ qty: num(e.target.value) })} aria-label="Quantity per piece" title="How much per piece" />
                              {lp !== undefined
                                ? <span className="w-28 text-xs tabular-nums text-primary-dark" title="Latest purchase bill price">{inr(lp)} (latest bill)</span>
                                : <input className={cell + ' w-24 bg-paper tabular-nums'} value={part.unitCost || ''} placeholder="₹ each" onChange={(e) => setPart({ unitCost: num(e.target.value) })} aria-label="Cost each" />}
                              <button type="button" className={iconBtn} aria-label="Remove part" onClick={() => setCost(i.id, { ...cost, parts: cost.parts.filter((_, j) => j !== idx) })}><Trash2 size={14} /></button>
                            </div>
                          );
                        })}
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" className={smallBtn + ' bg-paper'} onClick={() => setCost(i.id, { ...cost, parts: [...cost.parts, { name: '', qty: 1, unitCost: 0 }] })}><Plus size={13} /> Add material or job</button>
                          <label className="ml-auto flex items-center gap-2 text-xs text-secondary">Labour per piece
                            <input className={cell + ' w-20 bg-paper tabular-nums'} value={cost.labourPerPiece || ''} placeholder="₹" onChange={(e) => setCost(i.id, { ...cost, labourPerPiece: num(e.target.value) })} />
                          </label>
                        </div>
                        <p className="text-xs text-secondary tabular-nums">Cost per piece: <b className="text-ink">{piece ? inr(piece) : '—'}</b></p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button type="button" className={smallBtn + ' mt-2'} onClick={() => { const id = newId(); setC({ ...c, items: [...c.items, { id, name: '', basePrice: 0, gst: 18, active: true }] }); setOpen(id); }}><Plus size={13} /> Add by hand</button>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Quantity slabs" hint="From this many pieces, take this % off the price. The biggest slab reached applies.">
          <Rows<QuantitySlab>
            rows={c.slabs} onChange={(slabs) => setC({ ...c, slabs })} blank={{ minQty: 0, pctOff: 0 }}
            render={(s, set) => (<>
              <label className="flex flex-1 items-center gap-2 text-xs text-secondary">From<input className={cell + ' w-full tabular-nums'} value={s.minQty || ''} onChange={(e) => set({ minQty: num(e.target.value) })} placeholder="50" /> pcs</label>
              <label className="flex flex-1 items-center gap-2 text-xs text-secondary"><input className={cell + ' w-full tabular-nums'} value={s.pctOff || ''} onChange={(e) => set({ pctOff: num(e.target.value) })} placeholder="10" /> % off</label>
            </>)}
          />
        </Section>

        <Section title="Rush and limits">
          <div className="grid grid-cols-2 gap-3 text-xs text-secondary">
            <label>Normal making time (days)<input className={cell + ' w-full mt-1 tabular-nums'} value={c.rush.normalDays || ''} onChange={(e) => setC({ ...c, rush: { ...c.rush, normalDays: num(e.target.value) } })} /></label>
            <label>Rush charge % (sooner than that)<input className={cell + ' w-full mt-1 tabular-nums'} value={c.rush.rushPct || ''} onChange={(e) => setC({ ...c, rush: { ...c.rush, rushPct: num(e.target.value) } })} placeholder="0 = no rush charge" /></label>
            <label>Minimum margin % (default)<input className={cell + ' w-full mt-1 tabular-nums'} value={c.defaultMinMarginPct} onChange={(e) => setC({ ...c, defaultMinMarginPct: num(e.target.value) })} /></label>
            <label>Team discount limit %<input className={cell + ' w-full mt-1 tabular-nums'} value={c.discountLimits.defaultPct} onChange={(e) => setC({ ...c, discountLimits: { ...c.discountLimits, defaultPct: num(e.target.value) } })} /></label>
          </div>
          <p className="mt-4 text-xs font-semibold text-secondary">Own discount limit for a person</p>
          <div className="mt-1.5 space-y-1.5">
            {Object.entries(limits).map(([u, pct]) => (
              <div key={u} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{team.find((m) => m.uid === u)?.name ?? u}</span>
                <input className={cell + ' w-20 tabular-nums'} value={pct} onChange={(e) => setC({ ...c, discountLimits: { ...c.discountLimits, byUser: { ...limits, [u]: num(e.target.value) } } })} />
                <span className="text-xs text-secondary">%</span>
                <button type="button" className={iconBtn} aria-label="Remove" onClick={() => { const next = { ...limits }; delete next[u]; setC({ ...c, discountLimits: { ...c.discountLimits, byUser: next } }); }}><Trash2 size={14} /></button>
              </div>
            ))}
            <select className={cell + ' w-full'} value="" onChange={(e) => e.target.value && setC({ ...c, discountLimits: { ...c.discountLimits, byUser: { ...limits, [e.target.value]: c.discountLimits.defaultPct } } })}>
              <option value="">Add a person…</option>
              {team.filter((m) => !(m.uid in limits)).map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
            </select>
          </div>
        </Section>

        <Section title="Extras" hint="Added on top: per piece or once per order. Cost is admin only.">
          <Rows<RateExtra>
            rows={c.extras} onChange={(extras) => setC({ ...c, extras })} blank={{ id: '', name: '', price: 0, per: 'piece' }}
            onAdd={(row) => ({ ...row, id: newId() })}
            render={(ex, set) => (<>
              <input className={cell + ' min-w-[10rem] flex-[2]'} value={ex.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Name plate" />
              <input className={cell + ' w-20 tabular-nums'} value={ex.price || ''} onChange={(e) => set({ price: num(e.target.value) })} placeholder="₹" aria-label="Price" />
              <select className={cell + ' w-28'} value={ex.per} onChange={(e) => set({ per: e.target.value as RateExtra['per'] })}><option value="piece">per piece</option><option value="order">per order</option></select>
              <input className={cell + ' w-20 tabular-nums'} value={k.extras[ex.id] || ''} onChange={(e) => setK({ ...k, extras: { ...k.extras, [ex.id]: num(e.target.value) } })} placeholder="cost" aria-label="Cost (admin only)" title="Cost (admin only)" />
            </>)}
          />
        </Section>

        <Section title="Delivery" hint="Charged as a line on the quotation, passed on at cost.">
          <Rows<DeliveryZone>
            rows={c.delivery} onChange={(delivery) => setC({ ...c, delivery })} blank={{ id: '', name: '', charge: 0 }}
            onAdd={(row) => ({ ...row, id: newId() })}
            render={(z, set) => (<>
              <input className={cell + ' min-w-[10rem] flex-[2]'} value={z.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Within Coimbatore" />
              <input className={cell + ' w-24 tabular-nums'} value={z.charge || ''} onChange={(e) => set({ charge: num(e.target.value) })} placeholder="₹" aria-label="Charge" />
            </>)}
          />
        </Section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black/[0.06] bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-3">
          {saved && <span className={`text-xs ${saved === 'Saved' ? 'text-primary-dark' : 'text-error'}`}>{saved}</span>}
          {dirty && !saving && <span className="text-xs text-secondary">Unsaved changes</span>}
          <button type="button" disabled={!dirty || saving} onClick={save} className="inline-flex h-10 items-center gap-2 rounded-btn bg-primary px-5 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save rate card
          </button>
        </div>
      </div>
    </div>
  );
}

function Rows<T>({ rows, onChange, blank, render, onAdd }: {
  rows: T[];
  onChange: (rows: T[]) => void;
  blank: T;
  render: (row: T, set: (patch: Partial<T>) => void) => React.ReactNode;
  onAdd?: (row: T) => T;
}) {
  return (
    <div className="space-y-1.5">
      {rows.map((row, idx) => (
        <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          {render(row, (patch) => onChange(rows.map((r, j) => (j === idx ? { ...r, ...patch } : r))))}
          <button type="button" className={iconBtn} aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== idx))}><Trash2 size={14} /></button>
        </div>
      ))}
      <button type="button" className={smallBtn} onClick={() => onChange([...rows, onAdd ? onAdd(blank) : { ...blank }])}><Plus size={13} /> Add</button>
    </div>
  );
}
