// Materials & cost for one job. Production fills what the job needs; prices
// follow the latest purchase bill of each linked material. Admin and accounts
// see cost and margin; everyone else sees the materials only.
import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Layers, Lightbulb, Loader2, Package, Trash2 } from 'lucide-react';
import { Card } from '../CRM/LeadWorkTabs';
import {
  bomTotals, calcItem, calcSheet, emptyBom, marginPct, newItemLine, newSheetLine,
  type Bom, type BomLine, type ItemLine, type PriceLookup, type SheetLine,
} from '../../utils/bom';
import type { BomDoc } from '../../services/bomService';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v.replace(/[^0-9.]/g, '')) || 0));
const field = 'h-9 w-full rounded-input bg-surface px-2.5 text-sm text-ink disabled:bg-transparent disabled:px-0';
const small = 'h-9 w-16 sm:w-[4.5rem] rounded-input bg-surface px-2 text-right text-sm tabular-nums text-ink disabled:bg-transparent';

export type ProductOption = { id: string; name: string; unit?: string; price?: number };

function Label({ children }: { children: React.ReactNode }) {
  return <span className="mb-1 block text-[11px] font-semibold text-secondary">{children}</span>;
}

export function BomCard({
  saved, defaultTrophies, orderValue, products, canEdit, showCosts, onSave,
}: {
  saved: BomDoc | null | undefined;
  defaultTrophies: number;
  orderValue: number;
  products: ProductOption[];
  canEdit: boolean;
  showCosts: boolean;
  onSave: (bom: Bom, asEstimate: boolean) => Promise<void>;
}) {
  const start = useMemo<Bom>(() => (saved ? { ...emptyBom(), ...saved } : emptyBom(defaultTrophies)), [saved, defaultTrophies]);
  const [draft, setDraft] = useState<Bom | null>(null);
  const bom = draft ?? start;
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState<'save' | 'estimate' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const priceById = useMemo(() => new Map(products.map((p) => [p.id, p.price])), [products]);
  const price: PriceLookup = (id) => priceById.get(id);
  const totals = bomTotals(bom, price);
  const margin = marginPct(orderValue, totals.total);
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(start);

  const set = (patch: Partial<Bom>) => setDraft({ ...bom, ...patch });
  const setLine = (id: string, patch: Partial<SheetLine> | Partial<ItemLine>) =>
    set({ lines: bom.lines.map((l) => (l.id === id ? ({ ...l, ...patch } as BomLine) : l)) });
  const removeLine = (id: string) => set({ lines: bom.lines.filter((l) => l.id !== id) });

  async function save(asEstimate: boolean) {
    setBusy(asEstimate ? 'estimate' : 'save'); setError(null);
    try { await onSave(bom, asEstimate); setDraft(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(null); }
  }

  if (saved === undefined) {
    return <Card title="Materials & cost"><p className="flex items-center gap-2 text-sm text-secondary"><Loader2 size={15} className="animate-spin" /> Loading…</p></Card>;
  }

  const estimate = saved?.estimate;
  const actual = totals.actual;
  const diffPct = estimate && actual ? Math.round(((actual.total - estimate.total) / (estimate.total || 1)) * 100) : null;

  return (
    <Card
      title="Materials & cost"
      subtitle={showCosts ? 'What this job needs. Prices follow the latest purchase bill of each material.' : 'What this job needs: materials, sheets and cutting sizes.'}
      action={canEdit && bom.lines.length > 0 ? (
        <button type="button" onClick={() => setRecording((r) => !r)} aria-pressed={recording}
          className={`inline-flex h-9 items-center gap-1.5 rounded-btn px-3 text-xs font-semibold ${recording ? 'bg-ink text-white' : 'bg-surface text-ink'}`}>
          <ClipboardCheck size={14} /> {recording ? 'Recording what was used' : 'Record what was used'}
        </button>
      ) : undefined}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <label><Label>Trophies in this order</Label><input aria-label="Trophies in this order" className={small} disabled={!canEdit} inputMode="numeric" value={bom.trophies || ''} onChange={(e) => set({ trophies: num(e.target.value) })} /></label>
          <label><Label>Assembly min / trophy</Label><input aria-label="Assembly minutes per trophy" className={small} disabled={!canEdit} inputMode="decimal" value={bom.assemblyMinutes || ''} onChange={(e) => set({ assemblyMinutes: num(e.target.value) })} /></label>
          {showCosts && <label><Label>Labour ₹ / hour</Label><input aria-label="Labour rupees per hour" className={small} disabled={!canEdit} inputMode="decimal" value={bom.labourPerHour || ''} onChange={(e) => set({ labourPerHour: num(e.target.value) })} /></label>}
          {recording && <label><Label>Assembly minutes used (total)</Label><input aria-label="Assembly minutes used in total" className={`${small} w-24`} inputMode="numeric" value={bom.actualAssemblyMinutes ?? ''} onChange={(e) => set({ actualAssemblyMinutes: e.target.value === '' ? null : num(e.target.value) })} /></label>}
        </div>

        {bom.lines.length === 0 && (
          <p className="rounded-input bg-surface px-3 py-3 text-sm text-secondary">
            No materials yet. Add each sheet (acrylic, wood) with its cut size, and other items like the outside vinyl print, glue or the box.
          </p>
        )}

        <ul className="space-y-3">
          {bom.lines.map((l) => (
            <li key={l.id} className="rounded-input bg-white/60 p-3 ring-1 ring-black/[0.05]">
              {l.kind === 'sheet'
                ? <SheetRow line={l} trophies={bom.trophies} price={price} products={products} canEdit={canEdit} showCosts={showCosts} recording={recording} onChange={(p) => setLine(l.id, p)} onRemove={() => removeLine(l.id)} />
                : <ItemRow line={l} trophies={bom.trophies} price={price} products={products} canEdit={canEdit} showCosts={showCosts} recording={recording} onChange={(p) => setLine(l.id, p)} onRemove={() => removeLine(l.id)} />}
            </li>
          ))}
        </ul>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => set({ lines: [...bom.lines, newSheetLine()] })} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3 text-sm font-semibold text-ink"><Layers size={14} /> Add sheet (acrylic, wood)</button>
            <button type="button" onClick={() => set({ lines: [...bom.lines, newItemLine()] })} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3 text-sm font-semibold text-ink"><Package size={14} /> Add other item</button>
          </div>
        )}

        {showCosts && bom.lines.length > 0 && (
          <div className="grid gap-3 rounded-input bg-surface p-4 sm:grid-cols-[1fr_auto]">
            <div className="space-y-0.5 text-sm tabular-nums text-secondary">
              <p>Materials {inr(totals.materials)} · Labour {inr(totals.labour)}</p>
              {totals.problems > 0 && <p className="text-error">{totals.problems} line{totals.problems > 1 ? 's' : ''} without a price or size: the total is short</p>}
              {orderValue > 0 ? (
                <p>Order value {inr(orderValue)} · <span className={margin !== null && margin < 30 ? 'font-semibold text-error' : 'font-semibold text-ink'}>margin {margin}%</span></p>
              ) : <p>Add the order value on the lead to see the margin.</p>}
              {estimate && <p>Estimate saved: {inr(estimate.total)} for {estimate.trophies} by {estimate.by_name}</p>}
              {actual && (
                <p className="text-ink">
                  Used so far {inr(actual.total)}{!actual.complete && ' (not all lines filled)'}
                  {diffPct !== null && actual.complete && <span className={diffPct > 0 ? 'text-error' : 'text-primary-dark'}> · {diffPct > 0 ? '+' : ''}{diffPct}% vs estimate</span>}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">Cost of this job</p>
              <p className="text-2xl font-bold tabular-nums text-ink">{inr(totals.total)}</p>
              <p className="text-xs tabular-nums text-secondary">{inr(totals.perTrophy)} per trophy</p>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-error">{error}</p>}
        {canEdit && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {saved?.updated_by_name && !dirty && <span className="mr-auto text-xs text-secondary">Saved by {saved.updated_by_name}</span>}
            {dirty && <button type="button" onClick={() => setDraft(null)} className="h-9 px-3 text-sm font-semibold text-secondary hover:text-ink">Discard</button>}
            {showCosts && bom.lines.length > 0 && (
              <button type="button" disabled={!!busy} onClick={() => save(true)} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3 text-sm font-semibold text-ink disabled:opacity-40" title="Keep today's cost to compare with what the job really used">
                {busy === 'estimate' && <Loader2 size={14} className="animate-spin" />} Save as estimate
              </button>
            )}
            <button type="button" disabled={!dirty || !!busy} onClick={() => save(false)} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-4 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40">
              {busy === 'save' && <Loader2 size={14} className="animate-spin" />} Save
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}

type RowProps<L> = {
  line: L; trophies: number; price: PriceLookup; products: ProductOption[];
  canEdit: boolean; showCosts: boolean; recording: boolean;
  onChange: (p: Partial<L>) => void; onRemove: () => void;
};

function MaterialPicker({ value, products, disabled, onChange, label, showCosts }: { value: string | null; products: ProductOption[]; disabled: boolean; onChange: (id: string | null, name?: string) => void; label: string; showCosts: boolean }) {
  return (
    <select aria-label={label} className={field} disabled={disabled} value={value ?? ''}
      onChange={(e) => { const p = products.find((x) => x.id === e.target.value); onChange(p ? p.id : null, p?.name); }}>
      <option value="">{showCosts ? 'Not linked (type a price)' : 'Not linked'}</option>
      {products.map((p) => <option key={p.id} value={p.id}>{p.name}{showCosts ? (p.price ? ` · bill ₹${p.price.toLocaleString('en-IN')}` : ' · no bill yet') : ''}</option>)}
    </select>
  );
}

function SheetRow({ line: l, trophies, price, products, canEdit, showCosts, recording, onChange, onRemove }: RowProps<SheetLine>) {
  const c = calcSheet(l, trophies, price);
  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-2">
        <Layers size={15} className="mt-2.5 shrink-0 text-secondary" aria-hidden />
        <input aria-label="Sheet name" className={`${field} font-semibold`} disabled={!canEdit} value={l.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. Acrylic 5 mm clear" />
        {canEdit && <button type="button" onClick={onRemove} className="rounded-btn p-2 text-secondary hover:text-error" aria-label={`Remove ${l.name || 'sheet'}`}><Trash2 size={15} /></button>}
      </div>
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="w-full min-w-0 sm:w-auto sm:flex-1"><Label>Material (Product Library)</Label>
          <MaterialPicker label="Sheet material" showCosts={showCosts} value={l.productId} products={products} disabled={!canEdit} onChange={(id, name) => onChange({ productId: id, ...(name && !l.name ? { name } : {}) })} />
        </label>
        <label><Label>Cut size (in)</Label>
          <span className="flex items-center gap-1"><input aria-label="Piece width in inches" className={small} disabled={!canEdit} inputMode="decimal" value={l.pieceW || ''} onChange={(e) => onChange({ pieceW: num(e.target.value) })} placeholder="W" /><span className="text-secondary">×</span><input aria-label="Piece height in inches" className={small} disabled={!canEdit} inputMode="decimal" value={l.pieceH || ''} onChange={(e) => onChange({ pieceH: num(e.target.value) })} placeholder="H" /></span>
        </label>
        <label><Label>Per trophy</Label><input aria-label="Pieces per trophy" className={small} disabled={!canEdit} inputMode="decimal" value={l.perTrophy || ''} onChange={(e) => onChange({ perTrophy: num(e.target.value) })} /></label>
        <label><Label>Scrap %</Label><input aria-label="Scrap percent" className={small} disabled={!canEdit} inputMode="decimal" value={l.scrapPct} onChange={(e) => onChange({ scrapPct: num(e.target.value) })} /></label>
      </div>
      <div className="flex flex-wrap items-end gap-2.5">
        <label><Label>Sheet size (in)</Label>
          <span className="flex items-center gap-1"><input aria-label="Sheet width in inches" className={small} disabled={!canEdit} inputMode="decimal" value={l.sheetW || ''} onChange={(e) => onChange({ sheetW: num(e.target.value) })} /><span className="text-secondary">×</span><input aria-label="Sheet height in inches" className={small} disabled={!canEdit} inputMode="decimal" value={l.sheetH || ''} onChange={(e) => onChange({ sheetH: num(e.target.value) })} /></span>
        </label>
        {showCosts && (
          <>
            <label><Label>Bill price is per</Label>
              <select aria-label="Price is per" className={`${field} w-28`} disabled={!canEdit} value={l.priceBasis} onChange={(e) => onChange({ priceBasis: e.target.value as SheetLine['priceBasis'] })}><option value="sheet">Sheet</option><option value="sqft">Sq ft</option></select>
            </label>
            {!c.live && <label><Label>Typed price ₹</Label><input aria-label="Typed price" className={`${small} w-24`} disabled={!canEdit} inputMode="decimal" value={l.typedPrice || ''} onChange={(e) => onChange({ typedPrice: num(e.target.value) })} /></label>}
          </>
        )}
        {recording && <label><Label>Sheets used</Label><input aria-label={`Sheets used for ${l.name}`} className={small} inputMode="decimal" value={l.actualSheets ?? ''} onChange={(e) => onChange({ actualSheets: e.target.value === '' ? null : num(e.target.value) })} /></label>}
      </div>
      <p className="text-sm tabular-nums text-ink">
        {c.problem ? <span className="text-error">{c.problem}</span> : (
          <>
            <b>{c.pieces}</b> pieces · <b>{c.perSheet}</b> per sheet · <b>{c.sheetsNeeded}</b> sheet{c.sheetsNeeded === 1 ? '' : 's'} · {c.yieldPct}% of the sheet used
            {showCosts && <span className="text-secondary"> · {c.areaSqft} sq ft × ₹{c.pricePerSqft} = <b className="text-ink">{inr(c.cost)}</b>{c.live ? ' (latest bill)' : ' (typed)'}</span>}
          </>
        )}
      </p>
      {c.tip && (
        <p className="flex items-start gap-1.5 rounded-input bg-[#FFF6E5] px-2.5 py-2 text-xs text-ink">
          <Lightbulb size={13} className="mt-0.5 shrink-0 text-[#B7791F]" aria-hidden />
          <span>Make it <b>{c.tip.w} × {c.tip.h} in</b> instead of {l.pieceW} × {l.pieceH}: {c.tip.perSheet} per sheet instead of {c.tip.was}, so {c.tip.sheetsNeeded} sheet{c.tip.sheetsNeeded === 1 ? '' : 's'} instead of {c.sheetsNeeded}. Check with the customer first.</span>
        </p>
      )}
    </div>
  );
}

function ItemRow({ line: l, trophies, price, products, canEdit, showCosts, recording, onChange, onRemove }: RowProps<ItemLine>) {
  const c = calcItem(l, trophies, price);
  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-2">
        <Package size={15} className="mt-2.5 shrink-0 text-secondary" aria-hidden />
        <input aria-label="Item name" className={`${field} font-semibold`} disabled={!canEdit} value={l.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. Vinyl print (outside shop), glue, gift box" />
        {canEdit && <button type="button" onClick={onRemove} className="rounded-btn p-2 text-secondary hover:text-error" aria-label={`Remove ${l.name || 'item'}`}><Trash2 size={15} /></button>}
      </div>
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="w-full min-w-0 sm:w-auto sm:flex-1"><Label>Material (Product Library)</Label>
          <MaterialPicker label="Item material" showCosts={showCosts} value={l.productId} products={products} disabled={!canEdit} onChange={(id, name) => onChange({ productId: id, ...(name && !l.name ? { name } : {}) })} />
        </label>
        <label><Label>Per trophy</Label><input aria-label="Quantity per trophy" className={small} disabled={!canEdit} inputMode="decimal" value={l.perTrophy || ''} onChange={(e) => onChange({ perTrophy: num(e.target.value) })} /></label>
        <label><Label>Unit</Label><input aria-label="Unit" className={`${field} w-16`} disabled={!canEdit} value={l.unit} onChange={(e) => onChange({ unit: e.target.value })} /></label>
        {showCosts && !c.live && <label><Label>Price ₹ / {l.unit || 'unit'}</Label><input aria-label="Typed price per unit" className={`${small} w-24`} disabled={!canEdit} inputMode="decimal" value={l.typedPrice || ''} onChange={(e) => onChange({ typedPrice: num(e.target.value) })} /></label>}
        {recording && <label><Label>Used ({l.unit || 'units'})</Label><input aria-label={`Quantity used for ${l.name}`} className={small} inputMode="decimal" value={l.actualQty ?? ''} onChange={(e) => onChange({ actualQty: e.target.value === '' ? null : num(e.target.value) })} /></label>}
      </div>
      <p className="text-sm tabular-nums text-ink">
        <b>{c.qty}</b> {l.unit || 'units'} for the order
        {showCosts && (c.problem ? <span className="text-error"> · {c.problem}</span> : <span className="text-secondary"> · ₹{c.unitPrice} each = <b className="text-ink">{inr(c.cost)}</b>{c.live ? ' (latest bill)' : ' (typed)'}</span>)}
      </p>
    </div>
  );
}
