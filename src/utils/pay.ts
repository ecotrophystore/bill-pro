// Work type and salary details for each team member.
// Stored at salaries/{uid} (HR and admin only; each person reads their own).
// Every change adds a line to salaries/{uid}/history with what changed and why.
import { validIfsc } from './vendorChecks';

export type WorkType = 'full_time' | 'part_time' | 'contract';
export const WORK_TYPES: WorkType[] = ['full_time', 'part_time', 'contract'];
export const WORK_TYPE_LABEL: Record<WorkType, string> = { full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract' };

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const WEEKDAY_LABEL: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

export type PayRecord = {
  work_type: WorkType;
  // Full-time
  monthly_fixed: number;
  monthly_variable: number;   // incentive / variable part (target, not guaranteed)
  weekly_off: Weekday[];
  leave_days_per_year: number;
  // Part-time
  rate_type: 'hourly' | 'daily';
  rate: number;
  // Contract
  contract_start: string;     // YYYY-MM-DD
  contract_end: string;       // YYYY-MM-DD, drives the 15-day reminder
  contract_rate: number;
  contract_rate_per: 'job' | 'month' | 'piece';
  // Monthly deductions, as applicable
  pf: number;
  esi: number;
  tds: number;
  other_deduction: number;
  // Salary bank account
  bank_name: string;
  account_name: string;
  account_number: string;
  ifsc: string;
  note: string;
};

export function emptyPay(workType: WorkType = 'full_time'): PayRecord {
  return {
    work_type: workType,
    monthly_fixed: 0, monthly_variable: 0, weekly_off: ['sun'], leave_days_per_year: 12,
    rate_type: 'hourly', rate: 0,
    contract_start: '', contract_end: '', contract_rate: 0, contract_rate_per: 'month',
    pf: 0, esi: 0, tds: 0, other_deduction: 0,
    bank_name: '', account_name: '', account_number: '', ifsc: '', note: '',
  };
}

/** Fills missing fields so old or partial records are safe to edit. */
export function normalizePay(raw: Partial<PayRecord> | undefined | null): PayRecord {
  const base = emptyPay(raw?.work_type && WORK_TYPES.includes(raw.work_type) ? raw.work_type : 'full_time');
  return { ...base, ...(raw ?? {}), weekly_off: Array.isArray(raw?.weekly_off) ? raw!.weekly_off : base.weekly_off };
}

export const FIELD_LABEL: Record<keyof PayRecord, string> = {
  work_type: 'Work type', monthly_fixed: 'Monthly fixed pay', monthly_variable: 'Variable / incentive',
  weekly_off: 'Weekly off', leave_days_per_year: 'Leave days per year',
  rate_type: 'Rate type', rate: 'Rate', contract_start: 'Contract start', contract_end: 'Contract end',
  contract_rate: 'Contract rate', contract_rate_per: 'Contract rate per',
  pf: 'PF', esi: 'ESI', tds: 'TDS', other_deduction: 'Other deduction',
  bank_name: 'Bank', account_name: 'Account name', account_number: 'Account number', ifsc: 'IFSC', note: 'Note',
};

/** Which fields matter for a work type (others are kept but not shown or checked). */
export function fieldsFor(t: WorkType): Array<keyof PayRecord> {
  const common: Array<keyof PayRecord> = ['work_type', 'pf', 'esi', 'tds', 'other_deduction', 'bank_name', 'account_name', 'account_number', 'ifsc', 'note'];
  if (t === 'full_time') return [...common, 'monthly_fixed', 'monthly_variable', 'weekly_off', 'leave_days_per_year'];
  if (t === 'part_time') return [...common, 'rate_type', 'rate', 'weekly_off'];
  return [...common, 'contract_start', 'contract_end', 'contract_rate', 'contract_rate_per'];
}

export function payProblems(p: PayRecord): string[] {
  const out: string[] = [];
  const nums: Array<keyof PayRecord> = ['monthly_fixed', 'monthly_variable', 'leave_days_per_year', 'rate', 'contract_rate', 'pf', 'esi', 'tds', 'other_deduction'];
  for (const k of nums) if (typeof p[k] !== 'number' || !Number.isFinite(p[k] as number) || (p[k] as number) < 0) out.push(`${FIELD_LABEL[k]} must be 0 or more`);
  if (p.work_type === 'full_time' && !(p.monthly_fixed > 0)) out.push('Enter the monthly fixed pay');
  if (p.work_type === 'part_time' && !(p.rate > 0)) out.push(`Enter the ${p.rate_type === 'hourly' ? 'hourly' : 'daily'} rate`);
  if (p.work_type === 'contract') {
    if (!p.contract_start || !p.contract_end) out.push('Enter the contract start and end dates');
    else if (p.contract_end < p.contract_start) out.push('Contract end is before the start');
    if (!(p.contract_rate > 0)) out.push('Enter the contract rate');
  }
  if (p.ifsc && !validIfsc(p.ifsc)) out.push('IFSC looks wrong (e.g. SBIN0001234)');
  if (p.account_number && !/^\d{6,18}$/.test(p.account_number.replace(/\s/g, ''))) out.push('Account number should be 6 to 18 digits');
  if (p.work_type === 'full_time' && p.weekly_off.length > 3) out.push('More than 3 weekly offs — check this');
  return out;
}

export type PayChange = { field: keyof PayRecord; from: string; to: string };

const show = (k: keyof PayRecord, v: unknown): string => {
  if (k === 'account_number') return maskAccount(String(v ?? ''));
  if (k === 'work_type') return WORK_TYPE_LABEL[v as WorkType] ?? String(v ?? '');
  if (k === 'weekly_off') return (v as Weekday[] | undefined)?.map((d) => WEEKDAY_LABEL[d]).join(', ') || 'none';
  if (v === '' || v === undefined || v === null) return '—';
  return String(v);
};

/** What changed between two records, in words, for the history. Account numbers stay masked. */
export function payChanges(before: PayRecord | null, after: PayRecord): PayChange[] {
  const keys = Object.keys(FIELD_LABEL) as Array<keyof PayRecord>;
  const out: PayChange[] = [];
  for (const k of keys) {
    const a = before ? before[k] : undefined;
    const b = after[k];
    const same = Array.isArray(a) || Array.isArray(b)
      ? [...((a as string[]) ?? [])].sort().join() === [...((b as string[]) ?? [])].sort().join()
      : a === b;
    if (!same && !(before === null && (b === '' || b === 0 || (Array.isArray(b) && b.length === 0)))) {
      out.push({ field: k, from: before ? show(k, a) : '—', to: show(k, b) });
    }
  }
  return out;
}

export function maskAccount(n: string): string {
  const d = n.replace(/\s/g, '');
  if (!d) return '';
  return d.length <= 4 ? d : `•••• ${d.slice(-4)}`;
}

/** Take-home for a full month (full-time): fixed − deductions. Variable pay is shown separately. */
export function monthlyNet(p: PayRecord): number {
  return Math.max(0, p.monthly_fixed - p.pf - p.esi - p.tds - p.other_deduction);
}

/** Days from `today` (YYYY-MM-DD) to the contract end; undefined if not a contract or no date. */
export function daysToContractEnd(p: Pick<PayRecord, 'work_type' | 'contract_end'>, today: string): number | undefined {
  if (p.work_type !== 'contract' || !p.contract_end) return undefined;
  const a = Date.parse(`${today}T00:00:00Z`);
  const b = Date.parse(`${p.contract_end}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return Math.round((b - a) / 86400e3);
}

/** The short line shown on the team list and My account, e.g. "₹25,000 / month". */
export function payLine(p: PayRecord): string {
  const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  if (p.work_type === 'full_time') return `${inr(p.monthly_fixed)} / month${p.monthly_variable ? ` + up to ${inr(p.monthly_variable)} variable` : ''}`;
  if (p.work_type === 'part_time') return `${inr(p.rate)} / ${p.rate_type === 'hourly' ? 'hour' : 'day'}`;
  return `${inr(p.contract_rate)} / ${p.contract_rate_per}${p.contract_end ? `, until ${p.contract_end}` : ''}`;
}
