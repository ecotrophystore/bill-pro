export declare const DEFAULT_AGREEMENTS: {
    version: string;
    nda: string;
    conduct: string;
    terms: string;
};
/** Accounts/admin: create (or renew) the vendor's private form link. */
export declare const vendorCreateLink: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    url: string;
    expiresAt: number;
}>, unknown>;
/** Public: what the form needs to show. */
export declare const vendorFormLoad: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    status: any;
    sent_back_reason: any;
    fields: {
        legal_name: any;
        trade_name: any;
        company_type: any;
        contact_person: any;
        phone: any;
        email: any;
        address: any;
        gstin: any;
        pan: any;
        msme_number: any;
        category: any;
    };
    documents: {
        [k: string]: boolean;
    };
    bank_saved: boolean;
    agreements: {
        version: string;
        nda: string;
        conduct: string;
        terms: string;
    };
}>, unknown>;
/** Public: upload one document. */
export declare const vendorFormUpload: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    ok: boolean;
}>, unknown>;
/** Public: submit the form for approval. */
export declare const vendorFormSubmit: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    ok: boolean;
}>, unknown>;
//# sourceMappingURL=vendors.d.ts.map