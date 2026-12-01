import type { StatementUploadLog } from '../types';

export type BillKind = 'purchase' | 'expense' | 'invoice';
export type BillPaymentStatus = 'Paid' | 'Partial' | 'Unpaid';

export interface LinkedTransactionSummary {
  id: string;
  bank_transaction_id: string;
  date: Date | null;
  dateStr: string;
  description: string;
  reference_number: string;
  amount: number;
  type: 'credit' | 'debit';
}

export interface ReconciledBill {
  id: string;
  kind: BillKind;
  billNumber: string;
  billDate: Date | null;
  billDateStr: string;
  monthKey: string;
  partyName: string;
  purposeOrNotes?: string;
  totalAmount: number;
  basePaidAmount: number;
  bankPaidAmount: number;
  amountPaidOrReceived: number;
  outstandingBalance: number;
  paymentStatus: BillPaymentStatus;
  linkedTransactions: LinkedTransactionSummary[];
  rawRecord: any;
}

export interface NormalizedTransaction {
  id: string;
  bank_transaction_id: string;
  date: Date | null;
  dateStr: string;
  monthKey: string;
  amount: number;
  description: string;
  reference_number: string;
  type: 'credit' | 'debit';
  match_status: 'matched' | 'unmatched' | 'pending_review' | 'approved_advance' | 'approved_expense' | 'ignored';
  matched_id?: string;
  matched_entity_type?: BillKind;
  matched_amount?: number;
  category?: string;
  confidence_score?: number;
  match_explanation?: string;
  metadata?: {
    suggested_doc_id?: string;
    suggested_doc_type?: BillKind;
    suggestion_reason?: string;
  };
  rawRecord: any;
}

export interface StatementCoverageResult {
  monthKey: string;
  monthLabel: string;
  isCovered: boolean;
  status: 'covered' | 'partial' | 'missing';
  coveragePercent: number;
  coveredDays: number;
  totalDaysInMonth: number;
  matchingLogs: StatementUploadLog[];
  missingMessage: string | null;
}

export interface AutoMatchProposal {
  transactionId: string;
  billId: string;
  billKind: BillKind;
  billNumber: string;
  matchAmount: number;
  confidence: number;
  reason: string;
}

export interface SuggestionProposal {
  transactionId: string;
  billId: string;
  billKind: BillKind;
  confidence: number;
  reason: string;
}

export interface SectionReportSummary {
  count: number;
  totalAmount: number;
  paidOrReceivedAmount: number;
  outstandingBalance: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
}

export interface MonthlyReconciliationReportData {
  monthKey: string;
  monthLabel: string;
  year: number;
  month: number;
  coverage: StatementCoverageResult;
  purchaseBills: ReconciledBill[];
  expenseBills: ReconciledBill[];
  salesInvoices: ReconciledBill[];
  purchaseSummary: SectionReportSummary;
  expenseSummary: SectionReportSummary;
  invoiceSummary: SectionReportSummary;
}

export interface ReconciliationSettings {
  recipientEmail: string;
  adminEmail?: string;
  auditorEmail?: string;
  reportDeliveryDay: number; // 1..28
  statementReminderDay: number; // 1..28
  updatedAt?: any;
  updatedBy?: string;
}

export const DEFAULT_RECONCILIATION_SETTINGS: ReconciliationSettings = {
  recipientEmail: '',
  adminEmail: '',
  auditorEmail: '',
  reportDeliveryDay: 7,
  statementReminderDay: 5,
};

export function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function parseAnyDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val?.toDate === 'function') {
    const d = val.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  }
  if (typeof val?.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'number') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    // Check YYYY-MM-DD
    const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]) - 1;
      const d = Number(isoMatch[3]);
      const parsed = new Date(y, m, d, 12, 0, 0);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    // Check DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyMatch) {
      const d = Number(dmyMatch[1]);
      const m = Number(dmyMatch[2]) - 1;
      const y = Number(dmyMatch[3]);
      const parsed = new Date(y, m, d, 12, 0, 0);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    const fallback = new Date(trimmed);
    return isNaN(fallback.getTime()) ? null : fallback;
  }
  return null;
}

export function toMonthKey(date: Date | null): string {
  if (!date) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function makeMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function formatMonthLabel(year: number, month: number): string {
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function formatDateShort(date: Date | null): string {
  if (!date) return 'N/A';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function computePaymentStatus(totalAmount: number, paidAmount: number): BillPaymentStatus {
  const total = round2(totalAmount);
  const paid = round2(paidAmount);
  if (total <= 0) return paid > 0 ? 'Paid' : 'Unpaid';
  const balance = round2(Math.max(0, total - paid));
  if (balance <= 0.01) return 'Paid';
  if (paid > 0.01) return 'Partial';
  return 'Unpaid';
}

export function normalizeTransaction(raw: any): NormalizedTransaction {
  const dateObj = parseAnyDate(raw.date || raw.created_at);
  const rawStatus = raw.match_status || 'pending_review';
  const matchedId = raw.matched_id || raw.linked_document_id || undefined;
  let matchedType: BillKind | undefined = raw.matched_entity_type;
  if (!matchedType && raw.linked_document_type) {
    if (raw.linked_document_type === 'invoice' || raw.linked_document_type === 'purchase' || raw.linked_document_type === 'expense') {
      matchedType = raw.linked_document_type;
    }
  }

  return {
    id: raw.id,
    bank_transaction_id: raw.bank_transaction_id || raw.id,
    date: dateObj,
    dateStr: formatDateShort(dateObj),
    monthKey: toMonthKey(dateObj),
    amount: round2(Number(raw.amount || 0)),
    description: raw.description || '',
    reference_number: raw.reference_number || raw.reference || '',
    type: raw.type === 'debit' ? 'debit' : 'credit',
    match_status: rawStatus,
    matched_id: matchedId,
    matched_entity_type: matchedType,
    matched_amount: raw.matched_amount !== undefined ? round2(Number(raw.matched_amount)) : undefined,
    category: raw.category,
    confidence_score: raw.confidence_score,
    match_explanation: raw.match_explanation,
    metadata: raw.metadata,
    rawRecord: raw,
  };
}

export function buildReconciledBills(
  purchasesRaw: any[],
  expensesRaw: any[],
  invoicesRaw: any[],
  transactions: NormalizedTransaction[]
): {
  purchaseBills: ReconciledBill[];
  expenseBills: ReconciledBill[];
  salesInvoices: ReconciledBill[];
} {
  // Index matched transactions by `${kind}:${billId}`
  const txnsByBill = new Map<string, LinkedTransactionSummary[]>();

  for (const tx of transactions) {
    if (tx.match_status === 'matched' && tx.matched_id) {
      const inferredKind: BillKind =
        tx.matched_entity_type || (tx.type === 'credit' ? 'invoice' : 'purchase');
      const key = `${inferredKind}:${tx.matched_id}`;
      const list = txnsByBill.get(key) || [];
      list.push({
        id: tx.id,
        bank_transaction_id: tx.bank_transaction_id,
        date: tx.date,
        dateStr: tx.dateStr,
        description: tx.description,
        reference_number: tx.reference_number,
        amount: tx.matched_amount !== undefined ? tx.matched_amount : tx.amount,
        type: tx.type,
      });
      txnsByBill.set(key, list);
    }
  }

  // 1. Purchase Bills (strictly from `purchases` collection)
  const purchaseBills: ReconciledBill[] = purchasesRaw.map((p) => {
    const billDate = parseAnyDate(p.invoice?.invoice_date || p.date || p.createdAt || p.created_at);
    const totalAmount = round2(Number(p.grandTotal ?? p.amount ?? 0));
    const linked = txnsByBill.get(`purchase:${p.id}`) || [];
    const bankPaidAmount = round2(linked.reduce((sum, t) => sum + t.amount, 0));

    let basePaidAmount = 0;
    if (p.reconciled_bank_amount !== undefined) {
      basePaidAmount = round2(Number(p.manual_paid_amount || 0));
    } else if (p.paid_amount !== undefined) {
      basePaidAmount = round2(Number(p.paid_amount || 0));
    } else if (linked.length === 0 && (p.status === 'cleared' || p.payment_status === 'paid')) {
      basePaidAmount = totalAmount;
    }

    const amountPaidOrReceived = round2(basePaidAmount + bankPaidAmount);
    const outstandingBalance = round2(Math.max(0, totalAmount - amountPaidOrReceived));
    const paymentStatus = computePaymentStatus(totalAmount, amountPaidOrReceived);

    return {
      id: p.id,
      kind: 'purchase',
      billNumber: p.invoice?.invoice_number || p.reference || p.id.slice(0, 8),
      billDate,
      billDateStr: formatDateShort(billDate),
      monthKey: toMonthKey(billDate),
      partyName: (typeof p.vendor === 'string' ? p.vendor : p.vendor?.name) || 'Unknown Vendor',
      purposeOrNotes: p.category || '',
      totalAmount,
      basePaidAmount,
      bankPaidAmount,
      amountPaidOrReceived,
      outstandingBalance,
      paymentStatus,
      linkedTransactions: linked,
      rawRecord: p,
    };
  });

  // 2. Expense Bills (strictly from `expenses` collection)
  const expenseBills: ReconciledBill[] = expensesRaw.map((e) => {
    const billDate = parseAnyDate(e.date || e.created_at);
    const totalAmount = round2(Number(e.requested || e.paid || e.amount || 0));
    const linked = txnsByBill.get(`expense:${e.id}`) || [];
    const bankPaidAmount = round2(linked.reduce((sum, t) => sum + t.amount, 0));

    let basePaidAmount = 0;
    if (e.reconciled_bank_amount !== undefined) {
      basePaidAmount = round2(Number(e.manual_paid_amount || 0));
    } else if (linked.length > 0) {
      basePaidAmount = round2(Number(e.manual_paid_amount ?? 0));
    } else {
      basePaidAmount = round2(Number(e.paid || 0));
    }

    const amountPaidOrReceived = round2(basePaidAmount + bankPaidAmount);
    const outstandingBalance = round2(Math.max(0, totalAmount - amountPaidOrReceived));
    const paymentStatus = computePaymentStatus(totalAmount, amountPaidOrReceived);

    return {
      id: e.id,
      kind: 'expense',
      billNumber: e.billNo || `EXP-${e.id.slice(0, 6).toUpperCase()}`,
      billDate,
      billDateStr: formatDateShort(billDate),
      monthKey: toMonthKey(billDate),
      partyName: e.member || e.vendor || 'Expense Entry',
      purposeOrNotes: e.purpose || e.notes || '',
      totalAmount,
      basePaidAmount,
      bankPaidAmount,
      amountPaidOrReceived,
      outstandingBalance,
      paymentStatus,
      linkedTransactions: linked,
      rawRecord: e,
    };
  });

  // 3. Sales Invoices (strictly from `invoices` collection, excluding cancelled)
  const salesInvoices: ReconciledBill[] = invoicesRaw
    .filter((inv) => inv.status !== 'cancelled')
    .map((inv) => {
      const billDate = parseAnyDate(inv.custom_date || inv.created_at);
      const totalAmount = round2(Number(inv.grand_total || 0));
      const linked = txnsByBill.get(`invoice:${inv.id}`) || [];
      const bankPaidAmount = round2(linked.reduce((sum, t) => sum + t.amount, 0));

      let basePaidAmount = 0;
      if (inv.reconciled_bank_amount !== undefined) {
        basePaidAmount = round2(Number(inv.manual_paid_amount || 0));
      } else if (linked.length > 0) {
        // Legacy protection: avoid counting an un-split balance_amount if old matchTransaction set payment_status='paid'
        basePaidAmount = round2(Number(inv.advance_amount || 0));
      } else if (inv.balance_amount !== undefined) {
        basePaidAmount = round2(Math.max(0, totalAmount - Number(inv.balance_amount)));
      } else {
        basePaidAmount = round2(Number(inv.advance_amount || 0));
      }

      const amountPaidOrReceived = round2(basePaidAmount + bankPaidAmount);
      const outstandingBalance = round2(Math.max(0, totalAmount - amountPaidOrReceived));
      const paymentStatus = computePaymentStatus(totalAmount, amountPaidOrReceived);

      return {
        id: inv.id,
        kind: 'invoice',
        billNumber: inv.number || inv.id.slice(0, 8),
        billDate,
        billDateStr: formatDateShort(billDate),
        monthKey: toMonthKey(billDate),
        partyName: inv.customer_name || 'Customer',
        purposeOrNotes: '',
        totalAmount,
        basePaidAmount,
        bankPaidAmount,
        amountPaidOrReceived,
        outstandingBalance,
        paymentStatus,
        linkedTransactions: linked,
        rawRecord: inv,
      };
    });

  return { purchaseBills, expenseBills, salesInvoices };
}

/**
 * Checks whether uploaded statements cover the specified year & month.
 * Evaluates explicit month tags (`statement_month`, `covered_months`) and date-range interval coverage.
 */
export function checkMonthlyStatementCoverage(
  logs: any[],
  year: number,
  month: number
): StatementCoverageResult {
  const monthKey = makeMonthKey(year, month);
  const monthLabel = formatMonthLabel(year, month);
  const monthStart = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const totalDaysInMonth = new Date(year, month, 0).getDate();
  const monthEnd = new Date(year, month - 1, totalDaysInMonth, 23, 59, 59, 999);

  const matchingLogs: StatementUploadLog[] = [];
  let explicitlyCovered = false;
  const coveredDaySet = new Set<number>();

  for (const log of logs) {
    const start = parseAnyDate(log.start_date);
    const end = parseAnyDate(log.end_date);

    const hasExplicitMonth =
      log.statement_month === monthKey ||
      (Array.isArray(log.covered_months) && log.covered_months.includes(monthKey));

    let overlaps = false;
    if (start && end) {
      const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0);
      const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);

      if (startDay.getTime() <= monthEnd.getTime() && endDay.getTime() >= monthStart.getTime()) {
        overlaps = true;
        // Mark every covered calendar day inside this month
        for (let d = 1; d <= totalDaysInMonth; d++) {
          const dayTime = new Date(year, month - 1, d, 12, 0, 0).getTime();
          if (dayTime >= startDay.getTime() && dayTime <= endDay.getTime()) {
            coveredDaySet.add(d);
          }
        }
      }
    }

    if (hasExplicitMonth || overlaps) {
      matchingLogs.push(log);
      if (hasExplicitMonth) {
        explicitlyCovered = true;
      }
    }
  }

  const coveredDays = explicitlyCovered ? totalDaysInMonth : coveredDaySet.size;
  const coveragePercent = Math.min(100, Math.round((coveredDays / totalDaysInMonth) * 100));

  // Consider covered if explicitly covering the month OR >= 80% of calendar days in that month are spanned
  const isCovered = explicitlyCovered || coveragePercent >= 80;
  const status: 'covered' | 'partial' | 'missing' = isCovered
    ? 'covered'
    : matchingLogs.length > 0
    ? 'partial'
    : 'missing';

  return {
    monthKey,
    monthLabel,
    isCovered,
    status,
    coveragePercent,
    coveredDays,
    totalDaysInMonth,
    matchingLogs,
    missingMessage: isCovered
      ? null
      : `Please upload your bank statement for ${monthLabel} to complete bill reconciliation.`,
  };
}

function normalizeMatchText(str: string): string {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeCompactCode(str: string): string {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Compares unmatched/pending bank transactions against existing bills WITHOUT forcing uncertain matches.
 */
export function evaluateAutomaticMatches(
  transactions: NormalizedTransaction[],
  purchaseBills: ReconciledBill[],
  expenseBills: ReconciledBill[],
  salesInvoices: ReconciledBill[]
): {
  autoMatches: AutoMatchProposal[];
  suggestions: SuggestionProposal[];
} {
  const autoMatches: AutoMatchProposal[] = [];
  const suggestions: SuggestionProposal[] = [];

  // Track mutable remaining balances across the pass so multi-installment matches don't over-allocate
  const remainingBalanceMap = new Map<string, number>();
  [...purchaseBills, ...expenseBills, ...salesInvoices].forEach((b) => {
    remainingBalanceMap.set(`${b.kind}:${b.id}`, b.outstandingBalance);
  });

  const sortedTxns = [...transactions]
    .filter((tx) => tx.match_status === 'pending_review' || tx.match_status === 'unmatched')
    .sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0));

  for (const tx of sortedTxns) {
    if (tx.amount <= 0) continue;

    const candidatesPool: ReconciledBill[] =
      tx.type === 'credit' ? salesInvoices : [...purchaseBills, ...expenseBills];

    const txText = normalizeMatchText(`${tx.description} ${tx.reference_number}`);
    const txCompact = normalizeCompactCode(`${tx.description} ${tx.reference_number}`);

    interface ScoredCandidate {
      bill: ReconciledBill;
      score: number;
      reason: string;
    }

    const scored: ScoredCandidate[] = [];

    for (const bill of candidatesPool) {
      const remBal = remainingBalanceMap.get(`${bill.kind}:${bill.id}`) ?? bill.outstandingBalance;
      if (remBal <= 0.01) continue;

      // Reject if transaction is meaningfully larger than the remaining bill balance
      if (tx.amount > remBal + 1) continue;

      let score = 0;
      const reasons: string[] = [];

      // 1. Bill/Invoice Number exact reference match
      const compactBillNo = normalizeCompactCode(bill.billNumber);
      const hasBillNumberMatch = compactBillNo.length >= 4 && txCompact.includes(compactBillNo);
      if (hasBillNumberMatch) {
        score += 0.6;
        reasons.push(`Bill/Invoice #${bill.billNumber} found in narration/ref`);
      }

      // 2. Party / Customer / Vendor Name match
      const partyTokens = normalizeMatchText(bill.partyName)
        .split(' ')
        .filter((t) => t.length >= 3 && !['ltd', 'pvt', 'inc', 'and', 'the', 'india', 'user'].includes(t));

      let matchedTokens = 0;
      for (const tok of partyTokens) {
        if (txText.includes(tok)) matchedTokens++;
      }
      const hasStrongPartyMatch =
        partyTokens.length > 0 &&
        (matchedTokens === partyTokens.length || (matchedTokens >= 1 && matchedTokens / partyTokens.length >= 0.5));

      if (hasStrongPartyMatch) {
        score += 0.35;
        reasons.push(`Party "${bill.partyName}" matched`);
      } else if (matchedTokens > 0) {
        score += 0.15;
        reasons.push(`Partial name match for "${bill.partyName}"`);
      }

      // 3. Amount Match
      const isExactAmount = Math.abs(tx.amount - remBal) <= 1;
      if (isExactAmount) {
        score += 0.35;
        reasons.push(`Exact balance match (₹${remBal.toLocaleString('en-IN')})`);
      } else if (tx.amount < remBal && (hasBillNumberMatch || hasStrongPartyMatch)) {
        score += 0.15;
        reasons.push(`Partial payment towards ₹${remBal.toLocaleString('en-IN')} balance`);
      }

      // 4. Date Window Check
      if (tx.date && bill.billDate) {
        const diffDays = (tx.date.getTime() - bill.billDate.getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays >= -7 && diffDays <= 90) {
          score += 0.1;
        } else if (diffDays < -14 || diffDays > 180) {
          score -= 0.3;
        }
      }

      // Never allow an anonymous amount-only match without either bill number or strong party name!
      const hasIdentityEvidence = hasBillNumberMatch || hasStrongPartyMatch;
      if (hasIdentityEvidence && score >= 0.5) {
        scored.push({
          bill,
          score: Math.min(1, round2(score)),
          reason: reasons.join(' • '),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) continue;

    const top = scored[0];
    const second = scored[1];
    const isUnambiguous = !second || top.score - second.score >= 0.2;

    if (top.score >= 0.85 && isUnambiguous) {
      autoMatches.push({
        transactionId: tx.id,
        billId: top.bill.id,
        billKind: top.bill.kind,
        billNumber: top.bill.billNumber,
        matchAmount: tx.amount,
        confidence: top.score,
        reason: top.reason,
      });
      const currentRem = remainingBalanceMap.get(`${top.bill.kind}:${top.bill.id}`) ?? 0;
      remainingBalanceMap.set(`${top.bill.kind}:${top.bill.id}`, round2(Math.max(0, currentRem - tx.amount)));
    } else {
      // Uncertain / ambiguous: record suggestion only, NEVER force a match
      suggestions.push({
        transactionId: tx.id,
        billId: top.bill.id,
        billKind: top.bill.kind,
        confidence: top.score,
        reason: !isUnambiguous
          ? `Multiple potential bill matches found; manual verification required (${top.reason})`
          : top.reason,
      });
    }
  }

  return { autoMatches, suggestions };
}

export function summarizeBills(bills: ReconciledBill[]): SectionReportSummary {
  return bills.reduce<SectionReportSummary>(
    (acc, b) => {
      acc.count += 1;
      acc.totalAmount = round2(acc.totalAmount + b.totalAmount);
      acc.paidOrReceivedAmount = round2(acc.paidOrReceivedAmount + b.amountPaidOrReceived);
      acc.outstandingBalance = round2(acc.outstandingBalance + b.outstandingBalance);
      if (b.paymentStatus === 'Paid') acc.paidCount += 1;
      else if (b.paymentStatus === 'Partial') acc.partialCount += 1;
      else acc.unpaidCount += 1;
      return acc;
    },
    {
      count: 0,
      totalAmount: 0,
      paidOrReceivedAmount: 0,
      outstandingBalance: 0,
      paidCount: 0,
      partialCount: 0,
      unpaidCount: 0,
    }
  );
}

export function buildMonthlyReconciliationReport(
  year: number,
  month: number,
  allPurchases: ReconciledBill[],
  allExpenses: ReconciledBill[],
  allInvoices: ReconciledBill[],
  logs: any[]
): MonthlyReconciliationReportData {
  const monthKey = makeMonthKey(year, month);
  const monthLabel = formatMonthLabel(year, month);
  const coverage = checkMonthlyStatementCoverage(logs, year, month);

  const purchaseBills = allPurchases.filter((b) => b.monthKey === monthKey);
  const expenseBills = allExpenses.filter((b) => b.monthKey === monthKey);
  const salesInvoices = allInvoices.filter((b) => b.monthKey === monthKey);

  return {
    monthKey,
    monthLabel,
    year,
    month,
    coverage,
    purchaseBills,
    expenseBills,
    salesInvoices,
    purchaseSummary: summarizeBills(purchaseBills),
    expenseSummary: summarizeBills(expenseBills),
    invoiceSummary: summarizeBills(salesInvoices),
  };
}

export function renderMonthlyReportEmailHtml(
  report: MonthlyReconciliationReportData,
  companyName = 'EcoTrophy Innovations'
): { subject: string; html: string; text: string } {
  const fmt = (n: number) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const renderSectionHtml = (title: string, partyCol: string, paidCol: string, bills: ReconciledBill[], summary: SectionReportSummary) => {
    const rowsHtml =
      bills.length === 0
        ? `<tr><td colspan="7" style="padding:12px;text-align:center;color:#607C7B;">No ${title.toLowerCase()} recorded for ${report.monthLabel}.</td></tr>`
        : bills
            .map(
              (b) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;font-weight:600;color:#004D40;">${b.billNumber}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;color:#607C7B;">${b.billDateStr}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;color:#004D40;">${b.partyName}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;font-weight:600;">${fmt(b.totalAmount)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;color:#006766;font-weight:600;">${fmt(b.amountPaidOrReceived)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;color:#894C2D;font-weight:600;">${fmt(b.outstandingBalance)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:center;font-weight:700;">${b.paymentStatus}</td>
          </tr>`
            )
            .join('');

    return `
      <div style="margin-top:24px;">
        <h2 style="color:#004D40;font-size:16px;border-bottom:2px solid #006766;padding-bottom:6px;margin-bottom:10px;">
          ${title} (${summary.count} records)
        </h2>
        <p style="font-size:12px;color:#607C7B;margin:0 0 10px 0;">
          Total: <strong>${fmt(summary.totalAmount)}</strong> | ${paidCol}: <strong>${fmt(summary.paidOrReceivedAmount)}</strong> | Outstanding: <strong>${fmt(summary.outstandingBalance)}</strong> | Paid: ${summary.paidCount}, Partial: ${summary.partialCount}, Unpaid: ${summary.unpaidCount}
        </p>
        <table style="width:100%;border-collapse:collapse;font-size:12px;background:#ffffff;">
          <thead>
            <tr style="background:#F3E9DD;color:#004D40;text-align:left;">
              <th style="padding:8px 10px;">Bill / Inv #</th>
              <th style="padding:8px 10px;">Date</th>
              <th style="padding:8px 10px;">${partyCol}</th>
              <th style="padding:8px 10px;text-align:right;">Bill Total</th>
              <th style="padding:8px 10px;text-align:right;">${paidCol}</th>
              <th style="padding:8px 10px;text-align:right;">Outstanding</th>
              <th style="padding:8px 10px;text-align:center;">Status</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  };

  const subject = `[${companyName}] Monthly Bank Reconciliation Report — ${report.monthLabel}`;

  const html = `
    <div style="font-family:Manrope,Arial,sans-serif;max-width:860px;margin:0 auto;padding:24px;background:#F3E9DD;color:#004D40;">
      <div style="background:#ffffff;padding:24px;border-radius:14px;">
        <h1 style="margin:0;font-size:20px;color:#006766;">${companyName}</h1>
        <p style="margin:4px 0 0 0;font-size:14px;color:#607C7B;">Monthly Bank Reconciliation Report — <strong>${report.monthLabel}</strong></p>

        ${renderSectionHtml('Purchase Bills', 'Vendor', 'Amount Paid', report.purchaseBills, report.purchaseSummary)}
        ${renderSectionHtml('Expense Bills', 'Payee / Member', 'Amount Paid', report.expenseBills, report.expenseSummary)}
        ${renderSectionHtml('Sales Invoices', 'Customer', 'Amount Received', report.salesInvoices, report.invoiceSummary)}

        <p style="margin-top:24px;font-size:11px;color:#607C7B;">
          Generated automatically by EcoBill Bank Reconciliation. Statement Coverage: ${report.coverage.coveragePercent}% (${report.coverage.status.toUpperCase()}).
        </p>
      </div>
    </div>
  `;

  const renderSectionText = (title: string, paidCol: string, bills: ReconciledBill[], summary: SectionReportSummary) => {
    const lines = bills.map(
      (b) => `  - ${b.billNumber} | ${b.billDateStr} | ${b.partyName} | Total: ${fmt(b.totalAmount)} | ${paidCol}: ${fmt(b.amountPaidOrReceived)} | Balance: ${fmt(b.outstandingBalance)} | ${b.paymentStatus}`
    );
    return `${title} (${summary.count})\n  Total: ${fmt(summary.totalAmount)} | ${paidCol}: ${fmt(summary.paidOrReceivedAmount)} | Outstanding: ${fmt(summary.outstandingBalance)}\n${lines.join('\n') || '  (None)'}`;
  };

  const text = `${companyName} - Monthly Bank Reconciliation Report (${report.monthLabel})\n\n${renderSectionText(
    'PURCHASE BILLS',
    'Paid',
    report.purchaseBills,
    report.purchaseSummary
  )}\n\n${renderSectionText('EXPENSE BILLS', 'Paid', report.expenseBills, report.expenseSummary)}\n\n${renderSectionText(
    'SALES INVOICES',
    'Received',
    report.salesInvoices,
    report.invoiceSummary
  )}`;

  return { subject, html, text };
}

export interface GstInvoiceItem {
  id: string;
  invoiceNumber: string;
  date: Date | null;
  dateStr: string;
  monthKey: string;
  partyName: string;
  partyGstin: string;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  taxTotal: number;
  grandTotal: number;
  paymentStatus: BillPaymentStatus;
  reconciledBankAmount: number;
  kind: 'sales' | 'purchase';
  isGst: boolean;
  rawRecord: any;
}

export interface GstSectionSummary {
  count: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  taxTotal: number;
  grandTotal: number;
}

export interface GstReconciliationPackage {
  monthKey: string;
  monthLabel: string;
  year: number;
  month: number;
  salesGstInvoices: GstInvoiceItem[];
  purchaseGstInvoices: GstInvoiceItem[];
  salesSummary: GstSectionSummary;
  purchaseSummary: GstSectionSummary;
  netGstLiability: number; // Output tax (Sales) - Input tax credit (Purchases)
  nonGstSalesCount: number;
  nonGstPurchaseCount: number;
}

/**
 * Separates sales invoices from purchase invoices and isolates ONLY invoices that include GST
 * for the specified statement period/month.
 */
export function extractGstReconciliationPackage(
  salesInvoicesRaw: any[],
  purchasesRaw: any[],
  year: number,
  month: number,
  txns: NormalizedTransaction[] = []
): GstReconciliationPackage {
  const targetMonthKey = makeMonthKey(year, month);
  const monthLabel = formatMonthLabel(year, month);

  // Map reconciled transactions to calculate exact bank amounts
  const txnsByBill = new Map<string, number>();
  txns.forEach((t) => {
    if (t.match_status === 'matched' && t.matched_id && t.matched_entity_type) {
      const k = `${t.matched_entity_type}:${t.matched_id}`;
      txnsByBill.set(k, round2((txnsByBill.get(k) || 0) + (t.matched_amount ?? t.amount)));
    }
  });

  const salesGstInvoices: GstInvoiceItem[] = [];
  let nonGstSalesCount = 0;

  for (const inv of salesInvoicesRaw) {
    if (inv.status === 'cancelled') continue;
    const invDate = parseAnyDate(inv.custom_date || inv.created_at);
    if (!invDate) continue;
    const mKey = toMonthKey(invDate);
    if (mKey !== targetMonthKey) continue;

    const grandTotal = round2(Number(inv.grand_total || 0));
    const cgst = round2(Number(inv.cgst || 0));
    const sgst = round2(Number(inv.sgst_igst || 0));
    const taxTotal = round2(Number(inv.tax_total || cgst + sgst));
    const hasTaxAmount = taxTotal > 0 || cgst > 0 || sgst > 0;
    const isExplicitGst = inv.is_gst === true || inv.is_gst === 'true';
    const hasGstin = Boolean(inv.customer_gstin && String(inv.customer_gstin).trim().length >= 5);

    const isGst = isExplicitGst || hasTaxAmount || hasGstin;

    if (!isGst || (taxTotal === 0 && !hasGstin && !isExplicitGst)) {
      nonGstSalesCount++;
      continue;
    }

    const taxableAmount = round2(
      inv.subtotal !== undefined && Number(inv.subtotal) > 0
        ? Number(inv.subtotal)
        : Math.max(0, grandTotal - taxTotal)
    );

    const bankPaid = txnsByBill.get(`invoice:${inv.id}`) || round2(Number(inv.reconciled_bank_amount || 0));
    const basePaid = round2(Number(inv.manual_paid_amount || inv.advance_amount || 0));
    const totalPaid = round2(basePaid + bankPaid);
    const paymentStatus = computePaymentStatus(grandTotal, totalPaid);

    salesGstInvoices.push({
      id: inv.id,
      invoiceNumber: inv.number || inv.id.slice(0, 8),
      date: invDate,
      dateStr: formatDateShort(invDate),
      monthKey: mKey,
      partyName: inv.customer_name || 'Customer',
      partyGstin: String(inv.customer_gstin || '').trim(),
      taxableAmount,
      cgst,
      sgst,
      igst: 0,
      taxTotal,
      grandTotal,
      paymentStatus,
      reconciledBankAmount: bankPaid,
      kind: 'sales',
      isGst: true,
      rawRecord: inv,
    });
  }

  const purchaseGstInvoices: GstInvoiceItem[] = [];
  let nonGstPurchaseCount = 0;

  for (const pur of purchasesRaw) {
    if (pur.status === 'rejected' || pur.status === 'extraction_failed') continue;
    const purDate = parseAnyDate(pur.invoice?.invoice_date || pur.createdAt || pur.updatedAt);
    if (!purDate) continue;
    const mKey = toMonthKey(purDate);
    if (mKey !== targetMonthKey) continue;

    const grandTotal = round2(Number(pur.grandTotal || pur.amount || 0));
    const taxAmount = round2(Number(pur.taxAmount || 0));
    const vendorGstin = String(pur.vendor?.gst_number || '').trim();
    const hasGstin = vendorGstin.length >= 5;
    const isGst = taxAmount > 0 || hasGstin;

    if (!isGst) {
      nonGstPurchaseCount++;
      continue;
    }

    const taxableAmount = round2(
      pur.taxableAmount !== undefined && Number(pur.taxableAmount) > 0
        ? Number(pur.taxableAmount)
        : Math.max(0, grandTotal - taxAmount)
    );

    // Estimate CGST/SGST split for purchase tax amount
    const halfTax = round2(taxAmount / 2);
    const bankPaid = txnsByBill.get(`purchase:${pur.id}`) || round2(Number(pur.reconciled_bank_amount || 0));
    const basePaid = round2(Number(pur.manual_paid_amount || pur.paid_amount || (pur.status === 'cleared' ? grandTotal : 0)));
    const totalPaid = round2(basePaid + bankPaid);
    const paymentStatus = computePaymentStatus(grandTotal, totalPaid);

    purchaseGstInvoices.push({
      id: pur.id,
      invoiceNumber: pur.invoice?.invoice_number || pur.reference || pur.id.slice(0, 8),
      date: purDate,
      dateStr: formatDateShort(purDate),
      monthKey: mKey,
      partyName: pur.vendor?.name || 'Vendor',
      partyGstin: vendorGstin,
      taxableAmount,
      cgst: halfTax,
      sgst: round2(taxAmount - halfTax),
      igst: 0,
      taxTotal: taxAmount,
      grandTotal,
      paymentStatus,
      reconciledBankAmount: bankPaid,
      kind: 'purchase',
      isGst: true,
      rawRecord: pur,
    });
  }

  // Sort by date ascending
  salesGstInvoices.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0));
  purchaseGstInvoices.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0));

  const salesSummary: GstSectionSummary = {
    count: salesGstInvoices.length,
    taxableAmount: round2(salesGstInvoices.reduce((s, i) => s + i.taxableAmount, 0)),
    cgst: round2(salesGstInvoices.reduce((s, i) => s + i.cgst, 0)),
    sgst: round2(salesGstInvoices.reduce((s, i) => s + i.sgst, 0)),
    igst: round2(salesGstInvoices.reduce((s, i) => s + i.igst, 0)),
    taxTotal: round2(salesGstInvoices.reduce((s, i) => s + i.taxTotal, 0)),
    grandTotal: round2(salesGstInvoices.reduce((s, i) => s + i.grandTotal, 0)),
  };

  const purchaseSummary: GstSectionSummary = {
    count: purchaseGstInvoices.length,
    taxableAmount: round2(purchaseGstInvoices.reduce((s, i) => s + i.taxableAmount, 0)),
    cgst: round2(purchaseGstInvoices.reduce((s, i) => s + i.cgst, 0)),
    sgst: round2(purchaseGstInvoices.reduce((s, i) => s + i.sgst, 0)),
    igst: round2(purchaseGstInvoices.reduce((s, i) => s + i.igst, 0)),
    taxTotal: round2(purchaseGstInvoices.reduce((s, i) => s + i.taxTotal, 0)),
    grandTotal: round2(purchaseGstInvoices.reduce((s, i) => s + i.grandTotal, 0)),
  };

  const netGstLiability = round2(salesSummary.taxTotal - purchaseSummary.taxTotal);

  return {
    monthKey: targetMonthKey,
    monthLabel,
    year,
    month,
    salesGstInvoices,
    purchaseGstInvoices,
    salesSummary,
    purchaseSummary,
    netGstLiability,
    nonGstSalesCount,
    nonGstPurchaseCount,
  };
}

/**
 * Builds the Admin Review email HTML. Sent immediately when a statement is uploaded.
 * Explicitly notifies the admin that auditor forwarding is held until approved.
 */
export function renderGstAdminReviewEmailHtml(
  pkg: GstReconciliationPackage,
  companyName = 'EcoTrophy Innovations',
  reviewUrl = ''
): { subject: string; html: string; text: string } {
  const fmt = (n: number) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const subject = `[Action Required] Review GST Invoices (${pkg.monthLabel}) — Sales & Purchases — ${companyName}`;

  const salesRows =
    pkg.salesGstInvoices.length === 0
      ? `<tr><td colspan="8" style="padding:12px;text-align:center;color:#607C7B;">No GST sales invoices for this period.</td></tr>`
      : pkg.salesGstInvoices
          .map(
            (s) => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;font-weight:600;color:#004D40;">${s.invoiceNumber}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;color:#607C7B;">${s.dateStr}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;color:#004D40;">${s.partyName}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;font-family:monospace;font-size:11px;color:#607C7B;">${s.partyGstin || 'Unregistered / B2C'}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;">${fmt(s.taxableAmount)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;color:#006766;font-weight:600;">${fmt(s.taxTotal)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;font-weight:700;">${fmt(s.grandTotal)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:center;font-size:11px;font-weight:700;">${s.paymentStatus}</td>
        </tr>`
          )
          .join('');

  const purchaseRows =
    pkg.purchaseGstInvoices.length === 0
      ? `<tr><td colspan="7" style="padding:12px;text-align:center;color:#607C7B;">No GST purchase invoices for this period.</td></tr>`
      : pkg.purchaseGstInvoices
          .map(
            (p) => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;font-weight:600;color:#004D40;">${p.invoiceNumber}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;color:#607C7B;">${p.dateStr}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;color:#004D40;">${p.partyName}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;font-family:monospace;font-size:11px;color:#607C7B;">${p.partyGstin || 'N/A'}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;">${fmt(p.taxableAmount)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;color:#894C2D;font-weight:600;">${fmt(p.taxTotal)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5ded3;text-align:right;font-weight:700;">${fmt(p.grandTotal)}</td>
        </tr>`
          )
          .join('');

  const actionUrl = reviewUrl || 'http://localhost:5173/reconciliation';

  const html = `
    <div style="font-family:Manrope,Arial,sans-serif;max-width:880px;margin:0 auto;padding:24px;background:#F3E9DD;color:#004D40;">
      <div style="background:#ffffff;padding:28px;border-radius:14px;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #006766;padding-bottom:14px;margin-bottom:20px;">
          <div>
            <span style="background:#FFF3E0;color:#E65100;font-size:11px;font-weight:800;letter-spacing:1px;padding:4px 8px;border-radius:6px;text-transform:uppercase;">
              ADMIN REVIEW REQUIRED
            </span>
            <h1 style="margin:8px 0 0 0;font-size:22px;color:#004D40;">${companyName}</h1>
            <p style="margin:4px 0 0 0;font-size:14px;color:#607C7B;">
              GST Invoices Review for Statement Period: <strong>${pkg.monthLabel}</strong>
            </p>
          </div>
        </div>

        <div style="background:#E8F5E9;border-left:4px solid #2E7D32;padding:14px 18px;border-radius:8px;margin-bottom:20px;font-size:13px;line-height:1.5;color:#1B5E20;">
          <strong>Statement Processed Successfully.</strong> The system has separated sales invoices from purchase invoices and filtered <strong>only invoices that include GST</strong> for your review.
          <br>
          <span style="font-weight:600;color:#C62828;">Notice: These invoices will NOT be forwarded to the auditor until you approve them.</span>
        </div>

        <!-- KPI Cards -->
        <div style="display:flex;gap:12px;margin-bottom:24px;flex-wrap:wrap;">
          <div style="flex:1;min-width:200px;background:#F9FBFB;border:1px solid #D8E4E3;border-radius:10px;padding:14px;">
            <div style="font-size:11px;font-weight:700;color:#006766;text-transform:uppercase;">GST Sales (Outward)</div>
            <div style="font-size:20px;font-weight:800;color:#004D40;margin:6px 0;">${fmt(pkg.salesSummary.grandTotal)}</div>
            <div style="font-size:12px;color:#607C7B;">
              ${pkg.salesSummary.count} Invoices | Output GST: <strong>${fmt(pkg.salesSummary.taxTotal)}</strong>
            </div>
          </div>

          <div style="flex:1;min-width:200px;background:#F9FBFB;border:1px solid #D8E4E3;border-radius:10px;padding:14px;">
            <div style="font-size:11px;font-weight:700;color:#894C2D;text-transform:uppercase;">GST Purchases (ITC)</div>
            <div style="font-size:20px;font-weight:800;color:#004D40;margin:6px 0;">${fmt(pkg.purchaseSummary.grandTotal)}</div>
            <div style="font-size:12px;color:#607C7B;">
              ${pkg.purchaseSummary.count} Bills | Input Tax Credit: <strong>${fmt(pkg.purchaseSummary.taxTotal)}</strong>
            </div>
          </div>

          <div style="flex:1;min-width:200px;background:#F9FBFB;border:1px solid #D8E4E3;border-radius:10px;padding:14px;">
            <div style="font-size:11px;font-weight:700;color:#004D40;text-transform:uppercase;">Estimated Net GST</div>
            <div style="font-size:20px;font-weight:800;color:${pkg.netGstLiability >= 0 ? '#006766' : '#2E7D32'};margin:6px 0;">
              ${fmt(pkg.netGstLiability)}
            </div>
            <div style="font-size:12px;color:#607C7B;">
              Output Tax minus Input Tax Credit
            </div>
          </div>
        </div>

        <!-- Section 1: Sales Invoices -->
        <div style="margin-bottom:28px;">
          <h2 style="font-size:15px;color:#004D40;margin:0 0 10px 0;border-bottom:2px solid #006766;padding-bottom:6px;">
            1. GST Sales Invoices (${pkg.salesSummary.count} Invoices)
          </h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:#ffffff;">
            <thead>
              <tr style="background:#F3E9DD;color:#004D40;text-align:left;">
                <th style="padding:8px 10px;">Invoice #</th>
                <th style="padding:8px 10px;">Date</th>
                <th style="padding:8px 10px;">Customer</th>
                <th style="padding:8px 10px;">Customer GSTIN</th>
                <th style="padding:8px 10px;text-align:right;">Taxable</th>
                <th style="padding:8px 10px;text-align:right;">GST</th>
                <th style="padding:8px 10px;text-align:right;">Grand Total</th>
                <th style="padding:8px 10px;text-align:center;">Payment</th>
              </tr>
            </thead>
            <tbody>${salesRows}</tbody>
          </table>
          ${pkg.nonGstSalesCount > 0 ? `<p style="font-size:11px;color:#607C7B;margin:6px 0 0 0;">* Excluded ${pkg.nonGstSalesCount} cash memo / non-GST bills from this tax review schedule.</p>` : ''}
        </div>

        <!-- Section 2: Purchase Invoices -->
        <div style="margin-bottom:28px;">
          <h2 style="font-size:15px;color:#004D40;margin:0 0 10px 0;border-bottom:2px solid #894C2D;padding-bottom:6px;">
            2. GST Purchase Invoices (${pkg.purchaseSummary.count} Bills)
          </h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:#ffffff;">
            <thead>
              <tr style="background:#F3E9DD;color:#004D40;text-align:left;">
                <th style="padding:8px 10px;">Bill #</th>
                <th style="padding:8px 10px;">Date</th>
                <th style="padding:8px 10px;">Vendor</th>
                <th style="padding:8px 10px;">Vendor GSTIN</th>
                <th style="padding:8px 10px;text-align:right;">Taxable</th>
                <th style="padding:8px 10px;text-align:right;">GST (ITC)</th>
                <th style="padding:8px 10px;text-align:right;">Grand Total</th>
              </tr>
            </thead>
            <tbody>${purchaseRows}</tbody>
          </table>
          ${pkg.nonGstPurchaseCount > 0 ? `<p style="font-size:11px;color:#607C7B;margin:6px 0 0 0;">* Excluded ${pkg.nonGstPurchaseCount} non-taxable / exempt vendor bills.</p>` : ''}
        </div>

        <!-- Admin Approval Call To Action -->
        <div style="background:#F9FBFB;border:2px dashed #006766;border-radius:12px;padding:20px;text-align:center;margin-top:24px;">
          <h3 style="margin:0 0 8px 0;color:#004D40;font-size:16px;">Ready to approve and forward to Auditor?</h3>
          <p style="margin:0 0 16px 0;font-size:13px;color:#607C7B;">
            Review all invoice line items and click below to approve. Once approved, the system will forward the official GST schedule to your Auditor / Chartered Accountant.
          </p>
          <a href="${actionUrl}" style="display:inline-block;background:#006766;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:700;font-size:14px;">
            Review & Approve in CRM
          </a>
        </div>

        <p style="margin-top:24px;font-size:11px;color:#607C7B;text-align:center;">
          Generated automatically by EcoBill Bank Reconciliation System. Confidential & intended solely for company administration.
        </p>
      </div>
    </div>
  `;

  const text = `[ACTION REQUIRED] GST Invoices Review (${pkg.monthLabel}) - ${companyName}\n\n` +
    `A bank statement has been uploaded. Sales and purchase invoices have been separated and filtered to include ONLY invoices with GST.\n\n` +
    `GST Sales Invoices: ${pkg.salesSummary.count} (Total: ${fmt(pkg.salesSummary.grandTotal)}, Output Tax: ${fmt(pkg.salesSummary.taxTotal)})\n` +
    `GST Purchase Invoices: ${pkg.purchaseSummary.count} (Total: ${fmt(pkg.purchaseSummary.grandTotal)}, Input Tax Credit: ${fmt(pkg.purchaseSummary.taxTotal)})\n` +
    `Net GST Liability: ${fmt(pkg.netGstLiability)}\n\n` +
    `NOTICE: These invoices will NOT be forwarded to the auditor until you approve them in the CRM.\n\n` +
    `Review and approve here: ${actionUrl}`;

  return { subject, html, text };
}

/**
 * Builds the Auditor Package email HTML. Sent ONLY after the Admin explicitly approves.
 */
export function renderGstAuditorForwardEmailHtml(
  pkg: GstReconciliationPackage,
  companyName = 'EcoTrophy Innovations',
  approvalInfo?: { approvedBy: string; approvedAt: Date | string; notes?: string }
): { subject: string; html: string; text: string } {
  const fmt = (n: number) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const subject = `[Auditor Copy] Approved GST Invoices Reconciliation — ${pkg.monthLabel} — ${companyName}`;

  const approvedByStr = approvalInfo?.approvedBy || 'Admin';
  const approvedDateStr = approvalInfo?.approvedAt
    ? formatDateShort(parseAnyDate(approvalInfo.approvedAt))
    : formatDateShort(new Date());

  const salesRows =
    pkg.salesGstInvoices.length === 0
      ? `<tr><td colspan="7" style="padding:10px;text-align:center;color:#607C7B;">No GST sales invoices for this period.</td></tr>`
      : pkg.salesGstInvoices
          .map(
            (s) => `
        <tr>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;font-weight:600;color:#004D40;">${s.invoiceNumber}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;color:#607C7B;">${s.dateStr}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;color:#004D40;">${s.partyName}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;font-family:monospace;font-size:11px;">${s.partyGstin || 'B2C / Unregistered'}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;text-align:right;">${fmt(s.taxableAmount)}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;text-align:right;color:#006766;font-weight:600;">${fmt(s.taxTotal)}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;text-align:right;font-weight:700;">${fmt(s.grandTotal)}</td>
        </tr>`
          )
          .join('');

  const purchaseRows =
    pkg.purchaseGstInvoices.length === 0
      ? `<tr><td colspan="7" style="padding:10px;text-align:center;color:#607C7B;">No GST purchase invoices for this period.</td></tr>`
      : pkg.purchaseGstInvoices
          .map(
            (p) => `
        <tr>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;font-weight:600;color:#004D40;">${p.invoiceNumber}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;color:#607C7B;">${p.dateStr}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;color:#004D40;">${p.partyName}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;font-family:monospace;font-size:11px;">${p.partyGstin || 'N/A'}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;text-align:right;">${fmt(p.taxableAmount)}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;text-align:right;color:#894C2D;font-weight:600;">${fmt(p.taxTotal)}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #e5ded3;text-align:right;font-weight:700;">${fmt(p.grandTotal)}</td>
        </tr>`
          )
          .join('');

  const html = `
    <div style="font-family:Manrope,Arial,sans-serif;max-width:880px;margin:0 auto;padding:24px;background:#F3E9DD;color:#004D40;">
      <div style="background:#ffffff;padding:28px;border-radius:14px;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        
        <div style="border-bottom:2px solid #006766;padding-bottom:14px;margin-bottom:20px;">
          <span style="background:#E8F5E9;color:#2E7D32;font-size:11px;font-weight:800;letter-spacing:1px;padding:4px 8px;border-radius:6px;text-transform:uppercase;">
            APPROVED FOR AUDIT & GST FILING
          </span>
          <h1 style="margin:8px 0 0 0;font-size:22px;color:#004D40;">${companyName}</h1>
          <p style="margin:4px 0 0 0;font-size:14px;color:#607C7B;">
            Verified GST Invoices Schedule for <strong>${pkg.monthLabel}</strong>
          </p>
        </div>

        <div style="background:#F9FBFB;border-left:4px solid #006766;padding:12px 16px;border-radius:6px;margin-bottom:20px;font-size:13px;color:#004D40;">
          <strong>Admin Verification Stamp:</strong> Approved by <strong>${approvedByStr}</strong> on <strong>${approvedDateStr}</strong>.
          ${approvalInfo?.notes ? `<br><span style="color:#607C7B;margin-top:4px;display:block;">Admin Note: <em>"${approvalInfo.notes}"</em></span>` : ''}
        </div>

        <!-- Summary -->
        <div style="display:flex;gap:12px;margin-bottom:24px;flex-wrap:wrap;">
          <div style="flex:1;min-width:200px;background:#F9FBFB;border:1px solid #D8E4E3;border-radius:10px;padding:14px;">
            <div style="font-size:11px;font-weight:700;color:#006766;text-transform:uppercase;">GSTR-1 Outward Supplies (Sales)</div>
            <div style="font-size:18px;font-weight:800;color:#004D40;margin:4px 0;">${fmt(pkg.salesSummary.grandTotal)}</div>
            <div style="font-size:12px;color:#607C7B;">Taxable: ${fmt(pkg.salesSummary.taxableAmount)} | Tax: ${fmt(pkg.salesSummary.taxTotal)}</div>
          </div>

          <div style="flex:1;min-width:200px;background:#F9FBFB;border:1px solid #D8E4E3;border-radius:10px;padding:14px;">
            <div style="font-size:11px;font-weight:700;color:#894C2D;text-transform:uppercase;">GSTR-2B/3B Inward Supplies (ITC)</div>
            <div style="font-size:18px;font-weight:800;color:#004D40;margin:4px 0;">${fmt(pkg.purchaseSummary.grandTotal)}</div>
            <div style="font-size:12px;color:#607C7B;">Taxable: ${fmt(pkg.purchaseSummary.taxableAmount)} | ITC: ${fmt(pkg.purchaseSummary.taxTotal)}</div>
          </div>

          <div style="flex:1;min-width:200px;background:#F9FBFB;border:1px solid #D8E4E3;border-radius:10px;padding:14px;">
            <div style="font-size:11px;font-weight:700;color:#004D40;text-transform:uppercase;">Net GST Payable</div>
            <div style="font-size:18px;font-weight:800;color:#004D40;margin:4px 0;">${fmt(pkg.netGstLiability)}</div>
            <div style="font-size:12px;color:#607C7B;">Eligible Output minus Input</div>
          </div>
        </div>

        <!-- Sales Schedule -->
        <div style="margin-bottom:28px;">
          <h2 style="font-size:15px;color:#004D40;margin:0 0 8px 0;border-bottom:2px solid #006766;padding-bottom:6px;">
            Outward Supplies — Sales Invoices (${pkg.salesSummary.count} Records)
          </h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#F3E9DD;color:#004D40;text-align:left;">
                <th style="padding:6px 10px;">Inv #</th>
                <th style="padding:6px 10px;">Date</th>
                <th style="padding:6px 10px;">Customer</th>
                <th style="padding:6px 10px;">GSTIN</th>
                <th style="padding:6px 10px;text-align:right;">Taxable</th>
                <th style="padding:6px 10px;text-align:right;">GST</th>
                <th style="padding:6px 10px;text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${salesRows}</tbody>
          </table>
        </div>

        <!-- Purchase Schedule -->
        <div style="margin-bottom:28px;">
          <h2 style="font-size:15px;color:#004D40;margin:0 0 8px 0;border-bottom:2px solid #894C2D;padding-bottom:6px;">
            Inward Supplies — Purchase Invoices (${pkg.purchaseSummary.count} Records)
          </h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#F3E9DD;color:#004D40;text-align:left;">
                <th style="padding:6px 10px;">Bill #</th>
                <th style="padding:6px 10px;">Date</th>
                <th style="padding:6px 10px;">Vendor</th>
                <th style="padding:6px 10px;">GSTIN</th>
                <th style="padding:6px 10px;text-align:right;">Taxable</th>
                <th style="padding:6px 10px;text-align:right;">ITC (GST)</th>
                <th style="padding:6px 10px;text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${purchaseRows}</tbody>
          </table>
        </div>

        <p style="margin-top:24px;font-size:11px;color:#607C7B;text-align:center;">
          Verified and forwarded by EcoBill Reconciliation System upon Admin approval.
        </p>
      </div>
    </div>
  `;

  const text = `APPROVED GST INVOICES RECONCILIATION (${pkg.monthLabel}) - ${companyName}\n\n` +
    `Approved By: ${approvedByStr} on ${approvedDateStr}\n` +
    (approvalInfo?.notes ? `Admin Note: ${approvalInfo.notes}\n\n` : '\n') +
    `GSTR-1 Outward Supplies: ${pkg.salesSummary.count} Invoices | Taxable: ${fmt(pkg.salesSummary.taxableAmount)} | GST: ${fmt(pkg.salesSummary.taxTotal)} | Total: ${fmt(pkg.salesSummary.grandTotal)}\n` +
    `GSTR-2B/3B Inward Supplies: ${pkg.purchaseSummary.count} Bills | Taxable: ${fmt(pkg.purchaseSummary.taxableAmount)} | ITC: ${fmt(pkg.purchaseSummary.taxTotal)} | Total: ${fmt(pkg.purchaseSummary.grandTotal)}\n` +
    `Net GST Payable: ${fmt(pkg.netGstLiability)}\n`;

  return { subject, html, text };
}

