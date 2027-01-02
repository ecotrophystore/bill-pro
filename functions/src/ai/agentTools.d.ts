/**
 * Bill Pro agent tools.
 *
 * Every tool runs on the server with Admin rights, so each one checks the caller's role itself
 * (mirroring firestore.rules) and the lead visibility rule from src/utils/leadVisibility.ts.
 *
 * Kinds:
 *  - read   : look things up, runs automatically
 *  - write  : small CRM edits, runs automatically and returns an undo id
 *  - risky  : money / stock / closing a deal — the agent pauses for the user's Approve first
 *  - ui     : asks the browser to open a screen after the turn (nothing is written here)
 *  - draft  : writes a draft a person approves, never a final record (step agents only)
 */
import type Anthropic from "@anthropic-ai/sdk";
import { type Actor } from "./leadWrites.js";
export type ToolKind = "read" | "write" | "risky" | "ui" | "draft";
export interface UiAction {
    type: "navigate" | "prefill_document" | "draft_whatsapp" | "fill_form" | "operate_screen";
    path: string;
    state?: Record<string, unknown>;
    label: string;
}
export interface ToolRunContext {
    actor: Actor;
    sessionId: string;
    /** Controls on the user's current screen (sent by the browser with each request). */
    screen?: ScreenControl[];
    /** True while running a call the user just approved on an Approve card. */
    approved?: boolean;
}
export interface ScreenControl {
    ref: string;
    kind: string;
    label: string;
    state?: string;
    options?: string[];
    disabled?: boolean;
    protected?: boolean;
}
/** Buttons whose label means they save, send, delete, pay or submit: pressing one needs the user's OK. */
export declare const PROTECTED_LABEL: RegExp;
export interface ToolOutcome {
    /** What Claude reads back (kept short). */
    result: unknown;
    isError?: boolean;
    /** One line for the step list in the chat. */
    label: string;
    undoId?: string;
    uiAction?: UiAction;
}
export interface ApprovalPreview {
    ok: boolean;
    /** Plain-language description shown on the Approve card, or the error if !ok. */
    summary: string;
}
export interface AgentTool {
    definition: Anthropic.Tool;
    kind: ToolKind;
    /** Only the step-agent engine uses it; the chat assistant is not given it. */
    engineOnly?: boolean;
    /** Roles allowed to use the tool. Undefined = any signed-in team member. */
    roles?: string[];
    /** Present a short "doing X…" label before running. */
    describe(input: any): string;
    /** Some writes become risky depending on their input (e.g. moving to Won/Lost). */
    isRiskyFor?(input: any, ctx: ToolRunContext): Promise<boolean>;
    /** For risky tools: look up the record and describe exactly what will change. */
    preview?(input: any, ctx: ToolRunContext): Promise<ApprovalPreview>;
    run(input: any, ctx: ToolRunContext): Promise<ToolOutcome>;
}
export declare const AGENT_TOOLS: AgentTool[];
export declare const TOOL_BY_NAME: Map<string, AgentTool>;
/**
 * Tool definitions for the API, in a fixed order (keeps the prompt cache stable).
 * Not `strict`: strict mode caps the number of tools and optional parameters, and this set
 * exceeds it. Each tool validates its own input instead.
 */
export declare function apiToolDefinitions(): Anthropic.Tool[];
export declare function roleAllowed(tool: AgentTool, role: string): boolean;
//# sourceMappingURL=agentTools.d.ts.map