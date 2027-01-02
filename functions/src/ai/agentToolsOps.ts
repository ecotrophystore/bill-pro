/**
 * Tools for the step agents (production, purchase, accounts, HR, marketing).
 *
 * Read tools look things up. Draft tools write a *draft* that a person approves on its own
 * screen; none of them saves a final PO, post, salary sheet or job change by itself.
 * create_task and raise_andon only hand work to another agent or alert a person inside Bill Pro.
 *
 * These are "engine only": the step-agent engine uses them; the chat assistant's tool list
 * is unchanged (see apiToolDefinitions in agentTools.ts).
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
import { UndoRecorder } from "./leadWrites.js";
import type { AgentTool, ToolOutcome } from "./agentTools.js";
import { computeQuote, emptyRateCard, type RateCard } from "../pricing/engine.js";

const TZ = "Asia/Kolkata";
const PEOPLE_ROLES = ["admin", "hr"];
const OPS_ROLES = ["admin", "production", "accounts", "sales", "design"];
const BUY_ROLES = ["admin", "accounts", "production"];
const MONEY_ROLES = ["admin", "accounts"];
const MARKETING_ROLES = ["admin", "marketing"];

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const clampInt = (v: unknown, def: number, min: number, max: number) => Math.min(Math.max(Math.floor(Number(v) || def), min), max);
const str = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max);

function toMs(v: any): number {
    if (!v) return 0;
    if (typeof v.toMillis === "function") return v.toMillis();
    if (typeof v.seconds === "number") return v.seconds * 1000;
    if (v instanceof Date) return v.getTime();
    if (typeof v === "number") return v;
    const parsed = Date.parse(String(v));
    return isNaN(parsed) ? 0 : parsed;
}
const fmtDay = (ms: number) => (ms ? new Date(ms).toLocaleDateString("en-IN", { timeZone: TZ, dateStyle: "medium" }) : null);
const istDate = (ms: number) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);

function obj(properties: Record<string, unknown>, required: string[] = []) {
    return { type: "object" as const, properties, required, additionalProperties: false };
}

const fail = (msg: string): ToolOutcome => ({ result: { error: msg }, isError: true, label: msg });

type Row = Record<string, any> & { id: string };
async function all(collection: string): Promise<Row[]> {
    const snap = await db.collection(collection).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
}

/** A lead counts as a production job once it has a production status, stage or steps. */
function isJob(l: Row): boolean {
    return Boolean(l.production_status || l.production_stage_id || (Array.isArray(l.production_batch_stages) && l.production_batch_stages.length) || l.pipeline_id === "production_pipeline");
}

function jobDue(l: Row): number {
    return toMs(l.production_deadline || l.delivery_date || l.event_date);
}

function jobSummary(l: Row) {
    const steps: Array<{ id: string; name: string }> = Array.isArray(l.production_batch_stages) ? l.production_batch_stages : [];
    const cur = steps.find((s) => s.id === l.production_current_step_id);
    return {
        job_id: l.id,
        name: l.company || l.organization || l.name || "Order",
        quantity: Number(l.required_quantity) || null,
        material: l.material || l.trophy_materials_used || null,
        production_status: l.production_status || "pending",
        current_step: cur?.name || null,
        progress_pct: Number(l.production_overall_progress) || 0,
        due: fmtDay(jobDue(l)),
        production_person: l.production_person || null,
        materials_stock_status: l.materials_stock_status || null,
        done: Boolean(l.production_all_done_at) || l.production_status === "dispatched",
    };
}

async function loadRateCard(): Promise<RateCard> {
    const s = await db.collection("pricing").doc("rate_card").get();
    return s.exists ? { ...emptyRateCard(), ...(s.data() as Partial<RateCard>) } : emptyRateCard();
}

async function agentDraft(collection: string, data: Record<string, unknown>, actor: { uid: string; name: string }, sessionId: string, tool: string, label: string): Promise<ToolOutcome> {
    const ref = db.collection(collection).doc();
    const undo = new UndoRecorder();
    undo.markCreated(ref);
    await ref.set({
        ...data,
        status: "draft",
        needs_approval: true,
        drafted_by_agent: actor.name,
        agent_task_id: sessionId,
        created_by: actor.uid,
        created_at: FieldValue.serverTimestamp(),
    });
    const undoId = await undo.save(actor as any, sessionId, tool, label);
    return { result: { ok: true, draft_id: ref.id, note: "Saved as a draft. A person reviews and approves it; nothing is final yet." }, label, undoId };
}

const TEAMS = ["sales", "marketing", "design", "production", "purchase", "accounts", "hr"];

export const OPS_TOOLS: AgentTool[] = [
    // ---------------------------------------------------------------- READ
    {
        kind: "read",
        engineOnly: true,
        roles: OPS_ROLES,
        definition: {
            name: "search_jobs",
            description: "Find production jobs (orders in production): name, quantity, material, status, current step, progress and due date. Filter by text, status, or jobs due within N days.",
            input_schema: obj({
                query: { type: "string", description: "Customer, company or event. Optional." },
                status: { type: "string", enum: ["pending", "in_production", "qc_passed", "qc_failed", "packed", "dispatched", "open", "any"] },
                due_within_days: { type: "integer" },
                limit: { type: "integer" },
            }),
        },
        describe: (i) => `Looking up production jobs${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const q = norm(input.query);
            let rows = (await all("leads")).filter((l) => l.review_status !== "pending" && isJob(l));
            if (q) rows = rows.filter((l) => [l.name, l.company, l.organization, l.event_name].some((f) => norm(f).includes(q)));
            const st = String(input.status || "open");
            if (st === "open") rows = rows.filter((l) => !l.production_all_done_at && l.production_status !== "dispatched" && l.leadStatus !== "lost");
            else if (st !== "any") rows = rows.filter((l) => (l.production_status || "pending") === st);
            if (input.due_within_days !== undefined) {
                const until = Date.now() + clampInt(input.due_within_days, 7, 0, 365) * 86400_000;
                rows = rows.filter((l) => jobDue(l) && jobDue(l) <= until);
            }
            rows.sort((a, b) => (jobDue(a) || Infinity) - (jobDue(b) || Infinity));
            const limit = clampInt(input.limit, 15, 1, 40);
            return { result: { total_matches: rows.length, jobs: rows.slice(0, limit).map(jobSummary) }, label: `Found ${rows.length} job${rows.length === 1 ? "" : "s"}` };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        definition: {
            name: "search_stock",
            description: "Stock on hand for products and materials. Filter by name/SKU, or only items at or below their reorder level (low_only).",
            input_schema: obj({ query: { type: "string" }, low_only: { type: "boolean" }, limit: { type: "integer" } }),
        },
        describe: (i) => (i.low_only ? "Checking low stock" : `Checking stock${i.query ? ` of "${i.query}"` : ""}`),
        async run(input) {
            const q = norm(input.query);
            let rows = await all("products");
            if (q) rows = rows.filter((p) => norm(p.name).includes(q) || norm(p.sku) === q || norm(p.category).includes(q));
            const level = (p: Row) => Number(p.reorder_level ?? p.min_stock ?? p.minStock ?? 0) || 0;
            if (input.low_only) rows = rows.filter((p) => (Number(p.stockQuantity) || 0) <= level(p));
            const limit = clampInt(input.limit, 20, 1, 50);
            return {
                result: {
                    total_matches: rows.length,
                    items: rows.slice(0, limit).map((p) => ({ product_id: p.id, name: p.name, sku: p.sku || null, category: p.category || null, stock: Number(p.stockQuantity) || 0, reorder_level: level(p) || null, unit: p.unit || null })),
                },
                label: `Checked ${Math.min(rows.length, limit)} stock item${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: BUY_ROLES,
        definition: {
            name: "search_vendors",
            description: "Find vendors by name or category, with status (verified, basic, blocked…) and contact person. No bank details.",
            input_schema: obj({ query: { type: "string" }, verified_only: { type: "boolean" } }),
        },
        describe: (i) => `Looking up vendors${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const q = norm(input.query);
            let rows = await all("vendors");
            if (q) rows = rows.filter((v) => [v.name, v.trade_name, v.legal_name, v.category].some((f) => norm(f).includes(q)));
            if (input.verified_only) rows = rows.filter((v) => v.status === "verified");
            rows = rows.filter((v) => v.status !== "blocked" || input.verified_only === false);
            return {
                result: { vendors: rows.slice(0, 20).map((v) => ({ vendor_id: v.id, name: v.trade_name || v.name, category: v.category || null, status: v.status || "basic", contact_person: v.contact_person || null, msme: Boolean(v.msme_number) })) },
                label: `Found ${Math.min(rows.length, 20)} vendor${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: BUY_ROLES,
        definition: {
            name: "search_purchases",
            description: "Find purchase bills: vendor, bill number, date, total, status and item lines with unit prices. Filter by vendor or item text and by the last N days.",
            input_schema: obj({ query: { type: "string", description: "Vendor or item name. Optional." }, days: { type: "integer" }, status: { type: "string" }, limit: { type: "integer" } }),
        },
        describe: (i) => `Looking up purchases${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const q = norm(input.query);
            let rows = await all("purchases");
            const when = (p: Row) => toMs(p.date || p.invoice?.invoice_date || p.createdAt);
            if (q) rows = rows.filter((p) => norm(p.vendor?.name).includes(q) || (Array.isArray(p.items) && p.items.some((it: any) => norm(it.itemName).includes(q))));
            if (input.days !== undefined) {
                const from = Date.now() - clampInt(input.days, 30, 1, 730) * 86400_000;
                rows = rows.filter((p) => when(p) >= from);
            }
            if (input.status) rows = rows.filter((p) => norm(p.status) === norm(input.status));
            rows.sort((a, b) => when(b) - when(a));
            const limit = clampInt(input.limit, 10, 1, 30);
            return {
                result: {
                    total_matches: rows.length,
                    purchases: rows.slice(0, limit).map((p) => ({
                        purchase_id: p.id,
                        vendor: p.vendor?.name || null,
                        bill_number: p.invoice?.invoice_number || p.reference || null,
                        date: fmtDay(when(p)),
                        total: Number(p.grandTotal ?? p.amount) || 0,
                        tax: Number(p.taxAmount) || 0,
                        status: p.status || null,
                        items: (Array.isArray(p.items) ? p.items : []).slice(0, 12).map((it: any) => ({ item: it.itemName, qty: Number(it.quantity) || 0, unit_price: Number(it.unitPrice) || 0 })),
                    })),
                },
                label: `Found ${rows.length} purchase${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: MONEY_ROLES,
        definition: {
            name: "search_expenses",
            description: "Find expenses by purpose or member, in the last N days. Flags same-amount, same-day duplicates.",
            input_schema: obj({ query: { type: "string" }, days: { type: "integer" }, limit: { type: "integer" } }),
        },
        describe: (i) => `Looking up expenses${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const q = norm(input.query);
            let rows = await all("expenses");
            if (q) rows = rows.filter((e) => norm(e.purpose).includes(q) || norm(e.member).includes(q) || norm(e.notes).includes(q));
            const from = Date.now() - clampInt(input.days, 30, 1, 730) * 86400_000;
            rows = rows.filter((e) => toMs(e.date || e.created_at) >= from);
            rows.sort((a, b) => toMs(b.date || b.created_at) - toMs(a.date || a.created_at));
            const seen = new Map<string, number>();
            rows.forEach((e) => { const k = `${String(e.date)}|${Number(e.paid ?? e.amount) || 0}`; seen.set(k, (seen.get(k) || 0) + 1); });
            const limit = clampInt(input.limit, 20, 1, 50);
            return {
                result: {
                    total_matches: rows.length,
                    expenses: rows.slice(0, limit).map((e) => {
                        const amt = Number(e.paid ?? e.amount) || 0;
                        return { expense_id: e.id, date: String(e.date || "") || fmtDay(toMs(e.created_at)), purpose: e.purpose || null, member: e.member || null, requested: Number(e.requested) || 0, paid: amt, mode: e.payment_mode || null, possible_duplicate: (seen.get(`${String(e.date)}|${amt}`) || 0) > 1 };
                    }),
                },
                label: `Found ${rows.length} expense${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: PEOPLE_ROLES,
        definition: {
            name: "search_attendance",
            description: "Attendance days between two dates (YYYY-MM-DD, India time), optionally for one person (uid). Lists each person's present / late / absent counts and the days with no record.",
            input_schema: obj({ from: { type: "string" }, to: { type: "string" }, uid: { type: "string" } }),
        },
        describe: () => "Reading attendance",
        async run(input) {
            const today = istDate(Date.now());
            const from = /^\d{4}-\d{2}-\d{2}$/.test(String(input.from)) ? String(input.from) : today;
            const to = /^\d{4}-\d{2}-\d{2}$/.test(String(input.to)) ? String(input.to) : from;
            let q: FirebaseFirestore.Query = db.collection("attendance").where("date", ">=", from).where("date", "<=", to);
            const snap = await q.get();
            let days = snap.docs.map((d) => d.data() as any);
            if (input.uid) days = days.filter((d) => d.uid === input.uid);
            const users = (await all("users")).filter((u) => u.is_active !== false && u.access_status !== "removed" && (!input.uid || u.id === input.uid));
            const people = users.map((u) => {
                const mine = days.filter((d) => d.uid === u.id);
                const count = (s: string) => mine.filter((d) => d.status === s).length;
                return { uid: u.id, name: u.name || null, present: count("present"), late: count("late"), half_day: count("half_day"), absent: count("absent"), on_leave: count("leave"), days_recorded: mine.length };
            });
            return { result: { from, to, people: people.slice(0, 60) }, label: `Read attendance ${from}${to !== from ? ` to ${to}` : ""}` };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: PEOPLE_ROLES,
        definition: {
            name: "search_leave",
            description: "Leave requests: who, dates, kind, reason and status. Filter by status or person.",
            input_schema: obj({ status: { type: "string", enum: ["pending", "approved", "rejected", "any"] }, uid: { type: "string" }, limit: { type: "integer" } }),
        },
        describe: () => "Reading leave requests",
        async run(input) {
            let rows = await all("leave_requests");
            if (input.status && input.status !== "any") rows = rows.filter((l) => l.status === input.status);
            if (input.uid) rows = rows.filter((l) => l.uid === input.uid);
            rows.sort((a, b) => String(b.from).localeCompare(String(a.from)));
            const limit = clampInt(input.limit, 20, 1, 50);
            return {
                result: { total_matches: rows.length, leave: rows.slice(0, limit).map((l) => ({ leave_id: l.id, uid: l.uid, name: l.name || null, from: l.from, to: l.to, kind: l.kind, half_day: Boolean(l.half_day), reason: l.reason || null, status: l.status })) },
                label: `Found ${rows.length} leave request${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: PEOPLE_ROLES,
        definition: {
            name: "search_users",
            description: "Team members: name, role, department, designation, work type, join date, access status and which profile details are missing.",
            input_schema: obj({ query: { type: "string" }, access_status: { type: "string", enum: ["new", "pending", "approved", "declined", "removed", "any"] } }),
        },
        describe: (i) => `Looking up team members${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const q = norm(input.query);
            let rows = await all("users");
            if (q) rows = rows.filter((u) => [u.name, u.email, u.department, u.designation, u.role].some((f) => norm(f).includes(q)));
            if (input.access_status && input.access_status !== "any") rows = rows.filter((u) => (u.access_status || "approved") === input.access_status);
            const need = ["phone", "department", "designation", "joined_date", "work_type"];
            return {
                result: {
                    users: rows.slice(0, 40).map((u) => ({
                        uid: u.id, name: u.name || null, role: u.role || null, department: u.department || null, designation: u.designation || null,
                        work_type: u.work_type || null, joined: u.joined_date || null, active: u.is_active !== false, access_status: u.access_status || "approved",
                        missing: need.filter((k) => !u[k]),
                    })),
                },
                label: `Found ${Math.min(rows.length, 40)} team member${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        definition: {
            name: "check_capacity",
            description: "Can production deliver by a date? Counts the open jobs and pieces due on or before that date and compares them with daily capacity (system_config/production_capacity.pieces_per_day, when set).",
            input_schema: obj({ date: { type: "string", description: "Delivery date YYYY-MM-DD." }, quantity: { type: "integer", description: "Pieces in the new order." } }, ["date"]),
        },
        describe: (i) => `Checking production capacity for ${i.date}`,
        async run(input) {
            const due = Date.parse(`${String(input.date)}T23:59:59+05:30`);
            if (isNaN(due)) return fail("Give the date as YYYY-MM-DD.");
            const now = Date.now();
            const open = (await all("leads")).filter((l) => l.review_status !== "pending" && isJob(l) && !l.production_all_done_at && l.production_status !== "dispatched" && l.leadStatus !== "lost");
            const before = open.filter((l) => jobDue(l) && jobDue(l) <= due);
            const piecesLeft = before.reduce((s, l) => s + Math.round((Number(l.required_quantity) || 0) * (1 - (Number(l.production_overall_progress) || 0) / 100)), 0);
            const cfg = (await db.collection("system_config").doc("production_capacity").get()).data() || {};
            const perDay = Number(cfg.pieces_per_day) || 0;
            const bufferDays = Number(cfg.buffer_days ?? 2) || 0;
            const workDays = Math.max(0, Math.floor((due - now) / 86400_000) - bufferDays);
            const newQty = Math.max(0, Number(input.quantity) || 0);
            const result: Record<string, unknown> = { date: input.date, working_days_before_date: workDays, buffer_days: bufferDays, open_jobs_due_by_then: before.length, pieces_still_to_make: piecesLeft, new_order_pieces: newQty };
            if (perDay > 0) {
                const room = perDay * workDays - piecesLeft;
                result.pieces_per_day = perDay;
                result.room_left = room;
                result.verdict = workDays <= 0 ? "too_soon" : room >= newQty ? "fits" : "tight";
            } else {
                result.verdict = workDays <= 0 ? "too_soon" : "unknown_capacity";
                result.note = "Daily capacity is not set; a Production person confirms the date.";
            }
            return { result, label: `Capacity for ${input.date}: ${String(result.verdict).replace(/_/g, " ")}` };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        definition: {
            name: "price_calculator",
            description: "Price an item from the rate card (quantity slabs, extras, delivery, rush). Call with no item_id to list the rate card items. Shows whether the price needs approval. Never shows cost or margin.",
            input_schema: obj({
                item_id: { type: "string" },
                quantity: { type: "integer" },
                extra_ids: { type: "array", items: { type: "string" } },
                delivery_zone_id: { type: "string" },
                days_to_delivery: { type: "integer" },
                discount_pct: { type: "number" },
            }),
        },
        describe: (i) => (i.item_id ? `Pricing ${i.quantity || ""} × ${i.item_id}` : "Reading the rate card"),
        async run(input) {
            const card = await loadRateCard();
            if (!input.item_id) {
                return {
                    result: {
                        items: card.items.filter((i) => i.active !== false).slice(0, 60).map((i) => ({ item_id: i.id, name: i.name, category: i.category || null, size: i.size || null, base_price: i.basePrice, gst: i.gst })),
                        extras: card.extras.map((e) => ({ extra_id: e.id, name: e.name, price: e.price, per: e.per })),
                        delivery_zones: card.delivery.map((d) => ({ zone_id: d.id, name: d.name, charge: d.charge })),
                        slabs: card.slabs,
                    },
                    label: `Read the rate card (${card.items.length} items)`,
                };
            }
            const q = computeQuote(card, {
                itemId: String(input.item_id),
                quantity: clampInt(input.quantity, 1, 1, 100000),
                extraIds: Array.isArray(input.extra_ids) ? input.extra_ids.map(String).slice(0, 20) : [],
                discountPct: Number(input.discount_pct) || 0,
                ...(input.delivery_zone_id ? { deliveryZoneId: String(input.delivery_zone_id) } : {}),
                ...(input.days_to_delivery !== undefined ? { daysToDelivery: Math.floor(Number(input.days_to_delivery)) } : {}),
            }, { isAdmin: false });
            if (!q.ok) return fail(q.error || "Could not price that item.");
            const safe: Record<string, unknown> = { ...q };
            delete safe.cost;
            delete safe.marginPct;
            delete safe.minMarginPct;
            return { result: safe, label: `Priced: ₹${q.total.toLocaleString("en-IN")} (₹${q.perPiece.toLocaleString("en-IN")}/pc)${q.needsApproval ? ", needs approval" : ""}` };
        },
    },

    // ---------------------------------------------------------------- DRAFTS (a person approves)
    {
        kind: "draft",
        engineOnly: true,
        roles: BUY_ROLES,
        definition: {
            name: "draft_po",
            description: "Draft a purchase order for a vendor. It is saved as a draft; a Purchase person checks and approves it. Nothing is sent to the vendor.",
            input_schema: obj(
                {
                    vendor_id: { type: "string" },
                    vendor_name: { type: "string" },
                    items: { type: "array", items: obj({ item: { type: "string" }, quantity: { type: "number" }, unit_price: { type: "number" }, product_id: { type: "string" } }, ["item", "quantity"]) },
                    needed_by: { type: "string", description: "YYYY-MM-DD" },
                    for_job_id: { type: "string" },
                    reason: { type: "string" },
                },
                ["vendor_name", "items"]
            ),
        },
        describe: (i) => `Drafting a PO for ${i.vendor_name}`,
        async run(input, { actor, sessionId }) {
            const items = (Array.isArray(input.items) ? input.items : []).slice(0, 40).map((it: any) => ({
                item: str(it.item, 120), quantity: Number(it.quantity) || 0, unit_price: Number(it.unit_price) || 0, product_id: it.product_id ? str(it.product_id, 60) : null,
            })).filter((it: any) => it.item && it.quantity > 0);
            if (!items.length) return fail("A PO needs at least one item with a quantity.");
            const total = items.reduce((s: number, it: any) => s + it.quantity * it.unit_price, 0);
            return agentDraft("purchase_order_drafts", {
                vendor_id: input.vendor_id ? str(input.vendor_id, 60) : null, vendor_name: str(input.vendor_name, 120), items, estimated_total: total,
                needed_by: input.needed_by ? str(input.needed_by, 10) : null, for_job_id: input.for_job_id ? str(input.for_job_id, 60) : null, reason: str(input.reason, 500),
            }, actor, sessionId, "draft_po", `PO draft for ${str(input.vendor_name, 60)} (${items.length} item${items.length === 1 ? "" : "s"})`);
        },
    },
    {
        kind: "draft",
        engineOnly: true,
        roles: MARKETING_ROLES,
        definition: {
            name: "draft_post",
            description: "Draft a social post (caption, hashtags, photo brief, suggested time). Saved as a draft; Marketing approves and posts it themselves.",
            input_schema: obj(
                {
                    platform: { type: "string", enum: ["instagram", "facebook", "whatsapp_status", "linkedin", "youtube"] },
                    language: { type: "string", enum: ["tamil", "english", "tanglish"] },
                    caption: { type: "string" },
                    hashtags: { type: "array", items: { type: "string" } },
                    photo_brief: { type: "string" },
                    occasion: { type: "string" },
                    suggested_date: { type: "string", description: "YYYY-MM-DD" },
                    draft_id: { type: "string", description: "Add to an existing draft instead of making a new one." },
                },
                ["caption"]
            ),
        },
        describe: (i) => `Drafting a ${i.language || ""} post`.replace(/\s+/g, " "),
        async run(input, { actor, sessionId }) {
            const data = {
                platform: str(input.platform || "instagram", 30), language: str(input.language || "english", 20), caption: str(input.caption, 3000),
                hashtags: (Array.isArray(input.hashtags) ? input.hashtags : []).slice(0, 30).map((h: unknown) => str(h, 60)),
                photo_brief: str(input.photo_brief, 1000), occasion: str(input.occasion, 120), suggested_date: input.suggested_date ? str(input.suggested_date, 10) : null,
            };
            if (input.draft_id) {
                const ref = db.collection("marketing_post_drafts").doc(str(input.draft_id, 80));
                const snap = await ref.get();
                if (!snap.exists || snap.get("status") !== "draft") return fail("That draft was not found or is no longer a draft.");
                const undo = new UndoRecorder();
                await undo.capture(ref);
                const key = data.language === "tamil" ? "caption_tamil" : "caption_english";
                await ref.update({ [key]: data.caption, ...(data.hashtags.length ? { hashtags: data.hashtags } : {}), updated_at: FieldValue.serverTimestamp() });
                const label = `Added the ${data.language} caption to the post draft`;
                return { result: { ok: true, draft_id: ref.id }, label, undoId: await undo.save(actor, sessionId, "draft_post", label) };
            }
            return agentDraft("marketing_post_drafts", data, actor, sessionId, "draft_post", `Post draft: ${data.caption.slice(0, 50)}`);
        },
    },
    {
        kind: "draft",
        engineOnly: true,
        roles: PEOPLE_ROLES,
        definition: {
            name: "draft_salary_sheet",
            description: "Draft the month's salary day counts (present, late, half days, approved leave) per person from attendance and leave. HR opens the Salary sheet screen to check pay and approve. No pay is saved.",
            input_schema: obj({ month: { type: "string", description: "YYYY-MM" } }, ["month"]),
        },
        describe: (i) => `Drafting salary day counts for ${i.month}`,
        async run(input, { actor, sessionId }) {
            const month = String(input.month || "");
            if (!/^\d{4}-\d{2}$/.test(month)) return fail("Give the month as YYYY-MM.");
            const [att, leave, users] = await Promise.all([
                db.collection("attendance").where("date", ">=", `${month}-01`).where("date", "<=", `${month}-31`).get(),
                all("leave_requests"),
                all("users"),
            ]);
            const days = att.docs.map((d) => d.data() as any);
            const rows = users.filter((u) => u.is_active !== false && u.access_status !== "removed").map((u) => {
                const mine = days.filter((d) => d.uid === u.id);
                const c = (s: string) => mine.filter((d) => d.status === s).length;
                const approvedLeave = leave.filter((l) => l.uid === u.id && l.status === "approved" && String(l.from).slice(0, 7) <= month && String(l.to).slice(0, 7) >= month).length;
                return { uid: u.id, name: u.name || "", present: c("present"), late: c("late"), half_day: c("half_day"), absent: c("absent"), leave_requests_approved: approvedLeave, days_recorded: mine.length };
            });
            return agentDraft("salary_sheet_drafts", { month, rows }, actor, sessionId, "draft_salary_sheet", `Salary day counts drafted for ${month} (${rows.length} people)`);
        },
    },

    // ---------------------------------------------------------------- WRITE (inside Bill Pro only, with undo)
    {
        kind: "write",
        engineOnly: true,
        definition: {
            name: "create_task",
            description: "Hand work to another team: creates a task for that team's agents (e.g. the order brief for Design, a buy request for Purchase). It does not message anyone outside Bill Pro.",
            input_schema: obj(
                {
                    team: { type: "string", enum: TEAMS },
                    title: { type: "string" },
                    brief: { type: "string", description: "What the next team needs to know." },
                    lead_id: { type: "string" },
                },
                ["team", "title", "brief"]
            ),
        },
        describe: (i) => `Handing "${i.title}" to ${i.team}`,
        async run(input, { actor, sessionId }) {
            const team = String(input.team);
            if (!TEAMS.includes(team)) return fail(`Unknown team ${team}.`);
            const ref = db.collection("agent_tasks").doc();
            const undo = new UndoRecorder();
            undo.markCreated(ref);
            await ref.set({
                title: str(input.title, 120), ref: "", agentId: `${team}-head`, status: "queued", note: str(input.brief, 300), path: [],
                team, brief: str(input.brief, 3000), leadId: input.lead_id ? str(input.lead_id, 80) : null,
                event: "task.handoff", kickoff: true, fromTask: sessionId, fromAgent: actor.name,
                updatedAt: Date.now(), created_at: FieldValue.serverTimestamp(),
            });
            const label = `Handed "${str(input.title, 60)}" to ${team}`;
            return { result: { ok: true, task_id: ref.id }, label, undoId: await undo.save(actor, sessionId, "create_task", label) };
        },
    },
    {
        kind: "write",
        engineOnly: true,
        definition: {
            name: "raise_andon",
            description: "Raise an andon: alert a person inside Bill Pro that something needs them now (late job, stock short, money problem). Shows in their notifications. Not a WhatsApp or email.",
            input_schema: obj(
                {
                    problem: { type: "string" },
                    severity: { type: "string", enum: ["low", "medium", "high"] },
                    team: { type: "string", enum: TEAMS },
                    lead_id: { type: "string" },
                },
                ["problem", "severity"]
            ),
        },
        describe: (i) => `Raising an andon: ${str(i.problem, 60)}`,
        async run(input, { actor, sessionId }) {
            const problem = str(input.problem, 500);
            if (!problem) return fail("Say what the problem is.");
            const severity = ["low", "medium", "high"].includes(input.severity) ? input.severity : "medium";
            const undo = new UndoRecorder();
            const andon = db.collection("agent_andons").doc();
            undo.markCreated(andon);
            const batch = db.batch();
            batch.set(andon, { problem, severity, team: input.team || null, lead_id: input.lead_id || null, raised_by_agent: actor.name, agent_task_id: sessionId, status: "open", created_at: FieldValue.serverTimestamp() });
            // Tell the card's owner, or the admins when it has none.
            const to = actor.uid && actor.uid !== "agent-engine" ? [actor.uid] : (await db.collection("users").where("role", "==", "admin").get()).docs.filter((d) => d.get("is_active") !== false).map((d) => d.id);
            for (const uid of to.slice(0, 10)) {
                const n = db.collection("notifications").doc();
                undo.markCreated(n);
                batch.set(n, { user_id: uid, type: "agent_andon", title: `⚠ ${actor.name}: ${severity} problem`, message: problem, link: input.lead_id ? `/leads/${input.lead_id}` : "/agents", is_read: false, created_at: FieldValue.serverTimestamp() });
            }
            await batch.commit();
            const label = `Andon raised (${severity}): ${problem.slice(0, 60)}`;
            return { result: { ok: true, andon_id: andon.id, told: to.length }, label, undoId: await undo.save(actor, sessionId, "raise_andon", label) };
        },
    },
    {
        kind: "write",
        engineOnly: true,
        roles: ["admin", "production"],
        definition: {
            name: "update_job",
            description: "Update a production job's notes and planning fields (material status, what to buy, production person, planned slot, QC notes). Changing the production status or deadline waits for a person's approval.",
            input_schema: obj(
                {
                    job_id: { type: "string" },
                    note: { type: "string", description: "Added to the job's production notes." },
                    materials_stock_status: { type: "string", enum: ["in_stock", "need_to_buy", "partially_available", "ordered"] },
                    materials_to_buy: { type: "string" },
                    production_person: { type: "string" },
                    planned_slot: { type: "string", description: "e.g. 'Laser, 2027-01-05 morning'" },
                    qc_notes: { type: "string" },
                    production_status: { type: "string", enum: ["pending", "in_production", "qc_passed", "qc_failed", "packed", "dispatched"] },
                    production_deadline: { type: "string", description: "YYYY-MM-DD" },
                },
                ["job_id"]
            ),
        },
        describe: () => "Updating the job card",
        async isRiskyFor(input) {
            return input.production_status !== undefined || input.production_deadline !== undefined;
        },
        async preview(input) {
            const snap = await db.collection("leads").doc(String(input.job_id)).get();
            if (!snap.exists) return { ok: false, summary: "Job not found. Use search_jobs first." };
            const l = snap.data() as any;
            const bits = [];
            if (input.production_status) bits.push(`status ${l.production_status || "pending"} → ${input.production_status}`);
            if (input.production_deadline) bits.push(`deadline ${l.production_deadline || "none"} → ${input.production_deadline}`);
            return { ok: true, summary: `Change ${l.company || l.name}: ${bits.join(", ")}` };
        },
        async run(input, { actor, sessionId, approved }) {
            const ref = db.collection("leads").doc(String(input.job_id));
            const snap = await ref.get();
            if (!snap.exists) return fail("Job not found. Use search_jobs first.");
            const l = snap.data() as any;
            const patch: Record<string, unknown> = {};
            for (const k of ["materials_stock_status", "materials_to_buy", "production_person", "qc_notes"] as const) if (input[k] !== undefined) patch[k] = str(input[k], 1000);
            if (input.planned_slot !== undefined) patch.production_planned_slot = str(input.planned_slot, 200);
            if (approved) {
                if (input.production_status !== undefined) patch.production_status = str(input.production_status, 30);
                if (input.production_deadline !== undefined) patch.production_deadline = str(input.production_deadline, 10);
            } else if (input.production_status !== undefined || input.production_deadline !== undefined) {
                return fail("Status and deadline changes need a person's approval.");
            }
            if (input.note) patch.production_agent_notes = FieldValue.arrayUnion({ at: Date.now(), by: actor.name, note: str(input.note, 500) });
            if (!Object.keys(patch).length) return fail("Nothing to change.");
            const undo = new UndoRecorder();
            await undo.capture(ref);
            await ref.update({ ...patch, updated_at: FieldValue.serverTimestamp() });
            const label = `Updated job ${l.company || l.name}`;
            return { result: { ok: true, changed: Object.keys(patch) }, label, undoId: await undo.save(actor, sessionId, "update_job", label) };
        },
    },
];
