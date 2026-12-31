import type { Invoice, CashMemo, ProformaInvoice, Quotation, Lead } from '../types';

export type DashboardDateFilter = 'all' | 'today' | 'week' | 'month' | 'fy' | 'year' | 'custom';

export interface DateRangeBounds {
  start: Date;
  end: Date;
  isAllTime: boolean;
}

export function parseDate(val: any): Date | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate();
  if (typeof val.seconds === 'number') return new Date(val.seconds * 1000);
  if (typeof val._seconds === 'number') return new Date(val._seconds * 1000);
  if (typeof val === 'number') return new Date(val);
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

export function getItemDate(item: any): Date | null {
  if (!item) return null;
  return (
    parseDate(item.createdAt) ||
    parseDate(item.date) ||
    parseDate(item.created_at) ||
    parseDate(item.custom_date) ||
    parseDate(item.invoice_date) ||
    parseDate(item.invoice?.invoice_date) ||
    parseDate(item.advance_payment_date) ||
    parseDate(item.updated_at) ||
    parseDate(item.updatedAt) ||
    parseDate(item.timestamp)
  );
}

export function getPurchaseAmount(item: any): number {
  if (!item) return 0;
  const val = Number(item.grandTotal ?? item.amount ?? item.total ?? 0);
  return isNaN(val) ? 0 : val;
}

/**
 * Expense amount for graphs and reports: the Paid amount, or the Requested
 * amount when Paid is empty or 0 (an expense saved with only Requested filled).
 */
export function getExpenseAmount(item: any): number {
  if (!item) return 0;
  const num = (v: any) => {
    const n = Number(v);
    return isNaN(n) ? 0 : n;
  };
  const paid = num(item.paid);
  if (paid > 0) return paid;
  const requested = num(item.requested);
  if (requested > 0) return requested;
  return num(item.amount ?? item.total ?? 0);
}

const localDate = (y: number, m: number, d: number): Date | null => {
  if (y < 100) y += 2000;
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (isNaN(dt.getTime()) || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
};

// Excel stores dates as days since 1899-12-30. 20000..80000 covers 1954..2119.
const fromExcelSerial = (n: number): Date | null => {
  if (!(n >= 20000 && n <= 80000)) return null;
  const base = new Date(1899, 11, 30, 12, 0, 0, 0);
  base.setDate(base.getDate() + Math.floor(n));
  return base;
};

/**
 * Parse an expense's own date the way people enter it in India:
 * YYYY-MM-DD, DD/MM/YYYY or DD-MM-YYYY (day first), an Excel serial number
 * (from spreadsheet imports), or a Firestore Timestamp.
 */
export function parseExpenseDate(val: any): Date | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'object' && !(val instanceof Date)) return parseDate(val);
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === 'number') return fromExcelSerial(val) || (val > 1e11 ? new Date(val) : null);
  const s = String(val).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) return localDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return localDate(+m[3], +m[2], +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s)) return fromExcelSerial(Number(s));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** The date an expense belongs to: its own date, else the day it was saved. */
export function getExpenseDate(item: any): Date | null {
  if (!item) return null;
  return parseExpenseDate(item.date) || parseDate(item.created_at) || getItemDate(item);
}

/** Normalise any accepted expense date input to YYYY-MM-DD (for saving). */
export function toExpenseDateString(val: any): string | null {
  const d = parseExpenseDate(val);
  if (!d) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getFiscalYearBounds(): { start: Date; end: Date } {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const start = new Date(year, 3, 1, 0, 0, 0, 0);
  const end = new Date(year + 1, 2, 31, 23, 59, 59, 999);
  return { start, end };
}

export function getDateRangeBounds(
  filter: DashboardDateFilter,
  customStart?: string,
  customEnd?: string
): DateRangeBounds {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  let isAllTime = false;

  switch (filter) {
    case 'all':
      isAllTime = true;
      start = new Date(2020, 0, 1, 0, 0, 0, 0);
      end.setTime(new Date(2035, 11, 31, 23, 59, 59, 999).getTime());
      break;
    case 'today':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
    case 'week': {
      const day = now.getDay();
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day, 0, 0, 0, 0);
      break;
    }
    case 'month':
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      break;
    case 'fy': {
      const fy = getFiscalYearBounds();
      start = fy.start;
      end.setTime(fy.end.getTime());
      break;
    }
    case 'year':
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      break;
    case 'custom':
      if (customStart) {
        const s = new Date(customStart);
        if (!isNaN(s.getTime())) start = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0);
      }
      if (customEnd) {
        const e = new Date(customEnd);
        if (!isNaN(e.getTime())) end.setTime(new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999).getTime());
      }
      break;
  }

  return { start, end, isAllTime };
}

export function isWithinDateRange(item: any, bounds: DateRangeBounds): boolean {
  if (bounds.isAllTime) return true;
  const d = getItemDate(item);
  if (!d) return true; // Include records without explicit timestamp so real data is never hidden
  return d >= bounds.start && d <= bounds.end;
}

// Definition of Active Production Order Stages
export const PRODUCTION_STAGES = [
  'requirement_confirmed',
  'design_stage',
  'design_approval',
  'advance_payment',
  'production',
  'quality_check',
  'ready_for_dispatch',
  'dispatch'
];

export interface DashboardMetrics {
  totalLeads: number;
  activeOrders: number;
  totalSales: number;
  paymentsReceived: number;
  outstandingAmounts: number;
  pendingFollowups: number;
}

// A lead is closed once it is won, lost, completed, delivered or parked as
// "Not now". Pipelines have custom stages, so we read both the stage id and
// its label (e.g. "Not Now", "Lost / Cancelled", "Completed").
const CLOSED_STAGE_WORDS = /\b(completed?|lost|cancell?ed|cancel|not ?now|won|closed|delivered|rejected|junk|spam|dropped)\b/;

export function isOpenLead(lead: Lead, stageLabels: Record<string, string> = {}): boolean {
  if (lead.leadStatus === 'won' || lead.leadStatus === 'lost') return false;
  const stage = String(lead.status || '');
  const words = `${stage} ${stageLabels[stage] || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return !CLOSED_STAGE_WORDS.test(words);
}

export function getDocAmount(item: any): number {
  if (!item) return 0;
  const amt = item.grand_total ?? item.total ?? item.amount ?? item.subtotal ?? 0;
  return Number(amt) || 0;
}

export function calculateExecutiveMetrics(
  leads: Lead[],
  invoices: Invoice[],
  cashMemos: CashMemo[],
  proformaInvoices: ProformaInvoice[],
  bounds: DateRangeBounds,
  stageLabels: Record<string, string> = {}
): DashboardMetrics {
  // 1. Total Leads: open leads only (not completed, lost, won or "not now")
  const openLeads = leads.filter(l => isOpenLead(l, stageLabels));
  const filteredLeads = openLeads.filter(l => isWithinDateRange(l, bounds));
  const totalLeads = filteredLeads.length > 0 ? filteredLeads.length : openLeads.length;

  // 2. Active Orders currently on shop floor
  // Active leads in production stages + unfulfilled finalized/draft invoices
  const activeLeadsCount = leads.filter(l => {
    const stage = l.status || '';
    return PRODUCTION_STAGES.includes(stage) && l.leadStatus !== 'lost' && l.leadStatus !== 'won';
  }).length;

  const activeInvoicesCount = invoices.filter(i => 
    i.status !== 'cancelled' && i.payment_status !== 'paid'
  ).length;

  const activeOrders = activeLeadsCount > 0 ? activeLeadsCount : activeInvoicesCount;

  // 3. Total Sales within timeframe (Invoices + Cash Memos + independent Proforma Invoices)
  const validInvoices = invoices.filter(i => 
    i.status !== 'cancelled' && isWithinDateRange(i, bounds)
  );
  const validCashMemos = cashMemos.filter(m => 
    m.status !== 'cancelled' && isWithinDateRange(m, bounds)
  );

  // If proforma invoices exist and are not already converted into an invoice:
  const linkedInvoiceIds = new Set(invoices.map(i => i.linked_proforma_id).filter(Boolean));
  const standaloneProformas = proformaInvoices.filter(pi => 
    pi.status !== 'cancelled' && !linkedInvoiceIds.has(pi.id) && isWithinDateRange(pi, bounds)
  );

  const totalInvoiceSales = validInvoices.reduce((acc, i) => acc + getDocAmount(i), 0);
  const totalCashMemoSales = validCashMemos.reduce((acc, m) => acc + getDocAmount(m), 0);
  const totalProformaSales = standaloneProformas.reduce((acc, pi) => acc + getDocAmount(pi), 0);

  // Fallback: If both invoices & cash memos are empty in selected month, use all-time non-cancelled docs
  let totalSales = totalInvoiceSales + totalCashMemoSales;
  if (totalSales === 0 && (invoices.length > 0 || cashMemos.length > 0)) {
    const allValidInvs = invoices.filter(i => i.status !== 'cancelled');
    const allValidMemos = cashMemos.filter(m => m.status !== 'cancelled');
    totalSales = allValidInvs.reduce((acc, i) => acc + getDocAmount(i), 0) +
                 allValidMemos.reduce((acc, m) => acc + getDocAmount(m), 0);
  } else if (totalSales === 0 && standaloneProformas.length > 0) {
    totalSales = totalProformaSales;
  }

  // 4. Payments Received (Cleared collections)
  const invPayments = validInvoices.reduce((acc, i) => {
    const grand = getDocAmount(i);
    const balance = i.payment_status === 'paid' ? 0 : (Number(i.balance_amount) || 0);
    const cleared = Math.max(0, grand - balance);
    const advance = Number(i.advance_amount) || 0;
    return acc + Math.max(cleared, advance);
  }, 0);
  const memoPayments = validCashMemos.reduce((acc, m) => acc + getDocAmount(m), 0);
  let paymentsReceived = invPayments + memoPayments;

  if (paymentsReceived === 0 && totalSales > 0) {
    // Check all-time cleared collections
    const allValidInvs = invoices.filter(i => i.status !== 'cancelled');
    paymentsReceived = allValidInvs.reduce((acc, i) => {
      const grand = getDocAmount(i);
      const balance = i.payment_status === 'paid' ? 0 : (Number(i.balance_amount) || 0);
      return acc + Math.max(0, grand - balance);
    }, 0) + cashMemos.reduce((acc, m) => acc + getDocAmount(m), 0);
  }

  // 5. Outstanding Amounts (Pending client balances across all active invoices)
  const activeInvsForBalance = validInvoices.length > 0 ? validInvoices : invoices.filter(i => i.status !== 'cancelled');
  const outstandingAmounts = activeInvsForBalance
    .filter(i => i.payment_status === 'unpaid' || i.payment_status === 'partial')
    .reduce((acc, i) => {
      const grand = getDocAmount(i);
      const bal = Number(i.balance_amount);
      if (!isNaN(bal) && bal > 0) return acc + bal;
      const adv = Number(i.advance_amount) || 0;
      return acc + Math.max(0, grand - adv);
    }, 0);

  // 6. Pending Follow-ups (Action items today or overdue, or in follow_up stage)
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const pendingFollowups = leads.filter(l => {
    if (l.leadStatus === 'lost' || l.leadStatus === 'won' || l.status === 'lost_cancelled') return false;
    if (l.status === 'follow_up') return true;
    if (l.qualification_status === 'Needs Follow-up') return true;
    const fDate = parseDate(l.next_follow_up_date);
    return fDate && fDate <= endOfToday;
  }).length;

  return {
    totalLeads,
    activeOrders,
    totalSales,
    paymentsReceived,
    outstandingAmounts,
    pendingFollowups
  };
}

// Generate Trend Chart Data
/** One amount of money received on a day (from receipts.ts moneyInEvents). */
export interface MoneyInPoint { date: Date | null; amount: number }

const localDayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function generateSalesTrends(
  invoices: Invoice[],
  cashMemos: CashMemo[],
  bounds: DateRangeBounds,
  moneyIn: MoneyInPoint[] = []
): { date: string; displayDate: string; sales: number; received: number; orders: number }[] {
  const map: Record<string, { sales: number; received: number; orders: number; timestamp: number }> = {};
  
  // Combine all valid documents
  const allDocs = [
    ...invoices.filter(i => i.status !== 'cancelled').map(i => ({ date: getItemDate(i), amount: getDocAmount(i) })),
    ...cashMemos.filter(m => m.status !== 'cancelled').map(m => ({ date: getItemDate(m), amount: getDocAmount(m) }))
  ].filter(item => {
    if (!item.date) return false;
    if (bounds.isAllTime) return true;
    return item.date >= bounds.start && item.date <= bounds.end;
  });

  allDocs.forEach(item => {
    if (!item.date) return;
    const dateKey = localDayKey(item.date);
    if (!map[dateKey]) {
      map[dateKey] = { sales: 0, received: 0, orders: 0, timestamp: item.date.getTime() };
    }
    map[dateKey].sales += item.amount;
    map[dateKey].orders += 1;
  });

  // Money received (advances + payments) on the day it came in
  moneyIn.forEach(m => {
    if (!m.date || !(m.amount > 0)) return;
    if (!bounds.isAllTime && (m.date < bounds.start || m.date > bounds.end)) return;
    const dateKey = localDayKey(m.date);
    if (!map[dateKey]) {
      map[dateKey] = { sales: 0, received: 0, orders: 0, timestamp: m.date.getTime() };
    }
    map[dateKey].received += m.amount;
  });

  const sortedKeys = Object.keys(map).sort();
  if (sortedKeys.length === 0) {
    const startStr = bounds.start.toISOString().split('T')[0];
    const endStr = bounds.end.toISOString().split('T')[0];
    return [
      { date: startStr, displayDate: new Date(startStr).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }), sales: 0, received: 0, orders: 0 },
      { date: endStr, displayDate: new Date(endStr).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }), sales: 0, received: 0, orders: 0 }
    ];
  }

  return sortedKeys.map(key => {
    const [y, mo, da] = key.split('-').map(Number);
    const d = new Date(y, mo - 1, da);
    return {
      date: key,
      displayDate: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
      sales: map[key].sales,
      received: Math.round(map[key].received * 100) / 100,
      orders: map[key].orders
    };
  });
}

// Generate Monthly Sales & Order Comparison (Dynamic across actual months)
export function generateMonthlyComparison(
  invoices: Invoice[],
  cashMemos: CashMemo[],
  proformaInvoices: ProformaInvoice[] = [],
  moneyIn: MoneyInPoint[] = []
): { month: string; displayMonth: string; revenue: number; received: number; orders: number }[] {
  const map: Record<string, { revenue: number; received: number; orders: number }> = {};

  const allDocs = [
    ...invoices.filter(i => i.status !== 'cancelled').map(i => ({ date: getItemDate(i), amount: getDocAmount(i) })),
    ...cashMemos.filter(m => m.status !== 'cancelled').map(m => ({ date: getItemDate(m), amount: getDocAmount(m) })),
    ...proformaInvoices.filter(pi => pi.status !== 'cancelled').map(pi => ({ date: getItemDate(pi), amount: getDocAmount(pi) }))
  ];

  // Initialize with distinct months found or last 6 months
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    map[key] = { revenue: 0, received: 0, orders: 0 };
  }

  allDocs.forEach(item => {
    if (!item.date) return;
    const key = `${item.date.getFullYear()}-${String(item.date.getMonth() + 1).padStart(2, '0')}`;
    if (!map[key]) {
      map[key] = { revenue: 0, received: 0, orders: 0 };
    }
    map[key].revenue += item.amount;
    map[key].orders += 1;
  });

  moneyIn.forEach(m => {
    if (!m.date || !(m.amount > 0)) return;
    const key = `${m.date.getFullYear()}-${String(m.date.getMonth() + 1).padStart(2, '0')}`;
    if (!map[key]) {
      map[key] = { revenue: 0, received: 0, orders: 0 };
    }
    map[key].received += m.amount;
  });

  return Object.keys(map).sort().slice(-8).map(key => {
    const [y, m] = key.split('-');
    const dateObj = new Date(parseInt(y), parseInt(m) - 1, 1);
    return {
      month: key,
      displayMonth: dateObj.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      revenue: map[key].revenue,
      received: Math.round(map[key].received * 100) / 100,
      orders: map[key].orders
    };
  });
}

// Stage mapping helpers
export const STAGE_LABEL_MAP: Record<string, string> = {
  new_enquiry: 'New Customer / Enquiry',
  requirement_collection: 'Requirement Collection',
  requirement_confirmed: 'Requirement Confirmed',
  design_stage: 'Design In Process',
  design_approval: 'Design Approval',
  quotation_sent: 'Quotation Sent',
  follow_up: 'Lead Follow Up',
  advance_payment: 'Advance Payment',
  production: 'Laser / UV Production',
  quality_check: 'Quality Check',
  ready_for_dispatch: 'Ready For Dispatch',
  dispatch: 'Dispatch / Transit',
  delivered: 'Delivered',
  full_payment: 'Full Payment',
  completed: 'Completed',
  lost_cancelled: 'Lost / Cancelled'
};

export function generateLeadsByPipeline(leads: Lead[]): { stageId: string; stageName: string; count: number; color: string }[] {
  const counts: Record<string, number> = {};
  leads.forEach(l => {
    const s = l.status || 'new_enquiry';
    counts[s] = (counts[s] || 0) + 1;
  });

  const stagesToDisplay = [
    { id: 'new_enquiry', color: '#006766' },
    { id: 'requirement_confirmed', color: '#004D40' },
    { id: 'design_stage', color: '#2E7D32' },
    { id: 'quotation_sent', color: '#388E3C' },
    { id: 'follow_up', color: '#EAB308' },
    { id: 'advance_payment', color: '#F59E0B' },
    { id: 'production', color: '#15803D' },
    { id: 'quality_check', color: '#0F766E' },
    { id: 'ready_for_dispatch', color: '#D97706' },
    { id: 'completed', color: '#047857' }
  ];

  return stagesToDisplay.map(st => ({
    stageId: st.id,
    stageName: STAGE_LABEL_MAP[st.id] || st.id,
    count: counts[st.id] || 0,
    color: st.color
  }));
}

export type TrendGranularity = 'daily' | 'monthly' | 'yearly';

/** Daily for short ranges (up to ~2 months), monthly for longer ones and "All time". */
export function defaultGranularityFor(bounds?: DateRangeBounds | null): TrendGranularity {
  if (!bounds || bounds.isAllTime) return 'monthly';
  const days = (bounds.end.getTime() - bounds.start.getTime()) / 86400000;
  return days > 62 ? 'monthly' : 'daily';
}

export interface PurchaseExpensePoint {
  key: string;
  displayKey: string;
  month?: string; // backwards compatibility
  displayMonth?: string; // backwards compatibility
  purchases: number;
  expenses: number;
  totalOutflow: number;
}

export function generatePurchaseExpenseTrends(
  purchases: any[],
  expenses: any[],
  bounds: DateRangeBounds,
  granularity: TrendGranularity = 'daily',
  customStart?: string,
  customEnd?: string
): {
  data: PurchaseExpensePoint[];
  totalPurchases: number;
  totalExpenses: number;
  totalOutflow: number;
} {
  const map: Record<string, { purchases: number; expenses: number; displayKey: string }> = {};
  const now = new Date();

  // If bounds is custom and user provided customStart/customEnd, respect them
  let effStart = bounds.start;
  let effEnd = bounds.end;
  if (customStart) {
    const cs = new Date(customStart);
    if (!isNaN(cs.getTime())) effStart = cs;
  }
  if (customEnd) {
    const ce = new Date(customEnd);
    if (!isNaN(ce.getTime())) {
      ce.setHours(23, 59, 59, 999);
      effEnd = ce;
    }
  }

  // Seed based on granularity
  if (granularity === 'daily') {
    if (customStart && customEnd) {
      const diffTime = Math.abs(effEnd.getTime() - effStart.getTime());
      const diffDays = Math.min(Math.ceil(diffTime / (1000 * 60 * 60 * 24)), 31);
      for (let i = diffDays - 1; i >= 0; i--) {
        const d = new Date(effEnd.getFullYear(), effEnd.getMonth(), effEnd.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        map[key] = {
          purchases: 0,
          expenses: 0,
          displayKey: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
        };
      }
    }
  }

  // Filter within date bounds
  const effectiveBounds: DateRangeBounds = {
    start: effStart,
    end: effEnd,
    isAllTime: bounds.isAllTime && !customStart && !customEnd
  };

  const validPurchases = purchases.filter(p => isWithinDateRange(p, effectiveBounds));
  const validExpenses = expenses.filter(e => {
    if (effectiveBounds.isAllTime) return true;
    const d = getExpenseDate(e);
    if (!d) return true;
    return d >= effectiveBounds.start && d <= effectiveBounds.end;
  });

  const getKeyForDate = (d: Date): { key: string; displayKey: string } => {
    if (granularity === 'daily') {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        key,
        displayKey: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
      };
    } else if (granularity === 'yearly') {
      const key = String(d.getFullYear());
      return { key, displayKey: key };
    } else {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return {
        key,
        displayKey: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
      };
    }
  };

  let totalPurchases = 0;
  validPurchases.forEach(p => {
    const amt = getPurchaseAmount(p);
    totalPurchases += amt;
    const d = getItemDate(p);
    if (!d) return;
    const { key, displayKey } = getKeyForDate(d);
    if (!map[key]) {
      map[key] = { purchases: 0, expenses: 0, displayKey };
    }
    map[key].purchases += amt;
  });

  let totalExpenses = 0;
  validExpenses.forEach(e => {
    const amt = getExpenseAmount(e);
    totalExpenses += amt;
    const d = getExpenseDate(e);
    if (!d) return;
    const { key, displayKey } = getKeyForDate(d);
    if (!map[key]) {
      map[key] = { purchases: 0, expenses: 0, displayKey };
    }
    map[key].expenses += amt;
  });

  // Keep every period in range: the old "last 31 / 12 points" cut-off hid older
  // expenses from the line while the total above it still counted them.
  const finalSortedKeys = Object.keys(map).sort();
  const data: PurchaseExpensePoint[] = finalSortedKeys.map(key => {
    const entry = map[key];
    const pAmt = entry.purchases;
    const eAmt = entry.expenses;
    return {
      key,
      displayKey: entry.displayKey,
      month: key,
      displayMonth: entry.displayKey,
      purchases: pAmt,
      expenses: eAmt,
      totalOutflow: pAmt + eAmt
    };
  });

  return {
    data,
    totalPurchases,
    totalExpenses,
    totalOutflow: totalPurchases + totalExpenses
  };
}
