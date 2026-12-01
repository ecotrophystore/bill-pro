import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTransaction,
  buildReconciledBills,
  checkMonthlyStatementCoverage,
  evaluateAutomaticMatches,
  buildMonthlyReconciliationReport,
  renderMonthlyReportEmailHtml,
  extractGstReconciliationPackage,
  renderGstAdminReviewEmailHtml,
  renderGstAuditorForwardEmailHtml
} from './reconciliationEngine';
import { canAccessRoute } from '../config/roleAccess';

test('Partial payment on ₹10,000 invoice with ₹5,000 payment stays Partial with ₹5,000 outstanding', () => {
  const invoices = [
    {
      id: 'inv-1',
      number: 'ECO/2026/0101',
      customer_name: 'Apex Trophy Mart',
      custom_date: '2026-10-05',
      grand_total: 10000,
      advance_amount: 0,
      balance_amount: 10000,
      payment_status: 'unpaid',
      status: 'finalized',
    },
    {
      id: 'inv-2',
      number: 'ECO/2026/0102',
      customer_name: 'Beacon Academy',
      custom_date: '2026-10-12',
      grand_total: 8000,
      advance_amount: 0,
      balance_amount: 8000,
      payment_status: 'unpaid',
      status: 'finalized',
    },
  ];

  const txns = [
    normalizeTransaction({
      id: 'tx-1',
      bank_transaction_id: 'b_tx_1',
      date: '2026-10-10',
      amount: 5000,
      description: 'NEFT/Apex Trophy Mart/ECO/2026/0101',
      type: 'credit',
      match_status: 'matched',
      matched_id: 'inv-1',
      matched_entity_type: 'invoice',
      matched_amount: 5000,
    }),
    // Bank-only transaction with NO bill
    normalizeTransaction({
      id: 'tx-bank-only',
      bank_transaction_id: 'b_tx_2',
      date: '2026-10-15',
      amount: 1200,
      description: 'BANK SMS CHARGES',
      type: 'debit',
      match_status: 'unmatched',
    }),
  ];

  const { purchaseBills, expenseBills, salesInvoices } = buildReconciledBills([], [], invoices, txns);

  // Only actual bills appear; bank-only tx does not fabricate a bill
  assert.equal(purchaseBills.length, 0);
  assert.equal(expenseBills.length, 0);
  assert.equal(salesInvoices.length, 2);

  const inv1 = salesInvoices.find((i) => i.id === 'inv-1')!;
  assert.equal(inv1.totalAmount, 10000);
  assert.equal(inv1.amountPaidOrReceived, 5000);
  assert.equal(inv1.outstandingBalance, 5000);
  assert.equal(inv1.paymentStatus, 'Partial');
  assert.equal(inv1.linkedTransactions.length, 1);

  // Unpaid invoice without matching payment remains visible as Unpaid
  const inv2 = salesInvoices.find((i) => i.id === 'inv-2')!;
  assert.equal(inv2.amountPaidOrReceived, 0);
  assert.equal(inv2.outstandingBalance, 8000);
  assert.equal(inv2.paymentStatus, 'Unpaid');
  assert.equal(inv2.linkedTransactions.length, 0);
});

test('Auto-matcher separates confident matches from uncertain bank-only transactions', () => {
  const purchases = [
    {
      id: 'pur-1',
      vendor: { name: 'Kaveri Wood Works' },
      invoice: { invoice_number: 'KW-8841', invoice_date: '2026-10-03' },
      grandTotal: 15000,
      status: 'submitted',
    },
  ];
  const expenses = [
    {
      id: 'exp-1',
      billNo: 'EXP-4402',
      date: '2026-10-08',
      member: 'Ramesh Kumar',
      purpose: 'Courier Dispatch',
      requested: 2500,
      paid: 0,
    },
  ];
  const invoices = [
    {
      id: 'inv-1',
      number: 'ECO/2026/0200',
      customer_name: 'St Xaviers College',
      custom_date: '2026-10-02',
      grand_total: 10000,
      advance_amount: 0,
      balance_amount: 10000,
      payment_status: 'unpaid',
      status: 'finalized',
    },
  ];

  const txns = [
    normalizeTransaction({
      id: 'tx-clear-invoice',
      date: '2026-10-06',
      amount: 5000,
      description: 'UPI CR St Xaviers College ECO/2026/0200',
      type: 'credit',
      match_status: 'pending_review',
    }),
    normalizeTransaction({
      id: 'tx-clear-purchase',
      date: '2026-10-07',
      amount: 15000,
      description: 'IMPS Kaveri Wood Works KW-8841',
      type: 'debit',
      match_status: 'pending_review',
    }),
    // Uncertain transaction (same amount as expense, but unknown generic narration — must NOT be forced!)
    normalizeTransaction({
      id: 'tx-uncertain',
      date: '2026-10-09',
      amount: 2500,
      description: 'ATM CASH WITHDRAWAL 9921',
      type: 'debit',
      match_status: 'pending_review',
    }),
  ];

  const reconciled = buildReconciledBills(purchases, expenses, invoices, txns);
  const { autoMatches } = evaluateAutomaticMatches(
    txns,
    reconciled.purchaseBills,
    reconciled.expenseBills,
    reconciled.salesInvoices
  );

  assert.equal(autoMatches.length, 2);
  assert.equal(autoMatches.some((m) => m.transactionId === 'tx-clear-invoice' && m.billId === 'inv-1' && m.matchAmount === 5000), true);
  assert.equal(autoMatches.some((m) => m.transactionId === 'tx-clear-purchase' && m.billId === 'pur-1'), true);
  // Uncertain ATM withdrawal MUST NOT be forced into matching Expense EXP-4402
  assert.equal(autoMatches.some((m) => m.transactionId === 'tx-uncertain'), false);
});

test('Statement coverage checks required month rather than just any uploaded file', () => {
  const septemberLogOnly = [
    {
      id: 'log-sep',
      bank_name: 'HDFC Bank',
      start_date: '2026-09-01',
      end_date: '2026-09-30',
      covered_months: ['2026-09'],
    },
  ];

  const sepCheck = checkMonthlyStatementCoverage(septemberLogOnly, 2026, 9);
  assert.equal(sepCheck.isCovered, true);
  assert.equal(sepCheck.missingMessage, null);

  // October MUST still be reported as missing even though September file exists
  const octCheck = checkMonthlyStatementCoverage(septemberLogOnly, 2026, 10);
  assert.equal(octCheck.isCovered, false);
  assert.equal(octCheck.status, 'missing');
  assert.equal(octCheck.missingMessage, 'Please upload your bank statement for October 2026 to complete bill reconciliation.');

  // Partial October coverage (Oct 1 - Oct 10) is NOT full coverage
  const partialOctLogs = [
    ...septemberLogOnly,
    {
      id: 'log-oct-part',
      bank_name: 'HDFC Bank',
      start_date: '2026-10-01',
      end_date: '2026-10-10',
    },
  ];
  const octPartialCheck = checkMonthlyStatementCoverage(partialOctLogs, 2026, 10);
  assert.equal(octPartialCheck.isCovered, false);
  assert.equal(octPartialCheck.status, 'partial');

  // Full October statement clears the reminder
  const fullOctLogs = [
    ...septemberLogOnly,
    {
      id: 'log-oct-full',
      bank_name: 'HDFC Bank',
      start_date: '2026-10-01',
      end_date: '2026-10-31',
      covered_months: ['2026-10'],
    },
  ];
  const octFullCheck = checkMonthlyStatementCoverage(fullOctLogs, 2026, 10);
  assert.equal(octFullCheck.isCovered, true);
  assert.equal(octFullCheck.missingMessage, null);
});

test('Monthly report filters bills by month/year and builds separate sections for email', () => {
  const purchases = [
    { id: 'p-oct', vendor: { name: 'Vendor A' }, invoice: { invoice_number: 'PUR-1', invoice_date: '2026-10-15' }, grandTotal: 4000 },
    { id: 'p-sep', vendor: { name: 'Vendor B' }, invoice: { invoice_number: 'PUR-0', invoice_date: '2026-09-15' }, grandTotal: 9000 },
  ];
  const expenses = [
    { id: 'e-oct', billNo: 'EXP-1', date: '2026-10-18', member: 'Staff A', requested: 1500, paid: 1500 },
  ];
  const invoices = [
    { id: 'i-oct', number: 'ECO-1', customer_name: 'Client A', custom_date: '2026-10-20', grand_total: 12000, balance_amount: 12000 },
  ];

  const reconciled = buildReconciledBills(purchases, expenses, invoices, []);
  const report = buildMonthlyReconciliationReport(
    2026,
    10,
    reconciled.purchaseBills,
    reconciled.expenseBills,
    reconciled.salesInvoices,
    [{ start_date: '2026-10-01', end_date: '2026-10-31', covered_months: ['2026-10'] }]
  );

  assert.equal(report.purchaseBills.length, 1);
  assert.equal(report.purchaseBills[0].billNumber, 'PUR-1');
  assert.equal(report.expenseBills.length, 1);
  assert.equal(report.salesInvoices.length, 1);

  const email = renderMonthlyReportEmailHtml(report, 'EcoTrophy');
  assert.match(email.subject, /October 2026/);
  assert.match(email.html, /Purchase Bills/);
  assert.match(email.html, /Expense Bills/);
  assert.match(email.html, /Sales Invoices/);
  assert.match(email.html, /PUR-1/);
  assert.match(email.html, /EXP-1/);
  assert.match(email.html, /ECO-1/);
});

test('Multi-installment payments settle invoice cleanly and orphan bank transactions do not fabricate bills', () => {
  const invoices = [
    {
      id: 'inv-split',
      number: 'ECO/2026/0501',
      customer_name: 'Delta Sports Club',
      custom_date: '2026-10-10',
      grand_total: 10000,
      advance_amount: 0,
      balance_amount: 10000,
    },
  ];

  const txns = [
    normalizeTransaction({
      id: 'tx-part-1',
      date: '2026-10-11',
      amount: 5000,
      description: 'NEFT Delta Sports Club',
      type: 'credit',
      match_status: 'matched',
      matched_entity_type: 'invoice',
      matched_id: 'inv-split',
      matched_amount: 5000,
    }),
    normalizeTransaction({
      id: 'tx-part-2',
      date: '2026-10-19',
      amount: 5000,
      description: 'IMPS Delta Sports Club final',
      type: 'credit',
      match_status: 'matched',
      matched_entity_type: 'invoice',
      matched_id: 'inv-split',
      matched_amount: 5000,
    }),
    normalizeTransaction({
      id: 'tx-no-bill',
      date: '2026-10-21',
      amount: 450,
      description: 'BANK SMS CHARGE',
      type: 'debit',
      match_status: 'pending_review',
    }),
  ];

  const reconciled = buildReconciledBills([], [], invoices, txns);
  assert.equal(reconciled.salesInvoices.length, 1);
  assert.equal(reconciled.purchaseBills.length, 0);
  assert.equal(reconciled.expenseBills.length, 0);

  const settled = reconciled.salesInvoices[0];
  assert.equal(settled.amountPaidOrReceived, 10000);
  assert.equal(settled.outstandingBalance, 0);
  assert.equal(settled.paymentStatus, 'Paid');
  assert.equal(settled.linkedTransactions.length, 2);
});

test('Bank Reconciliation route remains restricted to Admin and Accounts roles', () => {
  assert.equal(canAccessRoute('admin', '/reconciliation'), true);
  assert.equal(canAccessRoute('accounts', '/reconciliation'), true);
  assert.equal(canAccessRoute('sales', '/reconciliation'), false);
  assert.equal(canAccessRoute('hr', '/reconciliation'), false);
  assert.equal(canAccessRoute('user', '/reconciliation'), false);
});

test('Statement upload separates sales invoices from purchase invoices and isolates ONLY GST invoices', () => {
  const salesInvoices = [
    // GST Sales Invoice 1 (With GST tax total and customer GSTIN)
    {
      id: 'inv-gst-1',
      number: 'ECO/2026/0501',
      customer_name: 'Metro Trophy Corp',
      customer_gstin: '33AABCT1234F1Z5',
      custom_date: '2026-10-04',
      grand_total: 11800,
      subtotal: 10000,
      cgst: 900,
      sgst_igst: 900,
      tax_total: 1800,
      is_gst: true,
      status: 'finalized',
    },
    // GST Sales Invoice 2 (With GST flag)
    {
      id: 'inv-gst-2',
      number: 'ECO/2026/0502',
      customer_name: 'St. Xavier School',
      custom_date: '2026-10-18',
      grand_total: 5900,
      subtotal: 5000,
      cgst: 450,
      sgst_igst: 450,
      tax_total: 900,
      is_gst: true,
      status: 'finalized',
    },
    // Non-GST Cash Memo (Should be EXCLUDED from GST review schedule)
    {
      id: 'memo-non-gst',
      number: 'MEMO/2026/0012',
      customer_name: 'Walk-in Cash Customer',
      custom_date: '2026-10-20',
      grand_total: 2500,
      subtotal: 2500,
      tax_total: 0,
      is_gst: false,
      status: 'finalized',
    },
    // Cancelled Invoice (Should be EXCLUDED)
    {
      id: 'inv-cancelled',
      number: 'ECO/2026/0503',
      customer_name: 'Cancelled Order',
      custom_date: '2026-10-22',
      grand_total: 10000,
      tax_total: 1800,
      is_gst: true,
      status: 'cancelled',
    },
  ];

  const purchases = [
    // GST Purchase Invoice 1 (With taxAmount and vendor GSTIN)
    {
      id: 'pur-gst-1',
      invoice: {
        invoice_number: 'SUP/2026/881',
        invoice_date: '2026-10-08',
      },
      vendor: {
        name: 'Apex Raw Metals & Acrylics',
        gst_number: '33AAAPL9999M1ZQ',
      },
      grandTotal: 7080,
      taxAmount: 1080,
      status: 'submitted',
    },
    // Non-GST / Exempt Purchase (Should be EXCLUDED)
    {
      id: 'pur-local-cash',
      invoice: {
        invoice_number: 'PETTY/101',
        invoice_date: '2026-10-15',
      },
      vendor: {
        name: 'Local Packing Materials Stall',
      },
      grandTotal: 1200,
      taxAmount: 0,
      status: 'cleared',
    },
  ];

  const pkg = extractGstReconciliationPackage(salesInvoices, purchases, 2026, 10);

  // 1. Separation and filtering verification
  assert.equal(pkg.monthKey, '2026-10');
  assert.equal(pkg.salesGstInvoices.length, 2, 'Should include exactly 2 GST sales invoices');
  assert.equal(pkg.purchaseGstInvoices.length, 1, 'Should include exactly 1 GST purchase invoice');
  assert.equal(pkg.nonGstSalesCount, 1, 'Should filter out 1 non-GST sales memo');
  assert.equal(pkg.nonGstPurchaseCount, 1, 'Should filter out 1 non-GST purchase');

  // 2. Sales Totals
  assert.equal(pkg.salesSummary.grandTotal, 17700);
  assert.equal(pkg.salesSummary.taxableAmount, 15000);
  assert.equal(pkg.salesSummary.taxTotal, 2700);
  assert.equal(pkg.salesSummary.cgst, 1350);
  assert.equal(pkg.salesSummary.sgst, 1350);

  // 3. Purchase Totals (ITC)
  assert.equal(pkg.purchaseSummary.grandTotal, 7080);
  assert.equal(pkg.purchaseSummary.taxableAmount, 6000);
  assert.equal(pkg.purchaseSummary.taxTotal, 1080);

  // 4. Net GST Liability (Output 2700 - Input 1080 = 1620)
  assert.equal(pkg.netGstLiability, 1620);
});

test('GST Admin Review Email and Auditor Forward Email generate correct separation and approval banners', () => {
  const salesInvoices = [
    {
      id: 'inv-1',
      number: 'ECO/2026/099',
      customer_name: 'Pioneer Trophies',
      customer_gstin: '33AABCP1111Q1Z1',
      custom_date: '2026-10-05',
      grand_total: 11800,
      subtotal: 10000,
      cgst: 900,
      sgst_igst: 900,
      tax_total: 1800,
      is_gst: true,
      status: 'finalized',
    },
  ];

  const purchases = [
    {
      id: 'pur-1',
      invoice: { invoice_number: 'BILL-441', invoice_date: '2026-10-09' },
      vendor: { name: 'Wood Shield Crafts', gst_number: '33AAACW2222R1Z2' },
      grandTotal: 5900,
      taxAmount: 900,
      status: 'submitted',
    },
  ];

  const pkg = extractGstReconciliationPackage(salesInvoices, purchases, 2026, 10);

  // Admin Review Email
  const adminEmail = renderGstAdminReviewEmailHtml(pkg, 'EcoTrophy Store');
  assert.match(adminEmail.subject, /\[Action Required\] Review GST Invoices/);
  assert.match(adminEmail.html, /ADMIN REVIEW REQUIRED/);
  assert.match(adminEmail.html, /These invoices will NOT be forwarded to the auditor until you approve them/);
  assert.match(adminEmail.html, /Pioneer Trophies/);
  assert.match(adminEmail.html, /Wood Shield Crafts/);

  // Auditor Forward Email (Sent only after admin approval)
  const auditorEmail = renderGstAuditorForwardEmailHtml(pkg, 'EcoTrophy Store', {
    approvedBy: 'admin@ecotrophy.in',
    approvedAt: '2026-10-31',
    notes: 'Reconciled with bank statement. Approved for October GSTR filing.',
  });
  assert.match(auditorEmail.subject, /\[Auditor Copy\] Approved GST Invoices Reconciliation/);
  assert.match(auditorEmail.html, /APPROVED FOR AUDIT & GST FILING/);
  assert.match(auditorEmail.html, /Approved by <strong>admin@ecotrophy\.in<\/strong>/);
  assert.match(auditorEmail.html, /Reconciled with bank statement/);
  assert.match(auditorEmail.html, /GSTR-1 Outward Supplies/);
  assert.match(auditorEmail.html, /GSTR-2B\/3B Inward Supplies/);
});
