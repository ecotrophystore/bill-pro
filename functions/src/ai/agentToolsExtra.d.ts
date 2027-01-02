import type { AgentTool } from "./agentTools.js";
/** Latest version of a Secret Manager secret, or null if it is not set or not readable. Never logged. */
export declare function readSecret(name: string): Promise<string | null>;
export interface StoryEntry {
    id: string;
    title?: string;
    story?: string;
    occasion?: string;
    customer_type?: string;
    materials?: string[];
    techniques?: string[];
    tags?: string[];
    image_urls?: string[];
    customer_name?: string;
    lead_id?: string;
    customer_ok?: boolean;
    status?: string;
}
/** Scores an entry against the search words; 0 = no match. Exported for tests. */
export declare function storyScore(e: StoryEntry, words: string[], occasion?: string, material?: string): number;
export interface BankLine {
    id: string;
    date?: string;
    description?: string;
    ref?: string;
    debit?: number;
    credit?: number;
    balance?: number | null;
    matched?: boolean;
    statement_id?: string;
}
/** Meta wants phone numbers as digits with country code, then SHA-256. Exported for tests. */
export declare function hashPhone(raw: unknown): string | null;
export declare function summariseInsights(rows: Array<Record<string, any>>): {
    campaign: any;
    spend: string;
    spend_value: number;
    impressions: number;
    clicks: number;
    meta_leads: number;
    cost_per_lead: string | null;
}[];
export declare const EXTRA_TOOLS: AgentTool[];
//# sourceMappingURL=agentToolsExtra.d.ts.map