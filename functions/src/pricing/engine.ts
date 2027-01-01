// Pricing engine for the sales pricing calculator.
//
// ONE source of truth: this file is copied to functions/src/pricing/engine.ts
// by the functions build (`npm run build` in functions/), so the browser and
// the server compute exactly the same price. Keep it free of imports and
// valid under the functions' stricter tsconfig (exactOptionalPropertyTypes,
// noUncheckedIndexedAccess).
//
// The rate card (prices) is readable by everyone who can quote. Costs are
// admin-only and live elsewhere; the server passes them in as `costs` to get
// the margin. Sales only ever see "OK" or "Needs approval".

export type RateItem = {
  id: string;
  name: string;           // shown on the quotation, e.g. "Acrylic trophy on wood base"
  category?: string;      // e.g. "Acrylic", "Wood", "Memento"
  size?: string;          // e.g. "8 inch"
  basePrice: number;      // selling price per piece before GST, before slabs
  gst: number;            // GST %, e.g. 18
  hsn?: string;
  unit?: string;          // e.g. "Pcs"
  minMarginPct?: number;  // overrides the card default
  active?: boolean;       // false hides it from sales
};

export type QuantitySlab = { minQty: number; pctOff: number };
export type RateExtra = { id: string; name: string; price: number; per: 'piece' | 'order' };
export type DeliveryZone = { id: string; name: string; charge: number };

export type RateCard = {
  items: RateItem[];
  slabs: QuantitySlab[];
  extras: RateExtra[];
  delivery: DeliveryZone[];
  rush: { normalDays: number; rushPct: number };
  defaultMinMarginPct: number;
  discountLimits: { defaultPct: number; byUser?: Record<string, number> };
};

export type QuoteInput = {
  itemId: string;
  quantity: number;
  extraIds: string[];
  deliveryZoneId?: string;
  /** Days from today to the delivery date; leave out when there's no date yet. */
  daysToDelivery?: number;
  discountPct: number;
};

/** Cost per unit, resolved by the server (live purchase prices) or the admin screen. */
export type ResolvedCosts = {
  itemCostPerPiece: Record<string, number>;
  extraCost: Record<string, number>; // per piece or per order, same as the extra's `per`
};

export type QuoteLine = {
  key: string;
  description: string;
  quantity: number;
  rate: number;        // per unit, before GST, after slab and discount
  amount: number;      // quantity × rate
  gst: number;
  hsn: string;
  unit: string;
};

export type NextSlabHint = { quantity: number; savePerPiece: number; pctOff: number };

export type QuoteResult = {
  ok: boolean;
  error?: string;
  lines: QuoteLine[];
  slabPct: number;
  rushApplied: boolean;
  perPiece: number;        // main item's rate after slab and discount
  subtotal: number;        // before GST
  gstTotal: number;
  total: number;
  nextSlab?: NextSlabHint;
  discountLimitPct: number;
  needsApproval: boolean;
  reasons: Array<'discount' | 'margin' | 'no_cost'>;
  // Filled only when costs are passed (server or admin).
  cost?: number;
  marginPct?: number;
  minMarginPct?: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const clampPct = (n: number) => Math.min(100, Math.max(0, Number.isFinite(n) ? n : 0));

export function emptyRateCard(): RateCard {
  return {
    items: [],
    slabs: [],
    extras: [],
    delivery: [],
    rush: { normalDays: 7, rushPct: 0 },
    defaultMinMarginPct: 30,
    discountLimits: { defaultPct: 5, byUser: {} },
  };
}

/** The biggest slab that the quantity reaches. */
export function slabFor(slabs: QuantitySlab[], qty: number): QuantitySlab | undefined {
  let best: QuantitySlab | undefined;
  for (const s of slabs) {
    if (qty >= s.minQty && (!best || s.minQty > best.minQty)) best = s;
  }
  return best;
}

export function discountLimitFor(card: RateCard, uid: string | null | undefined, isAdmin: boolean): number {
  if (isAdmin) return 100;
  const own = uid ? card.discountLimits.byUser?.[uid] : undefined;
  return clampPct(own ?? card.discountLimits.defaultPct);
}

/** A stable key for an input, so an approval only covers the exact quote it was given for. */
export function quoteKey(input: QuoteInput): string {
  return [
    input.itemId,
    Math.floor(input.quantity),
    [...input.extraIds].sort().join('+'),
    input.deliveryZoneId || '-',
    input.daysToDelivery ?? '-',
    r2(input.discountPct),
  ].join('|');
}

export function computeQuote(
  card: RateCard,
  input: QuoteInput,
  opts: { uid?: string | null; isAdmin?: boolean; costs?: ResolvedCosts } = {}
): QuoteResult {
  const isAdmin = !!opts.isAdmin;
  const discountLimitPct = discountLimitFor(card, opts.uid, isAdmin);
  const fail = (error: string): QuoteResult => ({
    ok: false, error, lines: [], slabPct: 0, rushApplied: false, perPiece: 0,
    subtotal: 0, gstTotal: 0, total: 0, discountLimitPct, needsApproval: false, reasons: [],
  });

  const item = card.items.find((i) => i.id === input.itemId);
  if (!item) return fail('Pick a trophy type');
  const qty = Math.floor(Number(input.quantity) || 0);
  if (qty < 1) return fail('Enter a quantity');
  if (!(item.basePrice > 0)) return fail('This item has no price in the rate card yet');

  const slab = slabFor(card.slabs, qty);
  const slabPct = clampPct(slab?.pctOff ?? 0);
  const discountPct = clampPct(input.discountPct);
  const keep = (1 - slabPct / 100) * (1 - discountPct / 100);
  const unit = item.unit || 'Pcs';
  const hsn = item.hsn || '';

  const lines: QuoteLine[] = [];
  const perPiece = r2(item.basePrice * keep);
  lines.push({ key: `item:${item.id}`, description: item.size ? `${item.name} (${item.size})` : item.name, quantity: qty, rate: perPiece, amount: r2(perPiece * qty), gst: item.gst, hsn, unit });

  for (const id of input.extraIds) {
    const ex = card.extras.find((e) => e.id === id);
    if (!ex) continue;
    const q = ex.per === 'piece' ? qty : 1;
    const rate = r2(ex.price * (1 - discountPct / 100));
    lines.push({ key: `extra:${ex.id}`, description: ex.name, quantity: q, rate, amount: r2(rate * q), gst: item.gst, hsn, unit: ex.per === 'piece' ? unit : 'Nos' });
  }

  const goodsBeforeRush = lines.reduce((s, l) => s + l.amount, 0);
  const rushApplied = input.daysToDelivery !== undefined
    && input.daysToDelivery < card.rush.normalDays
    && card.rush.rushPct > 0;
  if (rushApplied) {
    const amt = r2(goodsBeforeRush * card.rush.rushPct / 100);
    lines.push({ key: 'rush', description: `Rush charge (delivery in ${Math.max(0, input.daysToDelivery ?? 0)} days)`, quantity: 1, rate: amt, amount: amt, gst: item.gst, hsn, unit: 'Nos' });
  }

  const zone = input.deliveryZoneId ? card.delivery.find((z) => z.id === input.deliveryZoneId) : undefined;
  if (zone && zone.charge > 0) {
    lines.push({ key: `delivery:${zone.id}`, description: `Delivery – ${zone.name}`, quantity: 1, rate: r2(zone.charge), amount: r2(zone.charge), gst: item.gst, hsn, unit: 'Nos' });
  }

  const subtotal = r2(lines.reduce((s, l) => s + l.amount, 0));
  const gstTotal = r2(lines.reduce((s, l) => s + l.amount * l.gst / 100, 0));
  const total = r2(subtotal + gstTotal);

  // "Order 50 instead of 45 to get ₹40 off each"
  let nextSlab: NextSlabHint | undefined;
  const higher = card.slabs.filter((s) => s.minQty > qty && clampPct(s.pctOff) > slabPct).sort((a, b) => a.minQty - b.minQty)[0];
  if (higher) {
    const nextPer = r2(item.basePrice * (1 - clampPct(higher.pctOff) / 100) * (1 - discountPct / 100));
    nextSlab = { quantity: higher.minQty, savePerPiece: r2(perPiece - nextPer), pctOff: clampPct(higher.pctOff) };
  }

  const reasons: QuoteResult['reasons'] = [];
  if (!isAdmin && discountPct > discountLimitPct) reasons.push('discount');

  const result: QuoteResult = {
    ok: true, lines, slabPct, rushApplied, perPiece, subtotal, gstTotal, total,
    discountLimitPct, needsApproval: false, reasons,
  };
  if (nextSlab) result.nextSlab = nextSlab;

  if (opts.costs) {
    const minMarginPct = item.minMarginPct ?? card.defaultMinMarginPct;
    const piece = opts.costs.itemCostPerPiece[item.id];
    if (piece === undefined || !(piece > 0)) {
      if (!isAdmin) reasons.push('no_cost');
    } else {
      let cost = piece * qty;
      for (const id of input.extraIds) {
        const ex = card.extras.find((e) => e.id === id);
        if (!ex) continue;
        cost += (opts.costs.extraCost[ex.id] ?? 0) * (ex.per === 'piece' ? qty : 1);
      }
      if (zone) cost += zone.charge; // delivery is passed on at cost
      // Margin is on goods, rush and delivery before GST.
      const marginPct = subtotal > 0 ? r2(((subtotal - cost) / subtotal) * 100) : 0;
      result.cost = r2(cost);
      result.marginPct = marginPct;
      result.minMarginPct = minMarginPct;
      if (!isAdmin && marginPct < minMarginPct) reasons.push('margin');
    }
  }

  result.needsApproval = reasons.length > 0;
  return result;
}

/** Cost of one piece from its parts: latest purchase price when linked, else the typed cost. */
export type CostPart = { name: string; productId?: string; qty: number; unitCost: number };
export type ItemCost = { parts: CostPart[]; labourPerPiece: number };

export function costPerPiece(cost: ItemCost | undefined, livePrice: (productId: string) => number | undefined): number | undefined {
  if (!cost) return undefined;
  let sum = Number(cost.labourPerPiece) || 0;
  for (const p of cost.parts) {
    const live = p.productId ? livePrice(p.productId) : undefined;
    const unitCost = live !== undefined && live > 0 ? live : Number(p.unitCost) || 0;
    sum += unitCost * (Number(p.qty) || 0);
  }
  return sum > 0 ? r2(sum) : undefined;
}

/** Latest purchase price of a product: newest priceHistory entry, else costPrice. */
export function latestPurchasePrice(product: { costPrice?: number; priceHistory?: Array<{ date: unknown; price: number }> } | undefined): number | undefined {
  if (!product) return undefined;
  const toMs = (d: unknown): number => {
    if (d && typeof d === 'object' && 'toMillis' in d && typeof (d as { toMillis: unknown }).toMillis === 'function') return (d as { toMillis: () => number }).toMillis();
    if (d && typeof d === 'object' && 'seconds' in d) return Number((d as { seconds: number }).seconds) * 1000;
    const t = new Date(d as string | number).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  let best: { ms: number; price: number } | undefined;
  for (const h of product.priceHistory ?? []) {
    const ms = toMs(h.date);
    if (h.price > 0 && (!best || ms >= best.ms)) best = { ms, price: h.price };
  }
  if (best) return best.price;
  return product.costPrice && product.costPrice > 0 ? product.costPrice : undefined;
}
