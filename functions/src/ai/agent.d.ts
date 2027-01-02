import { type UiAction } from "./agentTools.js";
interface AgentStep {
    id: string;
    tool: string;
    label: string;
    status: "done" | "error" | "awaiting_approval" | "denied";
    undoId?: string;
}
export declare function clip(text: string, max?: number): string;
export declare function todayIst(): string;
export declare function checkBudget(): Promise<{
    ref: FirebaseFirestore.DocumentReference;
    capUsd: number;
}>;
export declare function addSpend(ref: FirebaseFirestore.DocumentReference, usd: number, tokens: {
    in: number;
    out: number;
}): Promise<void>;
export declare const billProAgent: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    sessionId: string;
    status: "error" | "needs_approval" | "done";
    text: string;
    steps: AgentStep[];
    uiActions: UiAction[];
    approval: {
        summary: string;
    } | null;
    costUsd: number;
}>, unknown>;
export declare const undoAgentAction: import("firebase-functions/v2/https").CallableFunction<any, Promise<{
    ok: boolean;
    message: string;
}>, unknown>;
export {};
//# sourceMappingURL=agent.d.ts.map