/**
 * The last step-agent tools: Story library, bank statement lines, Meta Ads reading and Meta feedback.
 *
 * - search_story_library / add_to_story_library: finished trophies with the story behind them.
 *   Agents only add a *draft* entry; a person publishes it (and confirms the customer's OK).
 * - read_bank_lines: lines from a bank statement file a person uploaded on the Bank lines screen.
 * - read_ads: Meta Ads spend and results (read only). Needs META_ADS_TOKEN in Secret Manager.
 * - send_meta_event: tells Meta a lead's stage (phone hashed). It sends data outside Bill Pro,
 *   so it is "risky": every call waits for a person's Approve. Needs META_CAPI_TOKEN.
 *
 * Meta tokens are read at run time from Secret Manager (not declared on the functions), so a
 * deploy never fails while they are not set yet; the tool just says Meta is not connected.
 */
import { createHash } from "node:crypto";
import { applicationDefault } from "firebase-admin/app";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
import { UndoRecorder } from "./leadWrites.js";
import type { AgentTool, ToolOutcome } from "./agentTools.js";

const OPS_ROLES = ["admin", "production", "accounts", "sales", "design", "marketing"];
const MONEY_ROLES = ["admin", "accounts"];
const MARKETING_ROLES = ["admin", "marketing"];
const GRAPH = "https://graph.facebook.com";

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const str = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max);
const clampInt = (v: unknown, def: number, min: number, max: number) => Math.min(Math.max(Math.floor(Number(v) || def), min), max);
const fail = (msg: string): ToolOutcome => ({ result: { error: msg }, isError: true, label: msg });
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function obj(properties: Record<string, unknown>, required: string[] = []) {
    return { type: "object" as const, properties, required, additionalProperties: false };
}
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 60)).filter(Boolean).slice(0, 12) : []);

// ---------------------------------------------------------------------------
// Secrets read at run time
// ---------------------------------------------------------------------------

const secretCache = new Map<string, { value: string | null; at: number }>();

/** Latest version of a Secret Manager secret, or null if it is not set or not readable. Never logged. */
export async function readSecret(name: string): Promise<string | null> {
    const hit = secretCache.get(name);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
    let value: string | null = null;
    try {
        const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "ecotrophy-inventory";
        const { access_token } = await applicationDefault().getAccessToken();
        const res = await fetch(`https://secretmanager.googleapis.com/v1/projects/${project}/secrets/${name}/versions/latest:access`, {
            headers: { Authorization: `Bearer ${access_token}` },
        });
        if (res.ok) {
            const body = (await res.json()) as { payload?: { data?: string } };
            value = body.payload?.data ? Buffer.from(body.payload.data, "base64").toString("utf8").trim() || null : null;
        }
    } catch {
        value = null;
    }
    secretCache.set(name, { value, at: Date.now() });
    return value;
}

async function metaConfig(): Promise<{ version: string; adAccountId: string; datasetId: string }> {
    const d = (await db.collection("meta_integrations").doc("default").get()).data() || {};
    return {
        version: str(d.graphApiVersion, 10) || "v22.0",
        adAccountId: str(d.adAccountId, 40).replace(/^act_/, ""),
        datasetId: str(d.capiDatasetId, 40),
    };
}

// ---------------------------------------------------------------------------
// Story library
// ---------------------------------------------------------------------------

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
export function storyScore(e: StoryEntry, words: string[], occasion?: string, material?: string): number {
    if (occasion && !norm(e.occasion).includes(norm(occasion))) return 0;
    if (material && !(e.materials || []).some((m) => norm(m).includes(norm(material)))) return 0;
    if (!words.length) return 1;
    const hay = {
        title: norm(e.title),
        tags: norm((e.tags || []).join(" ")),
        occasion: norm(e.occasion),
        rest: norm([e.story, e.customer_type, ...(e.materials || []), ...(e.techniques || [])].join(" ")),
    };
    let score = 0;
    for (const w of words) {
        if (hay.title.includes(w)) score += 3;
        if (hay.tags.includes(w)) score += 2;
        if (hay.occasion.includes(w)) score += 2;
        if (hay.rest.includes(w)) score += 1;
    }
    return score;
}

// ---------------------------------------------------------------------------
// Bank lines
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Meta helpers
// ---------------------------------------------------------------------------

/** Meta wants phone numbers as digits with country code, then SHA-256. Exported for tests. */
export function hashPhone(raw: unknown): string | null {
    let d = String(raw ?? "").replace(/\D/g, "");
    if (d.length === 10) d = `91${d}`;
    if (d.length < 11 || d.length > 15) return null;
    return createHash("sha256").update(d).digest("hex");
}

/** Lead results Meta reports under different action names. */
const LEAD_ACTIONS = new Set(["lead", "onsite_conversion.lead_grouped", "leadgen_grouped", "onsite_conversion.messaging_conversation_started_7d"]);

export function summariseInsights(rows: Array<Record<string, any>>) {
    return rows.map((r) => {
        const spend = Number(r.spend) || 0;
        const leads = (Array.isArray(r.actions) ? r.actions : []).filter((a: any) => LEAD_ACTIONS.has(a.action_type)).reduce((s: number, a: any) => s + (Number(a.value) || 0), 0);
        return {
            campaign: r.campaign_name || "Campaign",
            spend: rupees(spend),
            spend_value: spend,
            impressions: Number(r.impressions) || 0,
            clicks: Number(r.clicks) || 0,
            meta_leads: leads,
            cost_per_lead: leads ? rupees(spend / leads) : null,
        };
    });
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

export const EXTRA_TOOLS: AgentTool[] = [
    {
        kind: "read",
        engineOnly: true,
        definition: {
            name: "search_story_library",
            description: "Search the Story library: finished EcoTrophy trophies with the story behind each one, occasion, materials, techniques and photos. Use it for concept ideas, references and which photos marketing may use (customer_ok = true means the customer allowed sharing).",
            input_schema: obj({
                query: { type: "string", description: "Words for the idea, e.g. 'sports day torch', 'retirement tree'. Optional." },
                occasion: { type: "string" },
                material: { type: "string", description: "e.g. acrylic, wood, metal." },
                shareable_only: { type: "boolean", description: "Only entries the customer allowed us to share." },
                limit: { type: "integer" },
            }),
        },
        describe: (i) => `Searching the Story library${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            const snap = await db.collection("story_library").where("status", "==", "published").get();
            const words = norm(input.query).split(" ").filter((w) => w.length > 1);
            let rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }) as StoryEntry);
            if (input.shareable_only) rows = rows.filter((e) => e.customer_ok === true);
            const scored = rows.map((e) => ({ e, s: storyScore(e, words, input.occasion, input.material) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
            const limit = clampInt(input.limit, 8, 1, 20);
            return {
                result: {
                    total_matches: scored.length,
                    library_size: snap.size,
                    entries: scored.slice(0, limit).map(({ e }) => ({
                        story_id: e.id, title: e.title, story: str(e.story, 400), occasion: e.occasion || null, customer_type: e.customer_type || null,
                        materials: e.materials || [], techniques: e.techniques || [], tags: e.tags || [], photos: (e.image_urls || []).length,
                        customer_ok: e.customer_ok === true,
                    })),
                    ...(snap.size === 0 ? { note: "The Story library is empty so far. Say so in your card instead of inventing references." } : {}),
                },
                label: snap.size === 0 ? "Story library is empty" : `Found ${scored.length} stor${scored.length === 1 ? "y" : "ies"}`,
            };
        },
    },
    {
        kind: "draft",
        engineOnly: true,
        roles: OPS_ROLES,
        definition: {
            name: "add_to_story_library",
            description: "Add a finished trophy to the Story library as a DRAFT entry: title, the story behind it, occasion, materials, techniques, tags and photo links. A person checks it and publishes it; marking that the customer allowed sharing is also their call.",
            input_schema: obj({
                title: { type: "string" },
                story: { type: "string", description: "The idea/story behind the design in 1-3 sentences." },
                occasion: { type: "string" },
                customer_type: { type: "string", description: "school, college, corporate, sports club, government, other." },
                materials: { type: "array", items: { type: "string" } },
                techniques: { type: "array", items: { type: "string" }, description: "laser cut, UV print, engraving, CNC…" },
                tags: { type: "array", items: { type: "string" } },
                image_urls: { type: "array", items: { type: "string" } },
                lead_id: { type: "string" },
            }, ["title", "story"]),
        },
        describe: (i) => `Adding "${str(i.title, 60)}" to the Story library (draft)`,
        async run(input, { actor, sessionId }) {
            const title = str(input.title, 120);
            if (!title) return fail("A title is needed");
            let customer_name: string | null = null;
            const leadId = str(input.lead_id, 80);
            if (leadId) {
                const l = await db.collection("leads").doc(leadId).get();
                if (!l.exists) return fail("That lead was not found");
                const d = l.data() as any;
                customer_name = d.company || d.organization || d.name || null;
            }
            const urls = list(input.image_urls).filter((u) => /^https:\/\//.test(u));
            const ref = db.collection("story_library").doc();
            const undo = new UndoRecorder();
            undo.markCreated(ref);
            await ref.set({
                title,
                story: str(input.story, 1200),
                occasion: str(input.occasion, 80) || null,
                customer_type: str(input.customer_type, 40) || null,
                materials: list(input.materials),
                techniques: list(input.techniques),
                tags: list(input.tags).map((t) => t.toLowerCase()),
                image_urls: urls,
                lead_id: leadId || null,
                customer_name,
                customer_ok: false,
                status: "draft",
                needs_approval: true,
                drafted_by_agent: actor.name,
                agent_task_id: sessionId,
                created_by: actor.uid,
                created_at: FieldValue.serverTimestamp(),
            });
            const label = `Story draft "${title}"`;
            const undoId = await undo.save(actor as any, sessionId, "add_to_story_library", label);
            return { result: { ok: true, story_id: ref.id, note: "Saved as a draft. A person publishes it and confirms the customer's OK to share." }, label, undoId };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: MONEY_ROLES,
        definition: {
            name: "read_bank_lines",
            description: "Read bank statement lines a person uploaded (date, description, reference, money in, money out). Filter to one statement, unmatched lines, money in or out, or text.",
            input_schema: obj({
                statement_id: { type: "string" },
                only_unmatched: { type: "boolean" },
                direction: { type: "string", enum: ["in", "out", "any"] },
                query: { type: "string" },
                limit: { type: "integer" },
            }),
        },
        describe: (i) => `Reading bank lines${i.query ? ` for "${i.query}"` : ""}`,
        async run(input) {
            let q: FirebaseFirestore.Query = db.collection("bank_lines");
            const sid = str(input.statement_id, 80);
            if (sid) q = q.where("statement_id", "==", sid);
            const snap = await q.get();
            let rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }) as BankLine);
            if (input.only_unmatched !== false) rows = rows.filter((r) => !r.matched);
            if (input.direction === "in") rows = rows.filter((r) => (Number(r.credit) || 0) > 0);
            if (input.direction === "out") rows = rows.filter((r) => (Number(r.debit) || 0) > 0);
            const text = norm(input.query);
            if (text) rows = rows.filter((r) => norm(r.description).includes(text) || norm(r.ref).includes(text));
            rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
            const limit = clampInt(input.limit, 30, 1, 80);
            const inSum = rows.reduce((s, r) => s + (Number(r.credit) || 0), 0);
            const outSum = rows.reduce((s, r) => s + (Number(r.debit) || 0), 0);
            return {
                result: {
                    total_lines: rows.length,
                    money_in: rupees(inSum),
                    money_out: rupees(outSum),
                    lines: rows.slice(0, limit).map((r) => ({ line_id: r.id, date: r.date, description: str(r.description, 160), ref: r.ref || null, in: Number(r.credit) || 0, out: Number(r.debit) || 0 })),
                    ...(snap.size === 0 ? { note: "No bank statement uploaded yet." } : {}),
                },
                label: `Read ${Math.min(rows.length, limit)} bank line${rows.length === 1 ? "" : "s"}`,
            };
        },
    },
    {
        kind: "read",
        engineOnly: true,
        roles: MARKETING_ROLES,
        definition: {
            name: "read_ads",
            description: "Meta Ads results per campaign: spend, impressions, clicks, Meta-counted leads and cost per lead, for the last N days. Also gives Bill Pro's own lead and won counts for the same days so you can compare.",
            input_schema: obj({ days: { type: "integer", description: "1-90, default 7." } }),
        },
        describe: (i) => `Reading Meta Ads (last ${clampInt(i.days, 7, 1, 90)} days)`,
        async run(input) {
            const days = clampInt(input.days, 7, 1, 90);
            const cfg = await metaConfig();
            const token = await readSecret("META_ADS_TOKEN");
            if (!cfg.adAccountId || !token) {
                return fail("Meta Ads is not connected yet: an admin needs to add the ad account id and the META_ADS_TOKEN secret");
            }
            const until = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
            const since = new Date(Date.now() + 5.5 * 3600_000 - (days - 1) * 86400_000).toISOString().slice(0, 10);
            const params = new URLSearchParams({
                level: "campaign",
                fields: "campaign_name,spend,impressions,clicks,actions",
                time_range: JSON.stringify({ since, until }),
                limit: "50",
            });
            const res = await fetch(`${GRAPH}/${cfg.version}/act_${cfg.adAccountId}/insights?${params}`, { headers: { Authorization: `Bearer ${token}` } });
            const body = (await res.json().catch(() => ({}))) as { data?: any[]; error?: { message?: string } };
            if (!res.ok || body.error) return fail(`Meta Ads said: ${str(body.error?.message || res.statusText, 160)}`);
            const campaigns = summariseInsights(body.data || []);
            const from = Date.parse(`${since}T00:00:00+05:30`);
            const leadSnap = await db.collection("leads").where("createdAt", ">=", new Date(from)).get().catch(() => null);
            const leads = leadSnap ? leadSnap.docs.map((d) => d.data() as any) : [];
            const totalSpend = campaigns.reduce((s, c) => s + c.spend_value, 0);
            return {
                result: {
                    since, until,
                    total_spend: rupees(totalSpend),
                    campaigns: campaigns.map(({ spend_value: _s, ...c }) => c),
                    bill_pro: leadSnap ? { new_leads: leads.length, won: leads.filter((l) => l.leadStatus === "won" || l.status === "won").length } : null,
                },
                label: `Read ${campaigns.length} campaign${campaigns.length === 1 ? "" : "s"}, ${rupees(totalSpend)} spent`,
            };
        },
    },
    {
        kind: "risky",
        engineOnly: true,
        roles: MARKETING_ROLES,
        definition: {
            name: "send_meta_event",
            description: "Tell Meta (Conversions API) that a lead reached a stage, so Meta can find better leads. Sends only the hashed phone number, the stage and the time. Always waits for a person's Approve.",
            input_schema: obj({
                lead_id: { type: "string" },
                stage: { type: "string", enum: ["qualified", "quotation_sent", "won", "lost"] },
            }, ["lead_id", "stage"]),
        },
        describe: (i) => `Preparing to tell Meta lead is ${i.stage}`,
        async preview(input) {
            const l = await db.collection("leads").doc(str(input.lead_id, 80)).get();
            if (!l.exists) return { ok: false, summary: "That lead was not found." };
            const d = l.data() as any;
            if (!hashPhone(d.phone || d.mobile || d.whatsapp)) return { ok: false, summary: "This lead has no usable phone number to match in Meta." };
            return { ok: true, summary: `Send to Meta: lead "${d.company || d.name || "lead"}" is ${String(input.stage).replace("_", " ")}. Only the phone number (hashed), the stage and the time leave Bill Pro.` };
        },
        async run(input) {
            const cfg = await metaConfig();
            const token = await readSecret("META_CAPI_TOKEN");
            if (!cfg.datasetId || !token) return fail("Meta Conversions API is not connected yet: an admin needs to add the dataset id and the META_CAPI_TOKEN secret");
            const l = await db.collection("leads").doc(str(input.lead_id, 80)).get();
            if (!l.exists) return fail("That lead was not found");
            const d = l.data() as any;
            const ph = hashPhone(d.phone || d.mobile || d.whatsapp);
            if (!ph) return fail("This lead has no usable phone number");
            const event = {
                event_name: String(input.stage),
                event_time: Math.floor(Date.now() / 1000),
                action_source: "system_generated",
                user_data: { ph: [ph], ...(d.meta_lead_id ? { lead_id: String(d.meta_lead_id) } : {}) },
                custom_data: { event_source: "crm", lead_event_source: "Bill Pro" },
            };
            const res = await fetch(`${GRAPH}/${cfg.version}/${cfg.datasetId}/events`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ data: [event] }),
            });
            const body = (await res.json().catch(() => ({}))) as { events_received?: number; error?: { message?: string } };
            if (!res.ok || body.error) return fail(`Meta said: ${str(body.error?.message || res.statusText, 160)}`);
            await l.ref.set({ meta_events_sent: FieldValue.arrayUnion(`${input.stage}@${new Date().toISOString().slice(0, 10)}`) }, { merge: true });
            return { result: { ok: true, events_received: body.events_received ?? 1 }, label: `Told Meta the lead is ${input.stage}` };
        },
    },
];
