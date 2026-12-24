/**
 * Money received ("receipts"): one row in the `payments` collection per amount
 * a customer paid. A receipt can be linked to a quotation (an advance before
 * any bill), a proforma, an invoice, a cash memo, or nothing yet ("unallocated").
 *
 * Counting rule (so nothing is counted twice):
 *   cash received in a period = every completed receipt dated in the period
 *                             + for each bill, the part of what it shows as paid
 *                               that has no receipt row (older bills), dated on the bill.
 * When a quotation becomes an invoice, its receipts are re-linked to the invoice,
 * not copied, so the same money is still one row.
 *
 * Pure helpers only (no Firebase imports) so they can be unit tested.
 */
import { getDocAmount, getItemDate, parseDate, type DateRangeBounds } from './dashboardMetrics';

export type ReceiptDocType = 'invoice' | 'cash_memo' | 'proforma_invoice' | 'quotation' | 'none';

export const RECEIPT_DOC_LABELS: Record<ReceiptDocType, string> = {
  invoice: 'Invoice',
  cash_memo: 'Cash memo',
  proforma_invoice: 'Proforma',
  quotation: 'Quotation',
  none: 'Unallocated',
};

export const RECEIPT_COLLECTIONS: Record<Exclude<ReceiptDocType, 'none'>, string> = {
  invoice: 'invoices',
  cash_memo: 'cash_memos',
  proforma_invoice: 'proforma_invoices',
  quotation: 'quotations',
};

export const PAYMENT_METHODS = ['Cash', 'UPI', 'GPay', 'PhonePe', 'Paytm', 'Bank Transfer', 'NEFT', 'RTGS', 'IMPS', 'Cheque', 'Card'];

export interface Receipt {
  id: string;
  docType: ReceiptDocType;
  docId: string;
  docNumber: string;
  amount: number;
  method: string;
  /** YYYY-MM-DD (local) or '' when unknown. */
  dateStr: string;
  date: Date | null;
  reference: string;
  note: string;
  status: 'completed' | 'voided';
  voidReason: string;
  customerId: string;
  customerName: string;
  kind: 'advance' | 'payment';
  source: string;
  quotationId: string;
  quotationNumber: string;
  proformaId: string;
  proformaNumber: string;
  createdAt: Date | null;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Parse YYYY-MM-DD as a local date (not UTC), else any Timestamp/date value. */
export function parseReceiptDate(val: any): Date | null {
  if (typeof val === 'string') {
    const m = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0, 0);
  }
  return parseDate(val);
}

const DOC_TYPES: ReceiptDocType[] = ['invoice', 'cash_memo', 'proforma_invoice', 'quotation', 'none'];

/**
 * Reads both shapes found in `payments`: the app's (`linked_document_id`, `method`,
 * `date` as YYYY-MM-DD) and the AI agent's (`document_id`, `payment_method`, `date` Timestamp).
 */
export function normalizeReceipt(raw: any): Receipt {
  const rawType = raw?.linked_document_type ?? raw?.document_type ?? 'none';
  const docType: ReceiptDocType = DOC_TYPES.includes(rawType) ? rawType : 'none';
  const date = parseReceiptDate(raw?.date) || parseDate(raw?.created_at);
  return {
    id: String(raw?.id ?? ''),
    docType,
    docId: String(raw?.linked_document_id ?? raw?.document_id ?? ''),
    docNumber: String(raw?.linked_document_number ?? raw?.document_number ?? ''),
    amount: Number(raw?.amount) || 0,
    method: String(raw?.method ?? raw?.payment_method ?? ''),
    dateStr: date ? ymd(date) : '',
    date,
    reference: String(raw?.reference_number ?? ''),
    note: String(raw?.note ?? ''),
    status: raw?.status === 'voided' ? 'voided' : 'completed',
    voidReason: String(raw?.void_reason ?? ''),
    customerId: String(raw?.customer_id ?? ''),
    customerName: String(raw?.customer_name ?? ''),
    kind: raw?.kind === 'advance' ? 'advance' : 'payment',
    source: String(raw?.source ?? 'manual'),
    quotationId: String(raw?.quotation_id ?? ''),
    quotationNumber: String(raw?.quotation_number ?? ''),
    proformaId: String(raw?.proforma_id ?? ''),
    proformaNumber: String(raw?.proforma_number ?? ''),
    createdAt: parseDate(raw?.created_at),
  };
}

export const isLive = (r: Receipt) => r.status === 'completed' && r.amount > 0;

/** Completed receipt totals per linked document id. */
export function receiptTotalsByDoc(receipts: Receipt[]): Map<string, number> {
  const map = new Map<string, number>();
  receipts.forEach((r) => {
    if (!isLive(r) || !r.docId || r.docType === 'none') return;
    map.set(r.docId, (map.get(r.docId) || 0) + r.amount);
  });
  return map;
}

/** Balance still due on a bill: balance_amount if set, else the full total. */
export function billBalance(bill: any): number {
  if (!bill) return 0;
  if (bill.payment_status === 'paid') return 0;
  const bal = Number(bill.balance_amount);
  return !isNaN(bal) && bill.balance_amount !== undefined && bill.balance_amount !== null ? Math.max(0, bal) : getDocAmount(bill);
}

export function statusFromBalance(grandTotal: number, balance: number): 'paid' | 'partial' | 'unpaid' {
  if (balance <= 0.004) return 'paid';
  if (balance < grandTotal - 0.004) return 'partial';
  return 'unpaid';
}

/** Amount a bill shows as received (whatever its receipt rows say). */
export function billClearedAmount(bill: any, kind: 'invoice' | 'cash_memo' | 'proforma_invoice'): number {
  const grand = getDocAmount(bill);
  // Cash memos have always counted as fully collected on the dashboard (paid at the counter),
  // except when someone marked one partial/unpaid with a balance.
  if (kind === 'cash_memo') {
    if (bill.payment_status === 'partial' || (bill.payment_status === 'unpaid' && Number(bill.balance_amount) > 0 && Number(bill.balance_amount) < grand)) {
      return Math.max(0, grand - (Number(bill.balance_amount) || 0));
    }
    return grand;
  }
  if (bill.payment_status === 'paid') return grand;
  const cleared = Math.max(0, grand - billBalance(bill));
  return Math.max(cleared, Number(bill.advance_amount) || 0);
}

const inBounds = (d: Date | null, bounds: DateRangeBounds) => {
  if (bounds.isAllTime) return true;
  if (!d) return true; // undated money is never hidden
  return d >= bounds.start && d <= bounds.end;
};

export interface CashReceivedInput {
  receipts: Receipt[];
  invoices: any[];
  cashMemos: any[];
  proformas: any[];
  bounds: DateRangeBounds;
}

export interface CashReceivedResult {
  total: number;
  /** From receipt rows (incl. advances), dated on the day the money came in. */
  fromReceipts: number;
  /** Older bills' paid amounts with no receipt row, dated on the bill. */
  fromBills: number;
  /** Advances (receipts on quotations / proformas / unallocated) inside the period. */
  advances: number;
}

export interface MoneyInEvent {
  date: Date | null;
  amount: number;
  /** 'receipt' = a payments row (dated the day money came in); 'bill' = paid part of an older bill with no receipt row. */
  from: 'receipt' | 'bill';
  advance: boolean;
}

/**
 * Every amount of money received, each on the day it counts: receipt rows on their own
 * date, plus the paid part of each bill that has no receipt row, on the bill's date.
 * Same counting rule as computeCashReceived, so graphs and the card always agree.
 */
export function moneyInEvents({ receipts, invoices, cashMemos, proformas }: Omit<CashReceivedInput, 'bounds'>): MoneyInEvent[] {
  const events: MoneyInEvent[] = [];
  receipts.forEach((r) => {
    if (!isLive(r)) return;
    events.push({ date: r.date, amount: r.amount, from: 'receipt', advance: r.docType === 'quotation' || r.docType === 'none' || r.docType === 'proforma_invoice' });
  });
  const linked = receiptTotalsByDoc(receipts);
  const convertedProformaIds = new Set(invoices.map((i) => i?.linked_proforma_id || i?.sourceProformaId).filter(Boolean));
  const addBills = (bills: any[], kind: 'invoice' | 'cash_memo' | 'proforma_invoice') => {
    bills.forEach((b) => {
      if (!b || b.status === 'cancelled') return;
      if (kind === 'proforma_invoice' && (b.status === 'converted' || convertedProformaIds.has(b.id))) return;
      const rest = billClearedAmount(b, kind) - (linked.get(b.id) || 0);
      if (rest > 0) events.push({ date: getItemDate(b), amount: rest, from: 'bill', advance: kind === 'proforma_invoice' });
    });
  };
  addBills(invoices, 'invoice');
  addBills(cashMemos, 'cash_memo');
  addBills(proformas, 'proforma_invoice');
  return events;
}

export function computeCashReceived({ receipts, invoices, cashMemos, proformas, bounds }: CashReceivedInput): CashReceivedResult {
  let fromReceipts = 0;
  let fromBills = 0;
  let advances = 0;
  moneyInEvents({ receipts, invoices, cashMemos, proformas }).forEach((e) => {
    if (!inBounds(e.date, bounds)) return;
    if (e.from === 'receipt') {
      fromReceipts += e.amount;
      if (e.advance) advances += e.amount;
    } else {
      fromBills += e.amount;
    }
  });
  const round = (n: number) => Math.round(n * 100) / 100;
  return { total: round(fromReceipts + fromBills), fromReceipts: round(fromReceipts), fromBills: round(fromBills), advances: round(advances) };
}

export interface AdvancesHeldResult {
  total: number;
  count: number;
  onQuotations: number;
  onProformas: number;
  unallocated: number;
}

/** Money received but not yet billed: receipts on open quotations / proformas, or unallocated. */
export function computeAdvancesHeld(receipts: Receipt[], quotations: any[], proformas: any[]): AdvancesHeldResult {
  const qById = new Map(quotations.map((q) => [q.id, q]));
  const pById = new Map(proformas.map((p) => [p.id, p]));
  const res: AdvancesHeldResult = { total: 0, count: 0, onQuotations: 0, onProformas: 0, unallocated: 0 };
  receipts.forEach((r) => {
    if (!isLive(r)) return;
    if (r.docType === 'none') {
      res.unallocated += r.amount;
    } else if (r.docType === 'quotation') {
      const q = qById.get(r.docId);
      if (q && (q.status === 'converted' || q.conversion_status === 'converted')) return;
      res.onQuotations += r.amount;
    } else if (r.docType === 'proforma_invoice') {
      const p = pById.get(r.docId);
      if (!p || p.status === 'converted' || p.status === 'cancelled') return;
      res.onProformas += r.amount;
    } else {
      return;
    }
    res.count += 1;
    res.total += r.amount;
  });
  return res;
}

/** What a proforma carries to its invoice: same balance it had, not "paid". */
export function proformaCarryOver(p: any): { payment_status: 'paid' | 'partial' | 'unpaid'; balance_amount: number } {
  const grand = getDocAmount(p);
  const hasBalance = p?.balance_amount !== undefined && p?.balance_amount !== null && !isNaN(Number(p.balance_amount));
  let balance = p?.payment_status === 'paid' ? 0 : hasBalance ? Number(p.balance_amount) : Math.max(0, grand - (Number(p?.advance_amount) || 0));
  balance = Math.max(0, Math.round(balance * 100) / 100);
  return { payment_status: statusFromBalance(grand, balance), balance_amount: balance };
}

/** Money received on a quotation means the customer said yes: only 'draft' / 'sent' become 'accepted'. */
export function shouldAcceptOnAdvance(q: any): boolean {
  if (!q || q.conversion_status === 'converted') return false;
  const status = q.status || 'draft';
  return status === 'draft' || status === 'sent';
}
