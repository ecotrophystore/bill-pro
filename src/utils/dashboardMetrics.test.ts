import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseExpenseDate,
  toExpenseDateString,
  getExpenseAmount,
  getExpenseDate,
  generatePurchaseExpenseTrends,
  getDateRangeBounds,
  defaultGranularityFor,
} from './dashboardMetrics';

test('expense dates: ISO, Indian day-first, Excel serial, Timestamp', () => {
  assert.equal(toExpenseDateString('2026-12-05'), '2026-12-05');
  assert.equal(toExpenseDateString('05/12/2026'), '2026-12-05');
  assert.equal(toExpenseDateString('25-11-2026'), '2026-11-25');
  assert.equal(toExpenseDateString('5.1.26'), '2026-01-05');
  assert.equal(toExpenseDateString(46361), '2026-12-05'); // Excel serial
  assert.equal(toExpenseDateString('46361'), '2026-12-05');
  assert.equal(toExpenseDateString({ seconds: Date.UTC(2026, 11, 5, 6) / 1000 }), '2026-12-05');
  assert.equal(parseExpenseDate('31/02/2026'), null);
  assert.equal(parseExpenseDate(''), null);
});

test('expense date falls back to saved-on date', () => {
  const d = getExpenseDate({ date: 'not a date', created_at: { seconds: Date.UTC(2026, 10, 2, 6) / 1000 } });
  assert.equal(d && toExpenseDateString(d), '2026-11-02');
});

test('expense amount uses Requested when Paid is 0 or empty', () => {
  assert.equal(getExpenseAmount({ paid: 500, requested: 800 }), 500);
  assert.equal(getExpenseAmount({ paid: 0, requested: 800 }), 800);
  assert.equal(getExpenseAmount({ paid: '', requested: '300' }), 300);
  assert.equal(getExpenseAmount({ amount: 120 }), 120);
});

test('all-time expense trend keeps every month (no 12/31 point cut-off)', () => {
  const expenses = Array.from({ length: 20 }, (_, i) => ({
    date: `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-10`,
    paid: 100,
  }));
  const all = getDateRangeBounds('all');
  assert.equal(defaultGranularityFor(all), 'monthly');
  const res = generatePurchaseExpenseTrends([], expenses, all, 'monthly');
  assert.equal(res.data.length, 20);
  assert.equal(res.totalExpenses, 2000);
  assert.equal(res.data.reduce((a, p) => a + p.expenses, 0), 2000);
});

test('daily trend over 40 distinct days plots all of them', () => {
  const expenses = Array.from({ length: 40 }, (_, i) => ({ date: `2026-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`, paid: 10 }));
  const res = generatePurchaseExpenseTrends([], expenses, getDateRangeBounds('all'), 'daily');
  assert.equal(res.data.length, 40);
});

test('Total Leads counts only open leads (not completed, lost, not now)', async () => {
  const { isOpenLead } = await import('./dashboardMetrics');
  const labels = { stg_9: 'Not Now', stg_10: 'Lost', stg_11: 'Completed', stg_2: 'Quotation Sent' };
  const lead = (status: string, leadStatus?: 'active' | 'won' | 'lost') => ({ status, leadStatus }) as any;
  assert.equal(isOpenLead(lead('new_lead'), labels), true);
  assert.equal(isOpenLead(lead('stg_2'), labels), true);
  assert.equal(isOpenLead(lead('stg_9'), labels), false);
  assert.equal(isOpenLead(lead('stg_10'), labels), false);
  assert.equal(isOpenLead(lead('stg_11'), labels), false);
  assert.equal(isOpenLead(lead('lost_cancelled'), labels), false);
  assert.equal(isOpenLead(lead('completed'), labels), false);
  assert.equal(isOpenLead(lead('not_now'), labels), false);
  assert.equal(isOpenLead(lead('follow_up', 'won'), labels), false);
});
