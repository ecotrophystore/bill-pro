import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AGENT_SEED, AVAILABLE_TOOLS, PLANNED_TOOLS, BLOCKED_REASON, validateCard, missingTools, type AgentCard } from './agentRegistry';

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
  assert.ok(bad({ tools: ['made_up_tool' as AgentCard['tools'][number]] }).some(m => m.includes('unknown tool')));
  assert.ok(bad({ tools: ['send_meta_event'], trust: 'tidy' }).some(m => m.includes('money or stock')));
  assert.ok(bad({ wakesOn: [] }).some(m => m.includes('wake')));
});

test('first Sales test set can be switched on today', () => {
  for (const id of ['sales-enquiry-reader', 'sales-follow-up-timer', 'sales-quote-drafter'])
    assert.deepEqual(missingTools(AGENT_SEED.find(c => c.id === id)!), [], id);
});

test('every tool the registry calls available exists in the engine', () => {
  const src = ['agentTools.ts', 'agentToolsOps.ts', 'agentToolsExtra.ts']
    .map((f) => readFileSync(new URL(`../../functions/src/ai/${f}`, import.meta.url), 'utf8')).join('\n');
  const built = new Set([...src.matchAll(/name: "([a-z_]+)",\s*\n\s*description:/g)].map((m) => m[1]));
  for (const t of AVAILABLE_TOOLS) assert.ok(built.has(t), `engine has no tool ${t}`);
  for (const t of PLANNED_TOOLS as readonly string[]) assert.ok(!built.has(t), `${t} is built; move it to AVAILABLE_TOOLS`);
  for (const t of PLANNED_TOOLS as readonly string[]) assert.ok(BLOCKED_REASON[t], `${t} needs a reason`);
});

test('runnable count: all 89 cards have every tool they need', () => {
  assert.equal(AGENT_SEED.length, 89);
  assert.deepEqual(AGENT_SEED.filter((c) => missingTools(c).length).map((c) => c.id), []);
  for (const c of AGENT_SEED) assert.deepEqual(validateCard(c, AGENT_SEED), [], c.id);
});

test('each newly built tool unlocks its cards', () => {
  for (const id of ['sales-price-calculator', 'sales-date-checker', 'sales-discount-checker', 'sales-order-handover',
    'production-job-card-maker', 'production-late-risk-watcher', 'production-machine-scheduler', 'purchase-po-drafter',
    'purchase-vendor-chooser', 'accounts-expense-checker', 'hr-attendance-sorter', 'hr-leave-triage',
    'hr-salary-sheet-drafter', 'hr-access-request-checker', 'marketing-tamil-caption-writer', 'chief'])
    assert.deepEqual(missingTools(AGENT_SEED.find(c => c.id === id)!), [], id);
});

test('every agent has an SOP slot; none is enforced until the owner approves it', async () => {
  const { AGENT_SOPS, APPROVED_SOPS } = await import('./agentSops');
  for (const c of AGENT_SEED) assert.ok(AGENT_SOPS[c.id], `no SOP slot for ${c.id}`);
  for (const id of APPROVED_SOPS) assert.ok(AGENT_SOPS[id], `approved SOP ${id} has no agent`);
});
