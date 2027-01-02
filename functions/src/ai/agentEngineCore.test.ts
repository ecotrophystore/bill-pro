import { test } from "node:test";
import assert from "node:assert/strict";
import {
    appendPath, canRun, chainsFor, finalStatus, followupDue, gateTool, leadEvents, matchCards, missingEngineTools,
    nextInChain, taskId, usableTools, type EngineCard, type ToolKind,
} from "./agentEngineCore.ts";

const KINDS = new Map<string, ToolKind>([
    ["get_lead", "read"], ["search_customers", "read"], ["search_jobs", "read"], ["update_lead", "write"], ["add_lead_note", "write"],
    ["set_follow_up", "write"], ["mark_invoice_paid", "risky"], ["draft_whatsapp_message", "ui"], ["prefill_document", "ui"],
    ["open_page", "ui"], ["draft_po", "draft"], ["create_task", "write"], ["raise_andon", "write"], ["update_job", "write"],
    ["read_ads", "read"],
]);

const card = (p: Partial<EngineCard> = {}): EngineCard => ({
    id: "sales-enquiry-reader", name: "Enquiry reader", team: "sales", level: "worker", reportsTo: "sales-head", step: 1,
    does: "Reads the enquiry", wakesOn: ["lead.created"], tools: ["get_lead", "update_lead"], trust: "tidy", needsPerson: false,
    model: "claude-haiku-5-5", dailyRunLimit: 40, enabled: true, ...p,
});

test("only enabled, unarchived, non-Act cards that wake on the event match, in step order", () => {
    const cards = [
        card({ id: "b", step: 2 }),
        card({ id: "a", step: 1 }),
        card({ id: "off", enabled: false }),
        card({ id: "gone", archived: true }),
        card({ id: "act", trust: "act" }),
        card({ id: "other", wakesOn: ["lead.won"] }),
    ];
    assert.deepEqual(matchCards(cards, "lead.created").map((c) => c.id), ["a", "b"]);
    assert.deepEqual(matchCards(cards, "lead.lost"), []);
});

test("a team's workers share one task; heads and leaders get their own", () => {
    const cards = [
        card({ id: "sales-a", step: 1 }),
        card({ id: "sales-b", step: 2 }),
        card({ id: "marketing-lead-tagger", team: "marketing", step: 11 }),
        card({ id: "sales-head", level: "head", step: 0 }),
    ];
    const chains = chainsFor(cards, "lead.created");
    assert.deepEqual([...chains.keys()].sort(), ["marketing", "sales", "sales-head"]);
    assert.deepEqual(chains.get("sales")!.map((c) => c.id), ["sales-a", "sales-b"]);
});

test("a card only gets its own tools; Look cards get reads plus hand-over and andon", () => {
    assert.deepEqual(usableTools(card({ tools: ["get_lead", "update_lead", "open_page", "nope"] }), KINDS), ["get_lead", "update_lead"]);
    assert.deepEqual(usableTools(card({ trust: "look", tools: ["search_jobs", "update_job", "raise_andon", "create_task"] }), KINDS), ["search_jobs", "raise_andon", "create_task"]);
    assert.deepEqual(usableTools(card({ tools: ["read_ads"] }), KINDS), [], "blocked tools are never handed out");
    assert.deepEqual(missingEngineTools(card({ tools: ["get_lead", "read_ads", "made_up"] }), KINDS), ["read_ads", "made_up"]);
});

test("gate: tools not on the card are refused", () => {
    assert.equal(gateTool(card(), "mark_invoice_paid", "risky").action, "deny");
    assert.equal(gateTool(card(), "get_lead", undefined).action, "deny");
});

test("gate: Look reads only", () => {
    const look = card({ trust: "look", tools: ["get_lead", "update_lead", "raise_andon"] });
    assert.equal(gateTool(look, "get_lead", "read").action, "run");
    assert.equal(gateTool(look, "update_lead", "write").action, "deny");
    assert.equal(gateTool(look, "raise_andon", "write").action, "run");
});

test("gate: Tidy writes run, Draft writes wait for a person", () => {
    assert.equal(gateTool(card(), "update_lead", "write").action, "run");
    assert.equal(gateTool(card({ trust: "draft" }), "update_lead", "write").action, "hold");
});

test("gate: risky steps always wait, whatever the trust", () => {
    const c = card({ trust: "draft", needsPerson: true, tools: ["mark_invoice_paid", "update_job"] });
    assert.equal(gateTool(c, "mark_invoice_paid", "risky").action, "hold");
    assert.equal(gateTool(card({ tools: ["update_job"] }), "update_job", "write", true).action, "hold", "risky for this input");
});

test("gate: sends and saves stay with a person (draft only), screen tools are refused", () => {
    const c = card({ tools: ["draft_whatsapp_message", "prefill_document", "open_page", "draft_po"] });
    assert.equal(gateTool(c, "draft_whatsapp_message", "ui").action, "draft");
    assert.equal(gateTool(c, "prefill_document", "ui").action, "draft");
    assert.equal(gateTool(c, "open_page", "ui").action, "deny");
    assert.equal(gateTool(c, "draft_po", "draft").action, "draft");
    assert.equal(gateTool(card({ trust: "act", tools: ["get_lead"] }), "get_lead", "read").action, "deny");
});

test("daily run limit", () => {
    assert.equal(canRun(card({ dailyRunLimit: 3 }), 2).ok, true);
    assert.equal(canRun(card({ dailyRunLimit: 3 }), 3).ok, false);
    assert.equal(canRun(card({ dailyRunLimit: 0 }), 0).ok, false);
    assert.equal(canRun(card({ enabled: false }), 0).ok, false);
});

test("final status: needs a person, drafts or held steps wait; failures are stuck", () => {
    const o = { held: 0, drafts: 0, errors: 0, toolsRun: 2, failed: false };
    assert.equal(finalStatus({ needsPerson: false }, o), "done");
    assert.equal(finalStatus({ needsPerson: true }, o), "waiting_person");
    assert.equal(finalStatus({ needsPerson: false }, { ...o, held: 1 }), "waiting_person");
    assert.equal(finalStatus({ needsPerson: false }, { ...o, drafts: 1 }), "waiting_person");
    assert.equal(finalStatus({ needsPerson: false }, { ...o, failed: true }), "stuck");
    assert.equal(finalStatus({ needsPerson: false }, { ...o, errors: 2 }), "stuck", "every tool failed");
    assert.equal(finalStatus({ needsPerson: false }, { ...o, errors: 1 }), "done", "one of two failed: the card says so");
});

test("hand-over goes to the next enabled hand-over step of the same team", () => {
    const cards = [
        card({ id: "s1", step: 1 }),
        card({ id: "s3", step: 3, wakesOn: ["task.handoff"] }),
        card({ id: "s4", step: 4, wakesOn: ["task.handoff"] }),
        card({ id: "s2off", step: 2, wakesOn: ["task.handoff"], enabled: false }),
        card({ id: "m5", team: "marketing", step: 2, wakesOn: ["task.handoff"] }),
    ];
    assert.equal(nextInChain(cards, cards[0]!)?.id, "s3");
    assert.equal(nextInChain(cards, cards[2]!), undefined);
    assert.equal(nextInChain(cards, card({ id: "sales-head", level: "head" })), undefined);
});

test("path grows by one per hand-over and never repeats the same agent twice in a row", () => {
    assert.deepEqual(appendPath(undefined, "a"), ["a"]);
    assert.deepEqual(appendPath(["a"], "a"), ["a"]);
    assert.deepEqual(appendPath(["a"], "b"), ["a", "b"]);
    assert.equal(appendPath(Array.from({ length: 80 }, (_, i) => `x${i}`), "y").length, 60);
});

test("lead events", () => {
    assert.deepEqual(leadEvents(null, { name: "TEST lead" }), ["lead.created"]);
    assert.deepEqual(leadEvents(null, { name: "TEST", campaign_id: "c1" }), ["lead.created", "campaign.lead"]);
    assert.deepEqual(leadEvents(null, { name: "TEST", review_status: "pending" }), [], "leads waiting for review wake nobody");
    assert.deepEqual(leadEvents({ status: "new_enquiry" }, { status: "follow_up" }), ["lead.stage_changed"]);
    assert.deepEqual(leadEvents({ status: "follow_up" }, { status: "follow_up", notes: "x" }), [], "plain edits wake nobody");
    assert.deepEqual(leadEvents({ status: "follow_up" }, { status: "lost_cancelled" }), ["lead.stage_changed", "lead.lost"]);
    assert.deepEqual(leadEvents({ status: "advance_payment" }, { status: "advance_payment", leadStatus: "won" }), ["lead.won"]);
    assert.deepEqual(leadEvents({ production_current_step_id: "cut" }, { production_current_step_id: "finish" }), ["job.stage_changed"]);
    assert.deepEqual(leadEvents({ production_status: "in_production" }, { production_status: "qc_failed" }), ["job.qc_failed"]);
    assert.deepEqual(leadEvents({ production_status: "packed" }, { production_status: "dispatched" }), ["job.stage_changed", "job.delivered"]);
    assert.deepEqual(leadEvents({ design_status: "proof_sent" }, { design_status: "approved" }), ["design.approved"]);
});

test("follow-up due fires once per due time", () => {
    const now = Date.parse("2027-01-02T10:00:00+05:30");
    const due = now - 60_000;
    assert.equal(followupDue({ next_follow_up_date: due }, now), true);
    assert.equal(followupDue({ next_follow_up_date: due, agent_followup_fired_for: due }, now), false);
    assert.equal(followupDue({ next_follow_up_date: now + 60_000 }, now), false);
    assert.equal(followupDue({ next_follow_up_date: due, leadStatus: "lost" }, now), false);
    assert.equal(followupDue({ next_follow_up_date: { seconds: due / 1000 } }, now), true);
});

test("task ids are stable and safe", () => {
    assert.equal(taskId("leads_abc_lead.created", "sales"), "leads_abc_lead_created__sales");
    assert.ok(taskId("x".repeat(300), "sales").length <= 140);
});
