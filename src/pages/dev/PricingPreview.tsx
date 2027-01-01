// Dev-only preview of the pricing screens with sample data (no login, no
// Firestore). Sample prices are made up for testing, not our real rate card.
import React, { useCallback, useState } from 'react';
import { PricingCalculator } from '../../components/Pricing/PricingCalculator';
import { RateCardEditor } from '../../components/Pricing/RateCardEditor';
import { PriceApprovals } from '../../components/Pricing/PriceApprovals';
import { computeQuote, costPerPiece, quoteKey, type QuoteInput, type QuoteResult, type RateCard } from '../../utils/pricingEngine';
import type { CheckResponse, CostsDoc, PriceApproval } from '../../services/pricingService';
import { quotationPrefill } from '../../utils/pricingQuotation';

const CARD: RateCard = {
  items: [
    { id: 'acr8', name: 'TEST Acrylic trophy on wood base', size: '8 inch', basePrice: 450, gst: 18, hsn: '3926', unit: 'Pcs', category: 'Acrylic' },
    { id: 'acr10', name: 'TEST Acrylic trophy on wood base', size: '10 inch', basePrice: 620, gst: 18, hsn: '3926', unit: 'Pcs', category: 'Acrylic' },
    { id: 'wood', name: 'TEST Wooden memento with engraved plate and a very long name to check wrapping on phones', size: '6 × 8 inch', basePrice: 380, gst: 18, hsn: '4420', unit: 'Pcs', category: 'Wood' },
  ],
  slabs: [{ minQty: 25, pctOff: 5 }, { minQty: 50, pctOff: 10 }, { minQty: 100, pctOff: 15 }],
  extras: [
    { id: 'name', name: 'Name plate', price: 30, per: 'piece' },
    { id: 'box', name: 'Gift box', price: 45, per: 'piece' },
    { id: 'design', name: 'Custom design', price: 1500, per: 'order' },
  ],
  delivery: [{ id: 'local', name: 'Within city', charge: 250 }, { id: 'tn', name: 'Tamil Nadu (courier)', charge: 600 }],
  rush: { normalDays: 7, rushPct: 20 },
  defaultMinMarginPct: 30,
  discountLimits: { defaultPct: 5, byUser: {} },
};
const COSTS: CostsDoc = {
  items: {
    acr8: { parts: [{ name: 'Acrylic 3mm', qty: 1, unitCost: 120 }, { name: 'Wood base', qty: 1, unitCost: 60 }, { name: 'Vinyl print (outside)', qty: 1, unitCost: 35 }], labourPerPiece: 40 },
    acr10: { parts: [{ name: 'Acrylic 3mm', qty: 1, unitCost: 180 }, { name: 'Wood base', qty: 1, unitCost: 80 }], labourPerPiece: 50 },
  },
  extras: { name: 10, box: 25, design: 400 },
};
const PRODUCTS = [{ id: 'p1', name: 'TEST Acrylic sheet 3mm (per trophy)', retail_price: 0, costPrice: 120, priceHistory: [{ date: '2026-12-20', price: 130 }] }];

export default function PricingPreview() {
  const [role, setRole] = useState<'sales' | 'admin'>('sales');
  const [tab, setTab] = useState<'calc' | 'card' | 'approvals'>('calc');
  const [card, setCard] = useState(CARD);
  const [costs, setCosts] = useState(COSTS);
  const [approvals, setApprovals] = useState<PriceApproval[]>([]);
  const [prefill, setPrefill] = useState<string>('');

  const check = useCallback(async (input: QuoteInput, extra?: { requestApproval?: boolean; note?: string; customerName?: string }): Promise<CheckResponse> => {
    await new Promise((r) => setTimeout(r, 300));
    const piece = costPerPiece(costs.items[input.itemId], () => undefined);
    const full = computeQuote(card, input, { uid: 'demo-sales', costs: { itemCostPerPiece: piece === undefined ? {} : { [input.itemId]: piece }, extraCost: costs.extras } });
    const result: QuoteResult = { ...full }; delete result.cost; delete result.marginPct; delete result.minMarginPct;
    const key = quoteKey(input);
    let approval = approvals.find((a) => a.key === key);
    if (extra?.requestApproval && full.needsApproval && (!approval || approval.status === 'rejected')) {
      const item = card.items.find((i) => i.id === input.itemId);
      approval = { id: String(Date.now()), requested_by: 'demo-sales', requested_by_name: 'TEST Anu (sales)', key, input, item_name: item?.name ?? '', quantity: input.quantity, discount_pct: input.discountPct, total: full.total, per_piece: full.perPiece, reasons: full.reasons, note: extra.note ?? '', customer_name: extra.customerName ?? '', status: 'pending' };
      setApprovals((l) => [approval!, ...l]);
    }
    return { result, key, approval: approval ? { id: approval.id, status: approval.status } : null };
  }, [card, costs, approvals]);

  return (
    <div className="min-h-screen bg-surface">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-bold text-ink">Pricing preview (dev only, sample data)</h1>
          {(['sales', 'admin'] as const).map((r) => <button key={r} type="button" onClick={() => setRole(r)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${role === r ? 'bg-ink text-white' : 'bg-paper text-secondary shadow-card'}`}>as {r}</button>)}
          <span className="mx-1 text-secondary">|</span>
          {(['calc', 'card', 'approvals'] as const).map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tab === t ? 'bg-ink text-white' : 'bg-paper text-secondary shadow-card'}`}>{t}</button>)}
        </div>
        {tab === 'calc' && (
          <PricingCalculator card={card} uid="demo-sales" isAdmin={role === 'admin'} {...(role === 'admin' ? { costs, products: PRODUCTS } : {})}
            myApprovals={approvals} check={check} onMakeQuotation={(r, c) => setPrefill(JSON.stringify(quotationPrefill(r, c), null, 2))} />
        )}
        {tab === 'card' && <RateCardEditor card={card} costs={costs} products={PRODUCTS} team={[{ uid: 'demo-sales', name: 'TEST Anu (sales)' }]} onSave={async (c, k) => { setCard(c); setCosts(k); }} />}
        {tab === 'approvals' && <PriceApprovals list={approvals} card={card} costs={costs} products={PRODUCTS} onDecide={async (a, ok) => setApprovals((l) => l.map((x) => (x.id === a.id ? { ...x, status: ok ? 'approved' : 'rejected' } : x)))} />}
        {prefill && <pre className="overflow-auto rounded-card bg-paper p-4 text-xs text-ink shadow-card" data-testid="prefill">{prefill}</pre>}
      </div>
    </div>
  );
}
