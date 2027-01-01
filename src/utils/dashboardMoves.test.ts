import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceDue, buildMoves, buildPulse, leadsIn, leadsPulse, movesForRole, productionMoves, previousBounds, type TeamFacts } from './dashboardMoves';

const now = new Date(2027, 0, 20, 10);
const d = (day: number, month = 0) => new Date(2027, month, day).toISOString();

test('balanceDue ignores paid and cancelled bills', () => {
  assert.equal(balanceDue({ payment_status: 'paid', balance_amount: 500 }), 0);
  assert.equal(balanceDue({ status: 'cancelled', payment_status: 'unpaid', balance_amount: 500 }), 0);
  assert.equal(balanceDue({ payment_status: 'partial', balance_amount: 1200 }), 1200);
});

test('moves: urgent first, zero moves left out, plain words', () => {
  const moves = buildMoves({
    now,
    invoices: [{ payment_status: 'unpaid', balance_amount: 10000, customer_name: 'TEST School', customer_id: 'c1', date: d(1) } as never],
    cashMemos: [{ payment_status: 'partial', balance_amount: 2000, customer_id: 'c2', date: d(18) } as never],
    leads: [{ name: 'a', next_follow_up_date: d(10) }, { name: 'b', next_follow_up_date: d(20) }, { name: 'c', next_follow_up_date: d(25) }, { name: 'd', leadStatus: 'lost', next_follow_up_date: d(1) }],
    quotations: [{ status: 'sent', date: d(10), grand_total: 5000 } as never, { status: 'sent', date: d(20), grand_total: 9 } as never],
    advancesHeld: { total: 0, count: 0 }, activeOrders: 0,
  });
  assert.deepEqual(moves.map((m) => m.id), ['collect', 'followups', 'waiting']);
  assert.equal(moves[0].title, 'Collect ₹12,000 from 2 customers');
  assert.equal(moves[0].detail, 'Oldest: TEST School, waiting 19 days');
  assert.equal(moves[1].title, 'Follow up 2 leads');
  assert.equal(moves[1].detail, '1 overdue, the rest due today');
  assert.equal(moves[2].title, 'Chase 1 quotation with no reply');
});

test('accepted quotations jump ahead as urgent', () => {
  const moves = buildMoves({ now, invoices: [], cashMemos: [], leads: [], quotations: [{ status: 'accepted', grand_total: 8000 } as never], advancesHeld: { total: 3000, count: 2 }, activeOrders: 3 });
  assert.deepEqual(moves.map((m) => m.id), ['accepted', 'advances', 'production']);
  assert.equal(moves[0].action.kind === 'go' && moves[0].action.to, '/quotations?status=accepted');
});

test('previous period: this month so far vs same days last month', () => {
  const b = { start: new Date(2027, 0, 1), end: new Date(2027, 0, 20, 23, 59, 59, 999), isAllTime: false };
  const p = previousBounds(b)!;
  assert.equal(p.start.getMonth(), 11); assert.equal(p.start.getDate(), 1); assert.equal(p.end.getDate(), 20);
  assert.equal(previousBounds({ ...b, isAllTime: true }), null);
});

test('pulse: a drop in sales points at waiting quotations; spending hidden when unknown', () => {
  const cards = buildPulse({ sales: 80000, salesBefore: 100000, received: 50000, receivedBefore: 50000, spent: null, owed: 30000, waitingQuotes: 4 });
  assert.deepEqual(cards.map((c) => c.id), ['sales', 'received']);
  assert.equal(cards[0].note, 'Down 20% on last period. 4 quotations still waiting for a reply.');
  assert.equal(cards[0].actionLabel, 'Chase quotations');
  assert.equal(cards[1].note, '₹30,000 is still owed to you.');
  const withSpend = buildPulse({ sales: 1, salesBefore: null, received: 40000, receivedBefore: null, spent: 55000, owed: 0, waitingQuotes: 0 });
  assert.equal(buildPulse({ sales: 0, salesBefore: 5000, received: 0, receivedBefore: 0, spent: null, owed: 0, waitingQuotes: 2 })[0].note, 'No bills yet in this period. 2 quotations waiting for a reply.');
  assert.equal(withSpend[0].note, 'No earlier figures to compare with.'); assert.equal(withSpend[0].before, null);
  assert.equal(withSpend[3].label, 'Short by'); assert.equal(withSpend[3].value, 15000); assert.equal(withSpend[3].tone, 'bad');
});

test('each team gets its own moves', () => {
  const now = new Date('2027-01-10T10:00:00+05:30');
  const leads = [
    { id: 'a', name: 'Rev', status: 'design_stage', design_status: 'revisions_requested' },
    { id: 'b', name: 'Brief', status: 'design_stage', design_status: 'pending_brief' },
    { id: 'c', name: 'Late', status: 'production', production_status: 'in_production', delivery_date: '2027-01-11' },
    { id: 'd', name: 'Buy', status: 'production', production_status: 'pending', materials_stock_status: 'need_to_buy', event_date: '2027-02-01' },
    { id: 'e', name: 'Gone', status: 'production', production_status: 'dispatched' },
    { id: 'f', name: 'New', status: 'new', created_at: new Date('2027-01-05') },
  ];
  const base = buildMoves({ invoices: [], cashMemos: [], leads, quotations: [], advancesHeld: { total: 5000, count: 1 }, activeOrders: 2, now });
  const ids = (r: Parameters<typeof movesForRole>[0], team: TeamFacts | null = null) => movesForRole(r, { base, leads, now, team }).map((m) => m.id);
  assert.deepEqual(ids('design'), ['d_rev', 'd_new']);
  assert.deepEqual(ids('production'), ['p_due', 'p_buy']);
  assert.equal(productionMoves([{ status: 'production', production_status: 'pending', delivery_date: '2027-01-02' }], now)[0].title, 'Finish 1 late order');
  assert.deepEqual(ids('accounts'), ['advances']);
  assert.ok(ids('sales').includes('l_new'));
  assert.ok(!ids('sales').includes('advances'));
  assert.deepEqual(ids('hr', { pendingLeaves: 2, notCheckedIn: ['Ravi'], afterStartTime: true }), ['h_leave', 'h_absent']);
  assert.deepEqual(ids('hr', { pendingLeaves: 0, notCheckedIn: ['Ravi'], afterStartTime: false }), []);
  const admin = ids('admin', { pendingLeaves: 1, notCheckedIn: [], afterStartTime: true });
  assert.ok(admin.includes('advances') && admin.includes('d_rev') && admin.includes('h_leave'));
  assert.ok(admin.length <= 7);
});

test('new leads card names the best source', () => {
  const b = { start: new Date('2027-01-01'), end: new Date('2027-01-31'), isAllTime: false } as Parameters<typeof leadsIn>[1];
  const l = [{ source: 'Instagram', created_at: new Date('2027-01-03') }, { source: 'Instagram', created_at: new Date('2027-01-04') }, { source: 'Walk-in', created_at: new Date('2027-01-05') }, { source: 'Walk-in', created_at: new Date('2026-12-05') }];
  const card = leadsPulse(leadsIn(l, b), 1);
  assert.equal(card.value, 3);
  assert.equal(card.note, 'Most from Instagram (2). Put more effort there.');
  assert.equal(card.change, 200);
});
