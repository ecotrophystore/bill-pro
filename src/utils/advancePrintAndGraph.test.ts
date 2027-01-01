import test from 'node:test';
import assert from 'node:assert/strict';
import { getPrintedPayment } from './pdf/layout';
import { moneyInEvents, computeCashReceived, normalizeReceipt } from './receipts';
import { generateSalesTrends, generateMonthlyComparison, getDateRangeBounds } from './dashboardMetrics';

test('print: cash memo with advance shows advance and balance', () => {
  assert.deepEqual(getPrintedPayment({ advance_amount: 3000, balance_amount: 7000, payment_status: 'unpaid' }, 10000, 'Cash Memo'), { received: 3000, balanceDue: 7000 });
});

test('print: balance saved as full total by the old bug still prints total − advance', () => {
  assert.deepEqual(getPrintedPayment({ advance_amount: 10000, balance_amount: 10000, payment_status: 'unpaid' }, 10000, 'Invoice'), { received: 10000, balanceDue: 0 });
});

test('print: payments recorded later lower the balance', () => {
  assert.deepEqual(getPrintedPayment({ advance_amount: 2000, balance_amount: 1000, payment_status: 'partial' }, 10000, 'Invoice'), { received: 9000, balanceDue: 1000 });
});

test('print: nothing paid shows no payment lines', () => {
  assert.deepEqual(getPrintedPayment({ balance_amount: 5000, payment_status: 'unpaid' }, 5000, 'Invoice'), { received: 0, balanceDue: 5000 });
});

test('print: quotation shows its advance', () => {
  assert.deepEqual(getPrintedPayment({ advance_received_total: 1500, advance_amount: 1500 }, 6000, 'Quotation'), { received: 1500, balanceDue: 4500 });
});

test('graph: cash memo advance and a later payment land on the days the money came in', () => {
  const memo = { id: 'm1', status: 'finalized', grand_total: 10000, advance_amount: 3000, balance_amount: 2000, payment_status: 'partial', created_at: new Date(2026, 11, 10, 12) };
  const receipts = [normalizeReceipt({ id: 'r1', linked_document_type: 'cash_memo', linked_document_id: 'm1', amount: 5000, date: '2026-12-15', status: 'completed' })];
  const events = moneyInEvents({ receipts, invoices: [], cashMemos: [memo], proformas: [] });
  // 8,000 paid in all: 5,000 receipt on 15 Dec + the 3,000 advance with no receipt row, on the memo date
  assert.equal(events.reduce((a, e) => a + e.amount, 0), 8000);
  const bounds = getDateRangeBounds('custom', '2026-12-01', '2026-12-31');
  const trend = generateSalesTrends([], [memo as any], bounds, events);
  const d10 = trend.find(t => t.date === '2026-12-10')!;
  const d15 = trend.find(t => t.date === '2026-12-15')!;
  assert.equal(d10.sales, 10000);
  assert.equal(d10.received, 3000);
  assert.equal(d15.sales, 0);
  assert.equal(d15.received, 5000);
  // card and graph agree
  assert.equal(computeCashReceived({ receipts, invoices: [], cashMemos: [memo], proformas: [], bounds }).total, 8000);
});

test('graph: quotation advance shows as money received in its month, not as a sale', () => {
  const receipts = [normalizeReceipt({ id: 'r2', linked_document_type: 'quotation', linked_document_id: 'q1', amount: 4000, date: '2026-12-05', status: 'completed' })];
  const events = moneyInEvents({ receipts, invoices: [], cashMemos: [], proformas: [] });
  const months = generateMonthlyComparison([], [], [], events);
  const dec = months.find(m => m.month === '2026-12')!;
  assert.equal(dec.revenue, 0);
  assert.equal(dec.received, 4000);
});
