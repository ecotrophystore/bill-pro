import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdvancesHeld, computeCashReceived, normalizeReceipt, proformaCarryOver, shouldAcceptOnAdvance, statusFromBalance } from './receipts';
import { getDateRangeBounds, type DateRangeBounds } from './dashboardMetrics';

const dec: DateRangeBounds = { start: new Date(2026, 11, 1), end: new Date(2026, 11, 31, 23, 59, 59), isAllTime: false };
const nov: DateRangeBounds = { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30, 23, 59, 59), isAllTime: false };
const all = getDateRangeBounds('all');
const ts = (y: number, m: number, d: number) => ({ seconds: new Date(y, m - 1, d, 12).getTime() / 1000 });

test('normalizes app and AI-agent payment shapes', () => {
  const app = normalizeReceipt({ id: 'a', linked_document_type: 'quotation', linked_document_id: 'q1', amount: 5000, method: 'UPI', date: '2026-11-20', status: 'completed', kind: 'advance' });
  assert.equal(app.docType, 'quotation');
  assert.equal(app.dateStr, '2026-11-20');
  const agent = normalizeReceipt({ id: 'b', document_type: 'invoice', document_id: 'i1', payment_method: 'Cash', amount: 100, date: ts(2026, 12, 2) });
  assert.equal(agent.docType, 'invoice');
  assert.equal(agent.docId, 'i1');
  assert.equal(agent.method, 'Cash');
  assert.equal(agent.dateStr, '2026-12-02');
  assert.equal(normalizeReceipt({ amount: 10 }).docType, 'none');
});

test('advance counts on the day received, not again when the invoice is made', () => {
  // Advance 5,000 in Nov on a quotation, later moved to the invoice made in Dec (total 12,000, balance 7,000).
  const receipts = [normalizeReceipt({ id: 'r1', linked_document_type: 'invoice', linked_document_id: 'inv1', quotation_id: 'q1', amount: 5000, date: '2026-11-20', kind: 'advance' })];
  const invoices = [{ id: 'inv1', grand_total: 12000, balance_amount: 7000, advance_amount: 5000, payment_status: 'partial', custom_date: '2026-12-10', created_at: ts(2026, 12, 10) }];
  assert.equal(computeCashReceived({ receipts, invoices, cashMemos: [], proformas: [], bounds: nov }).total, 5000);
  assert.equal(computeCashReceived({ receipts, invoices, cashMemos: [], proformas: [], bounds: dec }).total, 0);
  assert.equal(computeCashReceived({ receipts, invoices, cashMemos: [], proformas: [], bounds: all }).total, 5000);
  // Balance paid in Dec through the payment modal: a second receipt; invoice now paid.
  const r2 = [...receipts, normalizeReceipt({ id: 'r2', linked_document_type: 'invoice', linked_document_id: 'inv1', amount: 7000, date: '2026-12-15' })];
  const paid = [{ ...invoices[0], balance_amount: 0, payment_status: 'paid' }];
  assert.equal(computeCashReceived({ receipts: r2, invoices: paid, cashMemos: [], proformas: [], bounds: dec }).total, 7000);
  assert.equal(computeCashReceived({ receipts: r2, invoices: paid, cashMemos: [], proformas: [], bounds: all }).total, 12000);
});

test('older bills without receipt rows still count (on the bill date)', () => {
  const invoices = [{ id: 'old', grand_total: 3000, payment_status: 'paid', created_at: ts(2026, 12, 5) }];
  const memos = [{ id: 'm1', grand_total: 800, payment_status: 'paid', created_at: ts(2026, 12, 6) }];
  const res = computeCashReceived({ receipts: [], invoices, cashMemos: memos, proformas: [], bounds: dec });
  assert.equal(res.total, 3800);
  assert.equal(res.fromBills, 3800);
});

test('unallocated and voided money', () => {
  const receipts = [
    normalizeReceipt({ id: 'u', linked_document_type: 'none', linked_document_id: '', amount: 2000, date: '2026-12-03' }),
    normalizeReceipt({ id: 'v', linked_document_type: 'none', linked_document_id: '', amount: 999, date: '2026-12-03', status: 'voided' }),
  ];
  const res = computeCashReceived({ receipts, invoices: [], cashMemos: [], proformas: [], bounds: dec });
  assert.equal(res.total, 2000);
  assert.equal(res.advances, 2000);
  const held = computeAdvancesHeld(receipts, [], []);
  assert.equal(held.total, 2000);
  assert.equal(held.unallocated, 2000);
});

test('advances held excludes converted quotations and proformas', () => {
  const receipts = [
    normalizeReceipt({ id: '1', linked_document_type: 'quotation', linked_document_id: 'q-open', amount: 1000, date: '2026-12-01' }),
    normalizeReceipt({ id: '2', linked_document_type: 'quotation', linked_document_id: 'q-done', amount: 500, date: '2026-12-01' }),
    normalizeReceipt({ id: '3', linked_document_type: 'proforma_invoice', linked_document_id: 'p-open', amount: 300, date: '2026-12-01' }),
    normalizeReceipt({ id: '4', linked_document_type: 'invoice', linked_document_id: 'i', amount: 9999, date: '2026-12-01' }),
  ];
  const held = computeAdvancesHeld(receipts, [{ id: 'q-open', status: 'sent' }, { id: 'q-done', status: 'converted' }], [{ id: 'p-open', status: 'finalized' }]);
  assert.deepEqual(held, { total: 1300, count: 2, onQuotations: 1000, onProformas: 300, unallocated: 0 });
});

test('proforma payment counts once after conversion to invoice', () => {
  const receipts = [normalizeReceipt({ id: 'p', linked_document_type: 'invoice', linked_document_id: 'inv', proforma_id: 'pi', amount: 4000, date: '2026-12-02' })];
  const proformas = [{ id: 'pi', grand_total: 10000, balance_amount: 6000, payment_status: 'partial', status: 'converted', created_at: ts(2026, 12, 1) }];
  const invoices = [{ id: 'inv', grand_total: 10000, balance_amount: 6000, payment_status: 'partial', linked_proforma_id: 'pi', created_at: ts(2026, 12, 9) }];
  assert.equal(computeCashReceived({ receipts, invoices, cashMemos: [], proformas, bounds: dec }).total, 4000);
});

test('proforma carries its balance to the invoice instead of "paid"', () => {
  assert.deepEqual(proformaCarryOver({ grand_total: 10000, balance_amount: 6000, payment_status: 'partial' }), { payment_status: 'partial', balance_amount: 6000 });
  assert.deepEqual(proformaCarryOver({ grand_total: 10000, advance_amount: 2500 }), { payment_status: 'partial', balance_amount: 7500 });
  assert.deepEqual(proformaCarryOver({ grand_total: 10000 }), { payment_status: 'unpaid', balance_amount: 10000 });
  assert.deepEqual(proformaCarryOver({ grand_total: 10000, payment_status: 'paid', balance_amount: 0 }), { payment_status: 'paid', balance_amount: 0 });
  assert.equal(statusFromBalance(100, 0), 'paid');
});

test('an advance moves draft/sent quotations to accepted, never others', () => {
  assert.equal(shouldAcceptOnAdvance({ status: 'sent' }), true);
  assert.equal(shouldAcceptOnAdvance({ status: 'draft' }), true);
  assert.equal(shouldAcceptOnAdvance({}), true);
  assert.equal(shouldAcceptOnAdvance({ status: 'accepted' }), false);
  assert.equal(shouldAcceptOnAdvance({ status: 'converted' }), false);
  assert.equal(shouldAcceptOnAdvance({ status: 'sent', conversion_status: 'converted' }), false);
  assert.equal(shouldAcceptOnAdvance({ status: 'rejected' }), false);
  assert.equal(shouldAcceptOnAdvance({ status: 'convert_requested' }), false);
});
