/**
 * Check a quote. With `requestApproval: true` and a quote that needs approval,
 * it also files an approval request for admin and notifies them.
 */
export declare const priceQuote: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    result: import("./engine.js").QuoteResult;
    key: string;
    approval: {
        id: string;
        status: string;
    } | null;
}>, unknown>;
//# sourceMappingURL=quote.d.ts.map