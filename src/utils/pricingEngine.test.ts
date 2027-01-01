import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeQuote, costPerPiece, latestPurchasePrice, quoteKey, slabFor, type RateCard } from './pricingEngine';

const card: RateCard = {
  items: [
    { id: 'acr8', name: 'Acrylic trophy on wood base', size: '8 inch', basePrice: 400, gst: 18, hsn: '3926', unit: 'Pcs' },
    { id: 'free', name: 'No price yet', basePrice: 0, gst: 18 },
  ],
  slabs: [{ minQty: 25, pctOff: 5 }, { minQty: 50, pctOff: 10 }, { minQty: 100, pctOff: 15 }],
  extras: [
    { id: 'name', name: 'Name plate', price: 30, per: 'piece' },
    { id: 'design', name: 'Custom design', price: 1500, per: 'order' },
  ],
  delivery: [{ id: 'local', name: 'Within city', charge: 200 }],
  rush: { normalDays: 7, rushPct: 20 },
  defaultMinMarginPct: 30,
  discountLimits: { defaultPct: 5, byUser: { ravi: 10 } },
};
const costs = { itemCostPerPiece: { acr8: 200 }, extraCost: { name: 10, design: 500 } };
const base = { itemId: 'acr8', quantity: 10, extraIds: [] as string[], discountPct: 0 };

test('plain quote: price × quantity with GST', () => {
  const q = computeQuote(card, base);
  assert.equal(q.ok, true);
  assert.equal(q.perPiece, 400);
  assert.equal(q.subtotal, 4000);
  assert.equal(q.gstTotal, 720);
  assert.equal(q.total, 4720);
  assert.equal(q.lines[0]!.description, 'Acrylic trophy on wood base (8 inch)');
});

test('the biggest slab reached applies', () => {
  assert.equal(slabFor(card.slabs, 24), undefined);
  assert.equal(slabFor(card.slabs, 60)?.pctOff, 10);
  const q = computeQuote(card, { ...base, quantity: 60 });
  assert.equal(q.slabPct, 10);
  assert.equal(q.perPiece, 360);
});

test('next slab hint: order 50 instead of 45 to save per piece', () => {
  const q = computeQuote(card, { ...base, quantity: 45 });
  assert.deepEqual(q.nextSlab, { quantity: 50, savePerPiece: 20, pctOff: 10 });
  assert.equal(computeQuote(card, { ...base, quantity: 150 }).nextSlab, undefined);
});

test('extras per piece and per order; delivery line', () => {
  const q = computeQuote(card, { ...base, extraIds: ['name', 'design'], deliveryZoneId: 'local' });
  const byKey = Object.fromEntries(q.lines.map((l) => [l.key, l]));
  assert.equal(byKey['extra:name']!.quantity, 10);
  assert.equal(byKey['extra:design']!.quantity, 1);
  assert.equal(byKey['delivery:local']!.amount, 200);
  assert.equal(q.subtotal, 4000 + 300 + 1500 + 200);
});

test('rush charge only when the date is too soon', () => {
  assert.equal(computeQuote(card, { ...base, daysToDelivery: 10 }).rushApplied, false);
  assert.equal(computeQuote(card, base).rushApplied, false); // no date yet
  const q = computeQuote(card, { ...base, daysToDelivery: 3 });
  assert.equal(q.rushApplied, true);
  assert.equal(q.lines.find((l) => l.key === 'rush')!.amount, 800);
});

test('discount above the person’s limit needs approval; admin never does', () => {
  assert.equal(computeQuote(card, { ...base, discountPct: 5 }, { uid: 'anu' }).needsApproval, false);
  assert.deepEqual(computeQuote(card, { ...base, discountPct: 8 }, { uid: 'anu' }).reasons, ['discount']);
  assert.equal(computeQuote(card, { ...base, discountPct: 8 }, { uid: 'ravi' }).needsApproval, false);
  assert.equal(computeQuote(card, { ...base, discountPct: 40 }, { isAdmin: true }).needsApproval, false);
});

test('margin below the minimum needs approval', () => {
  const ok = computeQuote(card, base, { uid: 'anu', costs });
  assert.equal(ok.marginPct, 50);
  assert.equal(ok.needsApproval, false);
  const low = computeQuote(card, { ...base, quantity: 100, discountPct: 5 }, { uid: 'anu', costs: { ...costs, itemCostPerPiece: { acr8: 280 } } });
  assert.ok((low.marginPct ?? 100) < 30);
  assert.deepEqual(low.reasons, ['margin']);
});

test('missing cost means a person must check it (not for admin)', () => {
  const q = computeQuote(card, base, { uid: 'anu', costs: { itemCostPerPiece: {}, extraCost: {} } });
  assert.deepEqual(q.reasons, ['no_cost']);
  assert.equal(computeQuote(card, base, { isAdmin: true, costs: { itemCostPerPiece: {}, extraCost: {} } }).needsApproval, false);
});

test('bad input gives a clear error', () => {
  assert.equal(computeQuote(card, { ...base, itemId: 'nope' }).error, 'Pick a trophy type');
  assert.equal(computeQuote(card, { ...base, quantity: 0 }).error, 'Enter a quantity');
  assert.equal(computeQuote(card, { ...base, itemId: 'free' }).ok, false);
});

test('quote key ignores extra order and covers every input', () => {
  assert.equal(quoteKey({ ...base, extraIds: ['a', 'b'] }), quoteKey({ ...base, extraIds: ['b', 'a'] }));
  assert.notEqual(quoteKey(base), quoteKey({ ...base, discountPct: 1 }));
});

test('cost per piece uses the latest purchase price when linked', () => {
  const live = (id: string) => (id === 'p1' ? 150 : undefined);
  assert.equal(costPerPiece({ parts: [{ name: 'Acrylic', productId: 'p1', qty: 1, unitCost: 100 }, { name: 'Base', qty: 1, unitCost: 40 }], labourPerPiece: 20 }, live), 210);
  assert.equal(costPerPiece(undefined, live), undefined);
  assert.equal(latestPurchasePrice({ costPrice: 90, priceHistory: [{ date: '2026-10-01', price: 100 }, { date: '2026-12-01', price: 120 }] }), 120);
  assert.equal(latestPurchasePrice({ costPrice: 90 }), 90);
  assert.equal(latestPurchasePrice({}), undefined);
});

test('server copy of the engine is identical', () => {
  const a = readFileSync(new URL('./pricingEngine.ts', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../../functions/src/pricing/engine.ts', import.meta.url), 'utf8');
  assert.equal(b, a, 'run `npm run build` in functions/ to copy the engine');
});
