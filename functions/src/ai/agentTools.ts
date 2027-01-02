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
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "../config.js";
import { OPS_TOOLS } from "./agentToolsOps.js";
import { EXTRA_TOOLS } from "./agentToolsExtra.js";
import {
    addLeadNote,
    moveLeadStage,
    setLeadFollowUp,
    UndoRecorder,
    type Actor,
    type StageRef,
} from "./leadWrites.js";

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
export const PROTECTED_LABEL =
    /\b(save|saving|send|submit|delete|remove|pay|paid|confirm|create|convert|approve|publish|post|share|whatsapp|e-?mail|place order|checkout|log ?out|sign ?out|discard|void|refund|record|import|upload|reset|clear all|archive|update)\b/i;

interface ScreenStepInput {
    ref: string;
    label?: string;
    action: "click" | "check" | "uncheck" | "toggle" | "select" | "type" | "point";
    value?: string;
    say?: string;
}

function screenStepNeedsOk(step: ScreenStepInput, screen: ScreenControl[] | undefined): boolean {
    const control = screen?.find((c) => c.ref === step.ref);
    if (control?.protected) return true;
    const label = control?.label || step.label || "";
    const pressable = !control || control.kind === "button" || control.kind === "option";
    return pressable && (step.action === "click" || step.action === "toggle") && PROTECTED_LABEL.test(label);
}

function describeScreenStep(step: ScreenStepInput, screen: ScreenControl[] | undefined): string {
    const label = screen?.find((c) => c.ref === step.ref)?.label || step.label || "a control";
    switch (step.action) {
        case "check": return `tick “${label}”`;
        case "uncheck": return `untick “${label}”`;
        case "select": return `choose “${step.value}” in “${label}”`;
        case "type": return `type “${String(step.value || "").slice(0, 40)}” into “${label}”`;
        case "toggle": return `switch “${label}”`;
        case "point": return `show where “${label}” is`;
        default: return `press “${label}”`;
    }
}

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

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const TZ = "Asia/Kolkata";
const ALL_LEADS_ROLES = new Set(["admin", "sales", "marketing", "accounts", "design", "production"]);
const CRM_WRITE_ROLES = ["admin", "sales", "marketing", "accounts", "design", "production"];
const CRM_CREATE_ROLES = ["admin", "sales", "marketing", "accounts"];
const MONEY_ROLES = ["admin", "accounts"];
const STOCK_ROLES = ["admin", "accounts", "sales"];

const STANDARD_CRM_STAGES: StageRef[] = [
    { id: "new_enquiry", label: "New Enquiry" },
    { id: "requirement_collection", label: "Requirement Collection" },
    { id: "requirement_confirmed", label: "Requirement Confirmed" },
    { id: "design_stage", label: "Design Stage" },
    { id: "design_approval", label: "Design Approval" },
    { id: "quotation_sent", label: "Quotation Sent" },
    { id: "follow_up", label: "Follow Up" },
    { id: "advance_payment", label: "Advance Payment" },
    { id: "production", label: "Production" },
    { id: "quality_check", label: "Quality Check" },
    { id: "ready_for_dispatch", label: "Ready for Dispatch" },
    { id: "dispatch", label: "Dispatch" },
    { id: "delivered", label: "Delivered" },
    { id: "full_payment", label: "Full Payment" },
    { id: "completed", label: "Completed" },
    { id: "lost_cancelled", label: "Lost / Cancelled", required_fields: ["reason"] },
];

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const stripNum = (s: string) => norm(s).replace(/^\d+\.\s*/, "");

function toMs(v: any): number {
    if (!v) return 0;
    if (typeof v.toMillis === "function") return v.toMillis();
    if (typeof v.seconds === "number") return v.seconds * 1000;
    if (v instanceof Date) return v.getTime();
    if (typeof v === "number") return v;
    const parsed = Date.parse(String(v));
    return isNaN(parsed) ? 0 : parsed;
}

function fmtDate(ms: number): string | null {
    if (!ms) return null;
    return new Date(ms).toLocaleString("en-IN", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" });
}

function rupees(n: unknown): string {
    return `₹${(Number(n) || 0).toLocaleString("en-IN")}`;
}

/** Start of "today" in IST, as epoch ms. */
function istDayStart(offsetDays = 0): number {
    const now = new Date();
    const ist = new Date(now.toLocaleString("en-US", { timeZone: TZ }));
    ist.setHours(0, 0, 0, 0);
    const shift = now.getTime() - new Date(now.toLocaleString("en-US", { timeZone: TZ })).getTime();
    return ist.getTime() + shift + offsetDays * 86400000;
}

function canSeeLead(lead: Record<string, any>, actor: Actor): boolean {
    if (lead.review_status === "pending") return false;
    if (ALL_LEADS_ROLES.has(actor.role)) return true;
    const owner = String(lead.owner_id || lead.ownerId || "").trim();
    if (owner) return owner === actor.uid;
    const sp = norm(lead.sales_person);
    return Boolean(sp && (sp === norm(actor.name) || sp === norm(actor.email)));
}

interface LoadedPipeline {
    id: string;
    name: string;
    stages: StageRef[];
    type: string;
}

async function loadPipelines(): Promise<LoadedPipeline[]> {
    const snap = await db.collection("pipelines").get();
    return snap.docs.map((d) => {
        const data = d.data() as any;
        const stages: StageRef[] =
            Array.isArray(data.stages) && data.stages.length
                ? data.stages.map((s: any, i: number) => ({
                      id: String(s?.id || `stage_${i + 1}`),
                      label: String(s?.label || `Stage ${i + 1}`),
                      required_fields: Array.isArray(s?.required_fields) ? s.required_fields : [],
                  }))
                : STANDARD_CRM_STAGES;
        return { id: d.id, name: String(data.name || d.id), stages, type: String(data.pipeline_type || "sales") };
    });
}

function pipelineFor(pipelines: LoadedPipeline[], id: string | undefined): LoadedPipeline {
    return (
        pipelines.find((p) => p.id === id) || {
            id: id || "unclassified",
            name: id === "unclassified" || !id ? "Unclassified / Requirement Pending" : `Pipeline ${id} (deleted)`,
            stages: STANDARD_CRM_STAGES,
            type: "sales",
        }
    );
}

function matchStage(stages: StageRef[], wanted: unknown): StageRef | undefined {
    const w = stripNum(String(wanted ?? ""));
    if (!w) return undefined;
    return (
        stages.find((s) => norm(s.id) === w || stripNum(s.label) === w) ||
        stages.find((s) => stripNum(s.label).includes(w) || w.includes(stripNum(s.label)))
    );
}

function isClosingStage(stage: StageRef): boolean {
    const l = stripNum(stage.label);
    return Boolean(stage.required_fields?.includes("reason")) || /\b(won|lost|cancel)/.test(l) || stage.id === "completed";
}

async function loadVisibleLeads(actor: Actor): Promise<Array<Record<string, any> & { id: string }>> {
    const snap = await db.collection("leads").get();
    return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }))
        .filter((l) => canSeeLead(l, actor));
}

async function getVisibleLead(leadId: string, actor: Actor): Promise<(Record<string, any> & { id: string }) | null> {
    if (!leadId) return null;
    const snap = await db.collection("leads").doc(String(leadId)).get();
    if (!snap.exists) return null;
    const lead = { id: snap.id, ...(snap.data() as Record<string, any>) };
    return canSeeLead(lead, actor) ? lead : null;
}

const LEAD_NOT_FOUND: ToolOutcome = {
    result: { error: "Lead not found (or you don't have access). Use search_leads to get the lead_id." },
    isError: true,
    label: "Lead not found",
};

function leadSummary(lead: Record<string, any> & { id: string }, pipelines: LoadedPipeline[]) {
    const pipe = pipelineFor(pipelines, lead.pipeline_id);
    const stage = pipe.stages.find((s) => s.id === lead.status);
    const lastTouch = Math.max(toMs(lead.lastCustomerReplyAt), toMs(lead.stageEnteredAt), toMs(lead.updated_at), toMs(lead.created_at));
    return {
        lead_id: lead.id,
        name: lead.name || "",
        company: lead.company || lead.organization || "",
        phone: lead.phone || "",
        pipeline: pipe.name,
        stage: stage?.label || lead.status || "",
        quantity: lead.required_quantity ?? null,
        value: Number(lead.value) || 0,
        event: lead.event_name || null,
        event_date: lead.event_date || null,
        sales_person: lead.sales_person || null,
        source: lead.source || null,
        next_follow_up: fmtDate(toMs(lead.next_follow_up_date)),
        days_since_last_activity: lastTouch ? Math.floor((Date.now() - lastTouch) / 86400000) : null,
    };
}

function parseWhen(value: unknown): Date | null {
    if (!value) return null;
    const d = new Date(String(value));
    return isNaN(d.getTime()) ? null : d;
}

function obj(properties: Record<string, unknown>, required: string[] = []) {
    return { type: "object" as const, properties, required, additionalProperties: false };
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const tools: AgentTool[] = [
    // ---------------------------------------------------------------- READ
    {
        kind: "read",
        definition: {
            name: "search_leads",
            description:
                "Find CRM leads. Matches name, company, phone or event. Filter by pipeline name, stage name, or minimum days without activity. Returns lead_id needed by every other lead tool. Call with no filters to list the most recent leads.",
            input_schema: obj({
                query: { type: "string", description: "Name, company, phone or event text. Optional." },
                pipeline: { type: "string", description: "Pipeline name, e.g. '10K Pipeline'. Optional." },
                stage: { type: "string", description: "Stage name, e.g. 'Quotation Sent'. Optional." },
                min_idle_days: { type: "integer", description: "Only leads with no activity for at least this many days. Optional." },
                limit: { type: "integer", description: "Max results, default 15." },
            }),
        },
        describe: (i) => `Searching leads${i.query ? ` for "${i.query}"` : ""}${i.pipeline ? ` in ${i.pipeline}` : ""}`,
        async run(input, { actor }) {
            const [leads, pipelines] = await Promise.all([loadVisibleLeads(actor), loadPipelines()]);
            const q = norm(input.query);
            const qDigits = digits(input.query);
            let rows = leads.map((l) => ({ lead: l, sum: leadSummary(l, pipelines) }));
            if (q) {
                rows = rows.filter(({ lead }) =>
                    [lead.name, lead.company, lead.organization, lead.event_name].some((f) => norm(f).includes(q)) ||
                    (qDigits.length >= 5 && digits(lead.phone).includes(qDigits.slice(-10)))
                );
            }
            if (input.pipeline) {
                const p = norm(input.pipeline);
                rows = rows.filter(({ sum }) => norm(sum.pipeline).includes(p));
            }
            if (input.stage) {
                const s = stripNum(input.stage);
                rows = rows.filter(({ sum }) => stripNum(sum.stage).includes(s));
            }
            if (typeof input.min_idle_days === "number") {
                rows = rows.filter(({ sum }) => (sum.days_since_last_activity ?? 0) >= input.min_idle_days);
            }
            rows.sort((a, b) => toMs(b.lead.updated_at || b.lead.created_at) - toMs(a.lead.updated_at || a.lead.created_at));
            const limit = Math.min(Math.max(Number(input.limit) || 15, 1), 40);
            return {
                result: { total_matches: rows.length, leads: rows.slice(0, limit).map((r) => r.sum) },
                label: `Found ${rows.length} lead${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        definition: {
            name: "get_lead",
            description: "Full details of one lead: fields, recent notes, recent stage history, and the stages of its pipeline.",
            input_schema: obj({ lead_id: { type: "string" } }, ["lead_id"]),
        },
        describe: () => "Opening lead details",
        async run(input, { actor }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const pipelines = await loadPipelines();
            const pipe = pipelineFor(pipelines, lead.pipeline_id);
            const notesSnap = await db.collection("lead_notes").where("lead_id", "==", lead.id).get();
            const notes = notesSnap.docs
                .map((d) => d.data() as any)
                .sort((a, b) => toMs(b.created_at) - toMs(a.created_at))
                .slice(0, 5)
                .map((n) => ({ by: n.author_name, at: fmtDate(toMs(n.created_at)), text: String(n.content || "").slice(0, 300) }));
            return {
                result: {
                    ...leadSummary(lead, pipelines),
                    email: lead.email || null,
                    location: lead.location || null,
                    requirement: String(lead.requirement || "").slice(0, 500) || null,
                    delivery_date: lead.delivery_date || null,
                    followup_reason: lead.followup_reason || null,
                    design_person: lead.design_person || null,
                    recent_notes: notes,
                    stage_history: (Array.isArray(lead.stage_history) ? lead.stage_history : []).slice(0, 5).map((h: any) => ({
                        from: h.from_stage,
                        to: h.to_stage,
                        by: h.changed_by_name,
                        at: fmtDate(toMs(h.changed_at)),
                    })),
                    pipeline_stages: pipe.stages.map((s) => s.label),
                },
                label: `Read ${lead.name || "lead"}`,
            };
        },
    },
    {
        kind: "read",
        definition: {
            name: "list_pipelines",
            description: "List sales pipelines with their stages and how many leads sit in each stage.",
            input_schema: obj({}),
        },
        describe: () => "Reading pipelines",
        async run(_input, { actor }) {
            const [pipelines, leads] = await Promise.all([loadPipelines(), loadVisibleLeads(actor)]);
            const sales = pipelines.filter((p) => p.type !== "design" && p.type !== "production" && p.id !== "design_pipeline" && p.id !== "production_pipeline");
            const known = new Set(sales.map((p) => p.id));
            const out = sales.map((p) => {
                const inPipe = leads.filter((l) => l.pipeline_id === p.id);
                return {
                    pipeline: p.name,
                    total_leads: inPipe.length,
                    total_value: rupees(inPipe.reduce((s, l) => s + (Number(l.value) || 0), 0)),
                    stages: p.stages.map((s) => ({ stage: s.label, leads: inPipe.filter((l) => l.status === s.id).length })),
                };
            });
            const unclassified = leads.filter((l) => l.pipeline_id && !known.has(l.pipeline_id) && l.pipeline_id !== "design_pipeline" && l.pipeline_id !== "production_pipeline").length;
            return { result: { pipelines: out, unclassified_leads: unclassified }, label: `Read ${out.length} pipelines` };
        },
    },
    {
        kind: "read",
        definition: {
            name: "get_followups",
            description: "Leads with a follow-up due today, overdue follow-ups, or upcoming ones in the next 7 days.",
            input_schema: obj({ when: { type: "string", enum: ["today", "overdue", "upcoming"] } }, ["when"]),
        },
        describe: (i) => `Checking ${i.when} follow-ups`,
        async run(input, { actor }) {
            const [leads, pipelines] = await Promise.all([loadVisibleLeads(actor), loadPipelines()]);
            const start = istDayStart(0);
            const end = istDayStart(1);
            const now = Date.now();
            const rows = leads.filter((l) => {
                const t = toMs(l.next_follow_up_date);
                if (!t) return false;
                if (input.when === "today") return t >= start && t < end;
                if (input.when === "overdue") return t < now && t < start;
                return t >= end && t < end + 7 * 86400000;
            });
            rows.sort((a, b) => toMs(a.next_follow_up_date) - toMs(b.next_follow_up_date));
            return {
                result: { count: rows.length, leads: rows.slice(0, 30).map((l) => ({ ...leadSummary(l, pipelines), reason: l.followup_reason || null })) },
                label: `${rows.length} ${input.when} follow-up${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        definition: {
            name: "search_customers",
            description: "Find customers in the customer library by name, phone or GST number.",
            input_schema: obj({ query: { type: "string" } }, ["query"]),
        },
        describe: (i) => `Searching customers for "${i.query}"`,
        async run(input) {
            const q = norm(input.query);
            const qd = digits(input.query);
            const snap = await db.collection("customers").get();
            const rows = snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as any) }))
                .filter((c) => norm(c.name).includes(q) || norm(c.gst_number) === q || (qd.length >= 5 && digits(c.phone).includes(qd.slice(-10))))
                .slice(0, 15)
                .map((c) => ({ customer_id: c.id, name: c.name, phone: c.phone || null, email: c.email || null, gst_number: c.gst_number || null }));
            return { result: { customers: rows }, label: `Found ${rows.length} customer${rows.length === 1 ? "" : "s"}` };
        },
    },
    {
        kind: "read",
        definition: {
            name: "search_invoices",
            description: "Find invoices by number or customer name, optionally only unpaid / partial / paid ones.",
            input_schema: obj({
                query: { type: "string", description: "Invoice number or customer name. Optional." },
                payment_status: { type: "string", enum: ["unpaid", "partial", "paid", "any"] },
                limit: { type: "integer" },
            }),
        },
        describe: (i) => `Searching invoices${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const snap = await db.collection("invoices").get();
            const q = norm(input.query);
            let rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
            if (q) rows = rows.filter((i) => norm(i.number).includes(q) || norm(i.customer_name).includes(q));
            if (input.payment_status && input.payment_status !== "any") {
                rows = rows.filter((i) => (i.payment_status || "unpaid") === input.payment_status);
            }
            rows.sort((a, b) => toMs(b.created_at || b.date) - toMs(a.created_at || a.date));
            const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 30);
            return {
                result: {
                    total_matches: rows.length,
                    invoices: rows.slice(0, limit).map((i) => ({
                        invoice_number: i.number,
                        customer: i.customer_name || null,
                        date: fmtDate(toMs(i.date || i.created_at)),
                        total: Number(i.grand_total) || 0,
                        balance: i.balance_amount ?? (i.payment_status === "paid" ? 0 : Number(i.grand_total) || 0),
                        payment_status: i.payment_status || "unpaid",
                        status: i.status || null,
                    })),
                },
                label: `Found ${rows.length} invoice${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        definition: {
            name: "search_quotations",
            description: "Find quotations by number or customer name.",
            input_schema: obj({ query: { type: "string", description: "Optional." }, limit: { type: "integer" } }),
        },
        describe: (i) => `Searching quotations${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const snap = await db.collection("quotations").get();
            const q = norm(input.query);
            let rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
            if (q) rows = rows.filter((x) => norm(x.number).includes(q) || norm(x.customer_name).includes(q));
            rows.sort((a, b) => toMs(b.created_at || b.date) - toMs(a.created_at || a.date));
            const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 30);
            return {
                result: {
                    total_matches: rows.length,
                    quotations: rows.slice(0, limit).map((x) => ({
                        number: x.number,
                        customer: x.customer_name || null,
                        date: fmtDate(toMs(x.date || x.created_at)),
                        total: Number(x.grand_total) || 0,
                        status: x.status || null,
                    })),
                },
                label: `Found ${rows.length} quotation${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        definition: {
            name: "search_products",
            description: "Find products by name or SKU, with price and stock.",
            input_schema: obj({ query: { type: "string" } }, ["query"]),
        },
        describe: (i) => `Searching products for "${i.query}"`,
        async run(input) {
            const q = norm(input.query);
            const snap = await db.collection("products").get();
            const rows = snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as any) }))
                .filter((p) => norm(p.name).includes(q) || norm(p.sku) === q)
                .slice(0, 15)
                .map((p) => ({ product_id: p.id, name: p.name, sku: p.sku || null, price: Number(p.retail_price) || 0, stock: Number(p.stockQuantity) || 0 }));
            return { result: { products: rows }, label: `Found ${rows.length} product${rows.length === 1 ? "" : "s"}` };
        },
    },
    {
        kind: "read",
        definition: {
            name: "business_summary",
            description: "Sales (invoices) today, yesterday and this month, unpaid balance, quotation count, lead count and this month's expenses.",
            input_schema: obj({}),
        },
        describe: () => "Reading business numbers",
        async run(_input, { actor }) {
            const [inv, quo, exp, leads] = await Promise.all([
                db.collection("invoices").get(),
                db.collection("quotations").get(),
                db.collection("expenses").get(),
                loadVisibleLeads(actor),
            ]);
            const today = istDayStart(0);
            const yesterday = istDayStart(-1);
            const now = new Date();
            const monthStart = new Date(new Date(now.toLocaleString("en-US", { timeZone: TZ })).setDate(1)).setHours(0, 0, 0, 0);
            let tSales = 0, ySales = 0, mSales = 0, unpaid = 0;
            inv.docs.forEach((d) => {
                const i = d.data() as any;
                if (i.status === "cancelled") return;
                const t = toMs(i.date || i.created_at);
                const total = Number(i.grand_total) || 0;
                if (t >= today) tSales += total;
                else if (t >= yesterday) ySales += total;
                if (t >= monthStart) mSales += total;
                if ((i.payment_status || "unpaid") !== "paid") unpaid += Number(i.balance_amount ?? total) || 0;
            });
            let mExp = 0;
            exp.docs.forEach((d) => {
                const e = d.data() as any;
                if (toMs(e.date || e.created_at) >= monthStart) mExp += Number(e.paid ?? e.amount) || 0;
            });
            return {
                result: {
                    sales_today: rupees(tSales),
                    sales_yesterday: rupees(ySales),
                    sales_this_month: rupees(mSales),
                    unpaid_invoice_balance: rupees(unpaid),
                    invoices_total: inv.size,
                    quotations_total: quo.size,
                    leads_visible: leads.length,
                    expenses_this_month: rupees(mExp),
                },
                label: "Read business summary",
            };
        },
    },

    // ---------------------------------------------------------------- WRITE (auto, with undo)
    {
        kind: "write",
        roles: CRM_CREATE_ROLES,
        definition: {
            name: "add_lead",
            description:
                "Save a new CRM lead directly, without the user seeing the form. Only use this when the user explicitly asks to save it straight away; otherwise use fill_lead_form. Search first to avoid duplicates.",
            input_schema: obj(
                {
                    name: { type: "string" },
                    phone: { type: "string" },
                    company: { type: "string" },
                    quantity: { type: "integer", description: "Number of pieces, if known." },
                    value: { type: "number", description: "Deal value in rupees, if known." },
                    event_name: { type: "string" },
                    event_date: { type: "string", description: "YYYY-MM-DD" },
                    requirement: { type: "string" },
                    pipeline: { type: "string", description: "Pipeline name. Optional." },
                },
                ["name"]
            ),
        },
        describe: (i) => `Adding lead ${i.name}`,
        async run(input, { actor, sessionId }) {
            const pipelines = (await loadPipelines()).filter((p) => p.type !== "design" && p.type !== "production");
            const pipe =
                (input.pipeline && pipelines.find((p) => norm(p.name).includes(norm(input.pipeline)))) ||
                pipelines.find((p) => p.id === "default") ||
                pipelines.find((p) => p.id === "regular_order") ||
                pipelines[0];
            const firstStage = pipe?.stages[0] || STANDARD_CRM_STAGES[0]!;
            const undo = new UndoRecorder();
            const ref = db.collection("leads").doc();
            undo.markCreated(ref);
            await ref.set({
                name: String(input.name).trim(),
                phone: String(input.phone || "").trim(),
                company: String(input.company || "").trim(),
                required_quantity: input.quantity ?? "",
                value: Number(input.value) || 0,
                event_name: String(input.event_name || "").trim(),
                event_date: String(input.event_date || "").trim(),
                requirement: String(input.requirement || "").trim(),
                source: "ai_agent",
                platform: "manual",
                owner_id: actor.uid,
                ownerId: actor.uid,
                sales_person: actor.name,
                pipeline_id: pipe?.id || "unclassified",
                status: firstStage.id,
                stage_history: [
                    {
                        from_stage: "Created",
                        to_stage: firstStage.label,
                        changed_by: actor.uid,
                        changed_by_name: actor.name,
                        changed_at: Timestamp.now(),
                        note: "Lead created by Bill Pro AI",
                        notification_triggered: false,
                    },
                ],
                notification_history: [],
                notifications_sent: {},
                stageEnteredAt: FieldValue.serverTimestamp(),
                created_at: FieldValue.serverTimestamp(),
                updated_at: FieldValue.serverTimestamp(),
            });
            const label = `Added lead ${input.name} to ${pipe?.name || "Unclassified"}`;
            const undoId = await undo.save(actor, sessionId, "add_lead", label);
            return { result: { ok: true, lead_id: ref.id, pipeline: pipe?.name, stage: firstStage.label }, label, undoId };
        },
    },
    {
        kind: "write",
        roles: CRM_WRITE_ROLES,
        definition: {
            name: "update_lead",
            description: "Change details on a lead (quantity, value, event, dates, contact, requirement). Only send the fields to change.",
            input_schema: obj(
                {
                    lead_id: { type: "string" },
                    quantity: { type: "integer" },
                    value: { type: "number" },
                    event_name: { type: "string" },
                    event_date: { type: "string", description: "YYYY-MM-DD" },
                    delivery_date: { type: "string", description: "YYYY-MM-DD" },
                    company: { type: "string" },
                    phone: { type: "string" },
                    email: { type: "string" },
                    requirement: { type: "string" },
                },
                ["lead_id"]
            ),
        },
        describe: () => "Updating lead details",
        async run(input, { actor, sessionId }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const map: Record<string, string> = {
                quantity: "required_quantity",
                value: "value",
                event_name: "event_name",
                event_date: "event_date",
                delivery_date: "delivery_date",
                company: "company",
                phone: "phone",
                email: "email",
                requirement: "requirement",
            };
            const update: Record<string, unknown> = {};
            for (const [k, field] of Object.entries(map)) {
                if (input[k] !== undefined && input[k] !== null && input[k] !== "") update[field] = input[k];
            }
            if (Object.keys(update).length === 0) return { result: { error: "No fields to change were given." }, isError: true, label: "Nothing to update" };
            const undo = new UndoRecorder();
            const ref = db.collection("leads").doc(lead.id);
            await undo.capture(ref);
            await ref.update({ ...update, updated_at: FieldValue.serverTimestamp() });
            const label = `Updated ${lead.name}: ${Object.keys(update).join(", ")}`;
            const undoId = await undo.save(actor, sessionId, "update_lead", label);
            return { result: { ok: true, changed: update }, label, undoId };
        },
    },
    {
        kind: "write",
        roles: CRM_WRITE_ROLES,
        definition: {
            name: "move_lead_stage",
            description:
                "Move a lead to another stage of its pipeline. Does NOT message the customer. Moving to a Won / Lost / Completed stage needs a reason and the user's approval.",
            input_schema: obj(
                {
                    lead_id: { type: "string" },
                    stage: { type: "string", description: "Target stage name, e.g. 'Quotation Sent'." },
                    reason: { type: "string", description: "Required for Lost / Won / Cancelled stages." },
                },
                ["lead_id", "stage"]
            ),
        },
        describe: (i) => `Moving lead to ${i.stage}`,
        async isRiskyFor(input, { actor }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return false;
            const pipe = pipelineFor(await loadPipelines(), lead.pipeline_id);
            const to = matchStage(pipe.stages, input.stage);
            return Boolean(to && isClosingStage(to));
        },
        async preview(input, { actor }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return { ok: false, summary: "Lead not found." };
            const pipe = pipelineFor(await loadPipelines(), lead.pipeline_id);
            const to = matchStage(pipe.stages, input.stage);
            if (!to) return { ok: false, summary: `"${input.stage}" is not a stage in ${pipe.name}.` };
            if (to.required_fields?.includes("reason") && !input.reason) return { ok: false, summary: `Moving to "${to.label}" needs a reason — ask the user for it.` };
            return { ok: true, summary: `Move ${lead.name}${lead.company ? ` (${lead.company})` : ""} to "${to.label}"${input.reason ? ` — reason: ${input.reason}` : ""}` };
        },
        async run(input, { actor, sessionId }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const pipe = pipelineFor(await loadPipelines(), lead.pipeline_id);
            const to = matchStage(pipe.stages, input.stage);
            if (!to) {
                return { result: { error: `"${input.stage}" is not a stage in ${pipe.name}.`, stages: pipe.stages.map((s) => s.label) }, isError: true, label: "Unknown stage" };
            }
            if (to.required_fields?.includes("reason") && !input.reason) {
                return { result: { error: `Moving to "${to.label}" needs a reason. Ask the user.` }, isError: true, label: "Reason needed" };
            }
            const from = pipe.stages.find((s) => s.id === lead.status) || { id: lead.status || "new_enquiry", label: lead.status || "New Enquiry" };
            if (from.id === to.id) return { result: { ok: true, note: `Already in "${to.label}".` }, label: `${lead.name} is already in ${to.label}` };
            const undo = new UndoRecorder();
            await moveLeadStage({ leadId: lead.id, lead, fromStage: from, toStage: to, pipelineId: pipe.id, reason: input.reason, actor, undo });
            const label = `Moved ${lead.name}: ${from.label} → ${to.label}`;
            const undoId = await undo.save(actor, sessionId, "move_lead_stage", label);
            return { result: { ok: true, from: from.label, to: to.label, customer_messaged: false }, label, undoId };
        },
    },
    {
        kind: "write",
        roles: CRM_WRITE_ROLES,
        definition: {
            name: "set_follow_up",
            description: "Set the next follow-up date/time on a lead.",
            input_schema: obj(
                {
                    lead_id: { type: "string" },
                    datetime: { type: "string", description: "ISO 8601 with IST offset, e.g. 2026-12-19T11:00:00+05:30" },
                    note: { type: "string", description: "What to follow up about." },
                },
                ["lead_id", "datetime"]
            ),
        },
        describe: () => "Setting follow-up",
        async run(input, { actor, sessionId }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const when = parseWhen(input.datetime);
            if (!when) return { result: { error: "Could not read that date/time. Use ISO 8601 with +05:30." }, isError: true, label: "Bad date" };
            const undo = new UndoRecorder();
            await setLeadFollowUp({ leadId: lead.id, when, note: input.note, actor, undo });
            const label = `Follow-up for ${lead.name}: ${fmtDate(when.getTime())}`;
            const undoId = await undo.save(actor, sessionId, "set_follow_up", label);
            return { result: { ok: true, follow_up: fmtDate(when.getTime()) }, label, undoId };
        },
    },
    {
        kind: "write",
        definition: {
            name: "add_lead_note",
            description: "Add a note to a lead's notes.",
            input_schema: obj({ lead_id: { type: "string" }, note: { type: "string" } }, ["lead_id", "note"]),
        },
        describe: () => "Adding note",
        async run(input, { actor, sessionId }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            if (!String(input.note || "").trim()) return { result: { error: "Note is empty." }, isError: true, label: "Empty note" };
            const undo = new UndoRecorder();
            await addLeadNote({ leadId: lead.id, lead, content: input.note, actor, undo });
            const label = `Added note to ${lead.name}`;
            const undoId = await undo.save(actor, sessionId, "add_lead_note", label);
            return { result: { ok: true }, label, undoId };
        },
    },
    {
        kind: "write",
        roles: ["admin"],
        definition: {
            name: "assign_lead",
            description: "Assign a lead to a team member (admins only).",
            input_schema: obj({ lead_id: { type: "string" }, team_member: { type: "string", description: "Team member name." } }, ["lead_id", "team_member"]),
        },
        describe: (i) => `Assigning lead to ${i.team_member}`,
        async run(input, { actor, sessionId }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const users = (await db.collection("users").get()).docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((u) => u.is_active !== false);
            const want = norm(input.team_member);
            const matches = users.filter((u) => norm(u.name) === want);
            const candidates = matches.length ? matches : users.filter((u) => norm(u.name).includes(want));
            if (candidates.length !== 1) {
                return {
                    result: { error: candidates.length ? "Several team members match." : "No team member with that name.", options: candidates.slice(0, 6).map((u) => u.name) },
                    isError: true,
                    label: "Team member not found",
                };
            }
            const member = candidates[0]!;
            const undo = new UndoRecorder();
            const ref = db.collection("leads").doc(lead.id);
            await undo.capture(ref);
            await ref.update({
                owner_id: member.id,
                ownerId: member.id,
                sales_person: member.name,
                assigned_at: FieldValue.serverTimestamp(),
                updated_at: FieldValue.serverTimestamp(),
            });
            const label = `Assigned ${lead.name} to ${member.name}`;
            const undoId = await undo.save(actor, sessionId, "assign_lead", label);
            return { result: { ok: true, assigned_to: member.name }, label, undoId };
        },
    },
    {
        kind: "write",
        roles: CRM_CREATE_ROLES,
        definition: {
            name: "add_customer",
            description: "Add a customer to the customer library. Search first to avoid duplicates.",
            input_schema: obj(
                {
                    name: { type: "string" },
                    phone: { type: "string" },
                    email: { type: "string" },
                    gst_number: { type: "string" },
                    address: { type: "string" },
                },
                ["name"]
            ),
        },
        describe: (i) => `Adding customer ${i.name}`,
        async run(input, { actor, sessionId }) {
            const undo = new UndoRecorder();
            const ref = db.collection("customers").doc();
            undo.markCreated(ref);
            await ref.set({
                name: String(input.name).trim(),
                phone: String(input.phone || "").trim(),
                email: String(input.email || "").trim(),
                gst_number: String(input.gst_number || "").trim(),
                billing_address: String(input.address || "").trim(),
                type: "individual",
                source: "ai_agent",
                created_at: FieldValue.serverTimestamp(),
            });
            const label = `Added customer ${input.name}`;
            const undoId = await undo.save(actor, sessionId, "add_customer", label);
            return { result: { ok: true, customer_id: ref.id }, label, undoId };
        },
    },

    // ---------------------------------------------------------------- RISKY (approval first)
    {
        kind: "risky",
        roles: MONEY_ROLES,
        definition: {
            name: "mark_invoice_paid",
            description: "Record a payment against an invoice. Without amount, marks the full balance paid.",
            input_schema: obj(
                {
                    invoice_number: { type: "string" },
                    amount: { type: "number", description: "Amount received in rupees. Omit for full balance." },
                    method: { type: "string", enum: ["Cash", "UPI", "Bank Transfer", "Cheque", "Card"] },
                },
                ["invoice_number", "method"]
            ),
        },
        describe: (i) => `Recording payment on invoice ${i.invoice_number}`,
        async preview(input) {
            const found = await findInvoice(input.invoice_number);
            if ("error" in found) return { ok: false, summary: found.error };
            const inv = found.invoice;
            const total = Number(inv.grand_total) || 0;
            const balance = Number(inv.balance_amount ?? (inv.payment_status === "paid" ? 0 : total)) || 0;
            if (balance <= 0) return { ok: false, summary: `Invoice ${inv.number} is already fully paid.` };
            const amount = Math.min(Number(input.amount) || balance, balance);
            return {
                ok: true,
                summary: `Record ${rupees(amount)} by ${input.method} on invoice ${inv.number}${inv.customer_name ? ` (${inv.customer_name})` : ""}. Balance ${rupees(balance)} → ${rupees(balance - amount)}.`,
            };
        },
        async run(input, { actor, sessionId }) {
            const found = await findInvoice(input.invoice_number);
            if ("error" in found) return { result: { error: found.error }, isError: true, label: "Invoice not found" };
            const inv = found.invoice;
            const total = Number(inv.grand_total) || 0;
            const balance = Number(inv.balance_amount ?? (inv.payment_status === "paid" ? 0 : total)) || 0;
            if (balance <= 0) return { result: { error: "Already fully paid." }, isError: true, label: "Already paid" };
            const amount = Math.min(Number(input.amount) || balance, balance);
            const newBalance = Math.round((balance - amount) * 100) / 100;
            const bankPaid = Number(inv.reconciled_bank_amount) || 0;
            const newPaid = Math.round((total - newBalance) * 100) / 100;
            const undo = new UndoRecorder();
            const ref = db.collection("invoices").doc(inv.id);
            await undo.capture(ref);
            await ref.update({
                manual_paid_amount: Math.max(0, newPaid - bankPaid),
                paid_amount: newPaid,
                balance_amount: newBalance,
                payment_status: newBalance <= 0 ? "paid" : "partial",
                updated_at: FieldValue.serverTimestamp(),
            });
            const payRef = db.collection("payments").doc();
            undo.markCreated(payRef);
            await payRef.set({
                document_id: inv.id,
                document_type: "invoice",
                document_number: inv.number,
                amount,
                payment_method: input.method,
                date: Timestamp.now(),
                status: "completed",
                recorded_by: actor.uid,
                source: "ai_agent",
            });
            const label = `Recorded ${rupees(amount)} (${input.method}) on ${inv.number}`;
            const undoId = await undo.save(actor, sessionId, "mark_invoice_paid", label);
            return { result: { ok: true, amount, new_balance: newBalance, payment_status: newBalance <= 0 ? "paid" : "partial" }, label, undoId };
        },
    },
    {
        kind: "risky",
        definition: {
            name: "record_expense",
            description: "Record a business expense (as on the Expense page).",
            input_schema: obj(
                {
                    amount: { type: "number", description: "Amount paid in rupees." },
                    purpose: { type: "string", description: "What it was for." },
                    member: { type: "string", description: "Who paid / requested. Defaults to the current user." },
                    payment_mode: { type: "string", enum: ["UPI", "Cash", "Bank Transfer", "Card", "Cheque"] },
                    bill_no: { type: "string" },
                    date: { type: "string", description: "YYYY-MM-DD, defaults to today." },
                },
                ["amount", "purpose"]
            ),
        },
        describe: (i) => `Recording expense ${rupees(i.amount)}`,
        async preview(input, { actor }) {
            if (!(Number(input.amount) > 0)) return { ok: false, summary: "Expense amount must be more than zero." };
            return { ok: true, summary: `Record expense ${rupees(input.amount)} for "${input.purpose}" (${input.payment_mode || "UPI"}, ${input.member || actor.name}, ${input.date || "today"}).` };
        },
        async run(input, { actor, sessionId }) {
            const amount = Number(input.amount) || 0;
            if (amount <= 0) return { result: { error: "Amount must be more than zero." }, isError: true, label: "Bad amount" };
            const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
            const undo = new UndoRecorder();
            const ref = db.collection("expenses").doc();
            undo.markCreated(ref);
            await ref.set({
                date: /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || "")) ? input.date : today,
                member: input.member || actor.name,
                purpose: String(input.purpose).trim(),
                requested: amount,
                paid: amount,
                taxStatus: "Non-GST",
                gstPercent: 18,
                gstAmount: 0,
                nonGstAmount: amount,
                paymentMode: input.payment_mode || "UPI",
                billNo: input.bill_no || "",
                notes: "Added via Bill Pro AI",
                status: "approved",
                created_by: actor.uid,
                created_at: FieldValue.serverTimestamp(),
                updated_at: FieldValue.serverTimestamp(),
            });
            const label = `Recorded expense ${rupees(amount)} — ${input.purpose}`;
            const undoId = await undo.save(actor, sessionId, "record_expense", label);
            return { result: { ok: true }, label, undoId };
        },
    },
    {
        kind: "risky",
        roles: STOCK_ROLES,
        definition: {
            name: "update_stock",
            description: "Add to or remove from a product's stock. Use search_products first to get product_id.",
            input_schema: obj(
                {
                    product_id: { type: "string" },
                    change: { type: "integer", description: "Positive to add stock, negative to remove." },
                },
                ["product_id", "change"]
            ),
        },
        describe: (i) => `Changing stock by ${i.change}`,
        async preview(input) {
            const snap = await db.collection("products").doc(String(input.product_id)).get();
            if (!snap.exists) return { ok: false, summary: "Product not found. Use search_products first." };
            const p = snap.data() as any;
            const cur = Number(p.stockQuantity) || 0;
            return { ok: true, summary: `Change stock of ${p.name} by ${input.change > 0 ? "+" : ""}${input.change}: ${cur} → ${cur + Number(input.change)}.` };
        },
        async run(input, { actor, sessionId }) {
            const ref = db.collection("products").doc(String(input.product_id));
            const snap = await ref.get();
            if (!snap.exists) return { result: { error: "Product not found." }, isError: true, label: "Product not found" };
            const p = snap.data() as any;
            const next = (Number(p.stockQuantity) || 0) + (Number(input.change) || 0);
            const undo = new UndoRecorder();
            await undo.capture(ref);
            await ref.update({ stockQuantity: next });
            const label = `Stock of ${p.name} is now ${next}`;
            const undoId = await undo.save(actor, sessionId, "update_stock", label);
            return { result: { ok: true, stock: next }, label, undoId };
        },
    },

    // ---------------------------------------------------------------- UI (browser opens it)
    {
        kind: "ui",
        definition: {
            name: "open_page",
            description: "Open a Bill Pro screen for the user after your reply.",
            input_schema: obj(
                {
                    page: {
                        type: "string",
                        enum: ["dashboard", "pipeline", "leads", "new_lead", "invoices", "new_invoice", "quotations", "new_quotation", "customers", "products", "expenses", "reports", "settings", "cash_memos", "proforma_invoices"],
                    },
                },
                ["page"]
            ),
        },
        describe: (i) => `Opening ${String(i.page).replace(/_/g, " ")}`,
        async run(input) {
            const paths: Record<string, string> = {
                dashboard: "/dashboard",
                pipeline: "/pipeline",
                leads: "/leads",
                new_lead: "/leads/new",
                invoices: "/invoices",
                new_invoice: "/invoices/new",
                quotations: "/quotations",
                new_quotation: "/quotations/new",
                customers: "/library/customers",
                products: "/library/products",
                expenses: "/expense",
                reports: "/reports",
                settings: "/settings",
                cash_memos: "/cash-memos",
                proforma_invoices: "/proforma-invoices",
            };
            const path = paths[input.page] || "/dashboard";
            const label = `Open ${String(input.page).replace(/_/g, " ")}`;
            return { result: { ok: true, note: "The screen opens when you finish your reply." }, label, uiAction: { type: "navigate", path, label } };
        },
    },
    {
        kind: "ui",
        definition: {
            name: "open_lead",
            description: "Open a lead's detail page for the user after your reply.",
            input_schema: obj({ lead_id: { type: "string" } }, ["lead_id"]),
        },
        describe: () => "Opening lead",
        async run(input, { actor }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const label = `Open ${lead.name}`;
            return { result: { ok: true }, label, uiAction: { type: "navigate", path: `/leads/${lead.id}`, label } };
        },
    },
    {
        kind: "ui",
        definition: {
            name: "operate_screen",
            description:
                "Use the controls on the user's current screen while they watch: press a button, tick/untick a box, switch something on/off, pick an option, type into a field. Use the refs from the 'Controls on screen' list in the latest context note; copy each control's label too. Steps run in order after your reply. Buttons marked [needs OK] (saving, sending, deleting, paying) automatically ask the user to approve first — never say something is saved or sent before they approve. A pointer and bubble show the user each step. Use action \"point\" to show the user where something is or what to press next without touching it (e.g. when they ask 'where do I…' or 'how do I…').",
            input_schema: obj(
                {
                    steps: {
                        type: "array",
                        description: "What to do, in order.",
                        items: obj(
                            {
                                ref: { type: "string", description: "The control's ref from the list." },
                                label: { type: "string", description: "The control's label, as listed." },
                                action: { type: "string", enum: ["click", "check", "uncheck", "toggle", "select", "type", "point"] },
                                value: { type: "string", description: "Option to choose (select), text to enter (type), or what to tell the user (point)." },
                                say: { type: "string", description: "Short bubble shown on screen while doing it, in the user's language, e.g. \"Non-GST செலக்ட் பண்றேன்\"." },
                            },
                            ["ref", "label", "action"]
                        ),
                    },
                },
                ["steps"]
            ),
        },
        describe: (i) => `Using the screen: ${((i?.steps || []) as ScreenStepInput[]).map((s) => describeScreenStep(s, undefined)).join(", ")}`,
        async isRiskyFor(input, ctx) {
            return ((input?.steps || []) as ScreenStepInput[]).some((s) => screenStepNeedsOk(s, ctx.screen));
        },
        async preview(input, ctx) {
            const steps = (input?.steps || []) as ScreenStepInput[];
            if (!steps.length) return { ok: false, summary: "No steps given." };
            const text = steps.map((s) => describeScreenStep(s, ctx.screen)).join(", then ");
            return { ok: true, summary: `On this screen: ${text.charAt(0).toUpperCase()}${text.slice(1)}.` };
        },
        async run(input, ctx) {
            const steps = ((input?.steps || []) as ScreenStepInput[]).filter((s) => s && s.ref);
            if (!steps.length) return { result: { error: "No steps given." }, isError: true, label: "Nothing to do on screen" };
            if (ctx.screen?.length) {
                const unknown = steps.filter((s) => !ctx.screen!.some((c) => c.ref === s.ref));
                if (unknown.length) {
                    return {
                        result: { error: `Not on screen: ${unknown.map((s) => s.label || s.ref).join(", ")}. Use refs from the latest Controls on screen list, or ask the user.` },
                        isError: true,
                        label: "Control not found on screen",
                    };
                }
                const disabled = steps.filter((s) => ctx.screen!.find((c) => c.ref === s.ref)?.disabled);
                if (disabled.length) {
                    return { result: { error: `Disabled right now: ${disabled.map((s) => s.label || s.ref).join(", ")}.` }, isError: true, label: "Control is disabled" };
                }
            }
            const text = steps.map((s) => describeScreenStep(s, ctx.screen)).join(", then ");
            const label = `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
            return {
                result: { ok: true, note: "These steps run on screen right after your reply. Say what you did in one short line." },
                label,
                uiAction: { type: "operate_screen", path: "", state: { steps, approved: Boolean(ctx.approved) }, label },
            };
        },
    },
    {
        kind: "ui",
        definition: {
            name: "fill_lead_form",
            description:
                "Open the Add Lead screen and fill its fields on screen while the user watches; they check it and press Save. Use this whenever the user gives details of a new lead or enquiry (by voice or text). Send only details the user actually gave. Search first if they might already be a lead.",
            input_schema: obj(
                {
                    name: { type: "string", description: "Customer / contact name." },
                    company: { type: "string" },
                    phone: { type: "string" },
                    email: { type: "string" },
                    quantity: { type: "integer", description: "Number of pieces." },
                    value: { type: "number", description: "Estimated order value in rupees." },
                    event_name: { type: "string" },
                    event_date: { type: "string", description: "YYYY-MM-DD" },
                    delivery_date: { type: "string", description: "YYYY-MM-DD" },
                    trophy_size: { type: "string", description: "Trophy size / material / specs." },
                    location: { type: "string", description: "Delivery city." },
                    design_notes: { type: "string", description: "Engraving text or design notes." },
                    requirement: { type: "string", description: "Anything else they asked for." },
                },
                []
            ),
        },
        describe: (i) => `Filling the new lead form${i.name ? ` for ${i.name}` : ""}`,
        async run(input) {
            const fields: Record<string, string> = {};
            for (const [k, v] of Object.entries(input || {})) {
                if (v !== undefined && v !== null && String(v).trim() !== "") fields[k] = String(v).trim();
            }
            if (!fields.name && !fields.phone && !fields.email) {
                return { result: { error: "Need at least a name, phone or email. Ask the user." }, isError: true, label: "Lead details missing" };
            }
            const label = `Fill new lead form${fields.name ? ` for ${fields.name}` : ""}`;
            return {
                result: { ok: true, note: "The Add Lead form opens and fills on screen when you finish your reply. It is NOT saved until the user presses Create Customer Lead — say so." },
                label,
                uiAction: { type: "fill_form", path: "/leads/new", state: { form: "lead", fields }, label },
            };
        },
    },
    {
        kind: "ui",
        definition: {
            name: "prefill_document",
            description: "Open a new invoice or quotation form pre-filled with customer and items. The user reviews and saves it.",
            input_schema: obj(
                {
                    document_type: { type: "string", enum: ["invoice", "quotation"] },
                    customer_name: { type: "string" },
                    items: {
                        type: "array",
                        items: obj(
                            {
                                description: { type: "string" },
                                quantity: { type: "number" },
                                rate: { type: "number", description: "Price per piece in rupees." },
                            },
                            ["description", "quantity"]
                        ),
                    },
                },
                ["document_type", "customer_name", "items"]
            ),
        },
        describe: (i) => `Preparing ${i.document_type} for ${i.customer_name}`,
        async run(input) {
            const path = input.document_type === "invoice" ? "/invoices/new" : "/quotations/new";
            const prefillData = {
                customerSearch: input.customer_name,
                customerName: input.customer_name,
                items: (input.items || []).map((it: any) => ({
                    productSearch: it.description,
                    description: it.description,
                    quantity: Number(it.quantity) || 1,
                    rate: Number(it.rate) || 0,
                    price: Number(it.rate) || 0,
                })),
            };
            const label = `Open new ${input.document_type} for ${input.customer_name}`;
            return {
                result: { ok: true, note: "The form opens pre-filled when you finish your reply; the user checks and saves it." },
                label,
                uiAction: { type: "prefill_document", path, state: { prefillData }, label },
            };
        },
    },
    {
        kind: "ui",
        definition: {
            name: "draft_whatsapp_message",
            description: "Draft a WhatsApp message to a lead. Opens the lead's chat with the text filled in; the user presses Send. You never send messages yourself.",
            input_schema: obj({ lead_id: { type: "string" }, message: { type: "string" } }, ["lead_id", "message"]),
        },
        describe: () => "Drafting WhatsApp message",
        async run(input, { actor }) {
            const lead = await getVisibleLead(input.lead_id, actor);
            if (!lead) return LEAD_NOT_FOUND;
            const label = `Draft WhatsApp to ${lead.name}`;
            return {
                result: { ok: true, note: "Draft ready; the user will review and send it." },
                label,
                uiAction: { type: "draft_whatsapp", path: `/leads/${lead.id}`, state: { draftWhatsApp: String(input.message), leadPhone: lead.phone || "" }, label },
            };
        },
    },
];

async function findInvoice(numberQuery: unknown): Promise<{ invoice: Record<string, any> & { id: string } } | { error: string }> {
    const q = norm(numberQuery);
    if (!q) return { error: "Which invoice number?" };
    const snap = await db.collection("invoices").get();
    const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const exact = all.filter((i) => norm(i.number) === q);
    const matches = exact.length ? exact : all.filter((i) => norm(i.number).endsWith(q) || norm(i.number).includes(q));
    if (matches.length === 1) return { invoice: matches[0]! };
    if (matches.length === 0) return { error: `No invoice matches "${numberQuery}".` };
    return { error: `Several invoices match "${numberQuery}": ${matches.slice(0, 5).map((m) => m.number).join(", ")}. Ask which one.` };
}

tools.push(...OPS_TOOLS, ...EXTRA_TOOLS);

export const AGENT_TOOLS: AgentTool[] = tools;
export const TOOL_BY_NAME = new Map(tools.map((t) => [t.definition.name, t]));

/**
 * Tool definitions for the API, in a fixed order (keeps the prompt cache stable).
 * Not `strict`: strict mode caps the number of tools and optional parameters, and this set
 * exceeds it. Each tool validates its own input instead.
 */
export function apiToolDefinitions(): Anthropic.Tool[] {
    return tools.filter((t) => !t.engineOnly).map((t) => t.definition);
}

export function roleAllowed(tool: AgentTool, role: string): boolean {
    return !tool.roles || tool.roles.includes(role);
}
