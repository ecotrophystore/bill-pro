import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_SEED, validateCard, missingTools, type AgentCard } from './agentRegistry';

test('every seed card passes the rules', () => {
  for (const c of AGENT_SEED) assert.deepEqual(validateCard(c, AGENT_SEED), [], c.id);
});

test('seed shape: 1 chief, 3 managers, 7 heads, all off', () => {
  assert.equal(AGENT_SEED.filter(c => c.level === 'chief').length, 1);
  assert.equal(AGENT_SEED.filter(c => c.level === 'manager').length, 3);
  assert.equal(AGENT_SEED.filter(c => c.level === 'head').length, 7);
  assert.ok(AGENT_SEED.filter(c => c.level === 'worker').length >= 75);
  assert.ok(AGENT_SEED.every(c => !c.enabled));
});

test('chain of command reaches the chief from every card', () => {
  const byId = new Map(AGENT_SEED.map(c => [c.id, c]));
  for (const c of AGENT_SEED) {
    let cur: AgentCard | undefined = c, hops = 0;
    while (cur && cur.reportsTo) { cur = byId.get(cur.reportsTo); hops++; assert.ok(hops < 5, c.id); }
    assert.equal(cur?.id, 'chief', c.id);
  }
});

test('rules catch unsafe cards', () => {
  const base = AGENT_SEED.find(c => c.id === 'sales-enquiry-reader')!;
  const bad = (p: Partial<AgentCard>) => validateCard({ ...base, ...p }, AGENT_SEED);
  assert.ok(bad({ trust: 'act' }).some(m => m.includes('people only')));
  assert.ok(bad({ trust: 'look', tools: ['update_lead'] }).some(m => m.includes('Look agent')));
  assert.ok(bad({ tools: ['mark_invoice_paid'], trust: 'tidy' }).some(m => m.includes('money or stock')));
  assert.ok(bad({ reportsTo: 'nobody' }).some(m => m.includes('boss not found')));
  assert.ok(bad({ enabled: true, tools: ['price_calculator'] }).some(m => m.includes('not built')));
  assert.ok(bad({ wakesOn: [] }).some(m => m.includes('wake')));
});

test('first Sales test set can be switched on today', () => {
  for (const id of ['sales-enquiry-reader', 'sales-follow-up-timer', 'sales-quote-drafter'])
    assert.deepEqual(missingTools(AGENT_SEED.find(c => c.id === id)!), [], id);
});
