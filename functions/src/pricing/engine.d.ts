export type RateItem = {
    id: string;
    name: string;
    category?: string;
    size?: string;
    basePrice: number;
    gst: number;
    hsn?: string;
    unit?: string;
    minMarginPct?: number;
    active?: boolean;
};
export type QuantitySlab = {
    minQty: number;
    pctOff: number;
};
export type RateExtra = {
    id: string;
    name: string;
    price: number;
    per: 'piece' | 'order';
};
export type DeliveryZone = {
    id: string;
    name: string;
    charge: number;
};
export type RateCard = {
    items: RateItem[];
    slabs: QuantitySlab[];
    extras: RateExtra[];
    delivery: DeliveryZone[];
    rush: {
        normalDays: number;
        rushPct: number;
    };
    defaultMinMarginPct: number;
    discountLimits: {
        defaultPct: number;
        byUser?: Record<string, number>;
    };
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
    extraCost: Record<string, number>;
};
export type QuoteLine = {
    key: string;
    description: string;
    quantity: number;
    rate: number;
    amount: number;
    gst: number;
    hsn: string;
    unit: string;
};
export type NextSlabHint = {
    quantity: number;
    savePerPiece: number;
    pctOff: number;
};
export type QuoteResult = {
    ok: boolean;
    error?: string;
    lines: QuoteLine[];
    slabPct: number;
    rushApplied: boolean;
    perPiece: number;
    subtotal: number;
    gstTotal: number;
    total: number;
    nextSlab?: NextSlabHint;
    discountLimitPct: number;
    needsApproval: boolean;
    reasons: Array<'discount' | 'margin' | 'no_cost'>;
    cost?: number;
    marginPct?: number;
    minMarginPct?: number;
};
export declare function emptyRateCard(): RateCard;
/** The biggest slab that the quantity reaches. */
export declare function slabFor(slabs: QuantitySlab[], qty: number): QuantitySlab | undefined;
export declare function discountLimitFor(card: RateCard, uid: string | null | undefined, isAdmin: boolean): number;
/** A stable key for an input, so an approval only covers the exact quote it was given for. */
export declare function quoteKey(input: QuoteInput): string;
export declare function computeQuote(card: RateCard, input: QuoteInput, opts?: {
    uid?: string | null;
    isAdmin?: boolean;
    costs?: ResolvedCosts;
}): QuoteResult;
/** Cost of one piece from its parts: latest purchase price when linked, else the typed cost. */
export type CostPart = {
    name: string;
    productId?: string;
    qty: number;
    unitCost: number;
};
export type ItemCost = {
    parts: CostPart[];
    labourPerPiece: number;
};
export declare function costPerPiece(cost: ItemCost | undefined, livePrice: (productId: string) => number | undefined): number | undefined;
/** Latest purchase price of a product: newest priceHistory entry, else costPrice. */
export declare function latestPurchasePrice(product: {
    costPrice?: number;
    priceHistory?: Array<{
        date: unknown;
        price: number;
    }>;
} | undefined): number | undefined;
//# sourceMappingURL=engine.d.ts.map