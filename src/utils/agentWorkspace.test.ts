import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_SEED } from './agentRegistry';
import { DEMO_STEPS, ISLANDS, PROP_ZONE, demoTask, islandStats, seatAgents } from './agentWorkspace';

test('every demo step names a real agent', () => {
  const ids = new Set(AGENT_SEED.map((c) => c.id));
  for (const s of DEMO_STEPS) assert.ok(ids.has(s.agentId), s.agentId);
});

test('every agent gets a desk inside its island, no two on one spot', () => {
  const seats = seatAgents(AGENT_SEED);
  assert.equal(seats.length, AGENT_SEED.length);
  const spots = new Set<string>();
  for (const s of seats) {
    const isl = ISLANDS.find((i) => i.id === s.island)!;
    assert.ok(s.x > isl.x && s.x + 0.7 < isl.x + isl.w - PROP_ZONE && s.y > isl.y && s.y + 0.8 < isl.y + isl.d, s.agentId);
    const k = `${s.x.toFixed(2)},${s.y.toFixed(2)}`;
    assert.ok(!spots.has(k), k); spots.add(k);
  }
});

test('stats count tasks on the island of the agent holding them', () => {
  const st = islandStats(AGENT_SEED, [demoTask(2), { ...demoTask(9), id: 'x' }]);
  assert.equal(st.sales.waiting, 1);
  assert.equal(st.production.stuck, 1);
  assert.equal(st.sales.agents, 15);
  assert.equal(st.leaders.agents, 4);
});

test('demo path grows step by step', () => {
  assert.deepEqual(demoTask(0).path, ['sales-enquiry-reader']);
  assert.equal(demoTask(99).status, 'done');
});
