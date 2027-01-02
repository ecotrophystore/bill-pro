import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPhone, storyScore, summariseInsights } from "./agentToolsExtra.js";

test("phone hash: 10 digits get +91, junk is refused", () => {
    assert.equal(hashPhone("98765 43210"), hashPhone("+91 98765-43210"));
    assert.equal(hashPhone("123"), null);
    assert.match(hashPhone("9876543210")!, /^[a-f0-9]{64}$/);
});

test("story search ranks title and tag matches first and filters occasion/material", () => {
    const a = { id: "a", title: "Sports day torch", tags: ["sports"], occasion: "Sports day", materials: ["acrylic"] };
    const b = { id: "b", title: "Retirement tree", story: "a torch of service", occasion: "Retirement", materials: ["wood"] };
    assert.ok(storyScore(a, ["torch"]) > storyScore(b, ["torch"]));
    assert.equal(storyScore(b, ["torch"], "sports"), 0);
    assert.equal(storyScore(a, [], undefined, "wood"), 0);
    assert.equal(storyScore(b, [], undefined, "wood"), 1);
});

test("ads summary counts Meta leads and cost per lead", () => {
    const [c] = summariseInsights([{ campaign_name: "Annual day", spend: "1500", actions: [{ action_type: "lead", value: "3" }, { action_type: "link_click", value: "40" }] }]);
    assert.equal(c.meta_leads, 3);
    assert.equal(c.cost_per_lead, "₹500");
});
