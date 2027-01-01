export declare const gmailAuthUrl: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    url: string;
}>, unknown>;
export declare const gmailOAuthCallback: import("firebase-functions/v2/https").HttpsFunction;
export declare const gmailDisconnect: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    ok: boolean;
}>, unknown>;
/** Sends one email from the caller's own Gmail. The person presses Send; this never runs on its own. */
export declare const sendFromMyGmail: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    ok: boolean;
    id: string | undefined;
}>, unknown>;
//# sourceMappingURL=gmail.d.ts.map