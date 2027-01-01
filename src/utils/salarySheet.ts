// Monthly salary sheet: attendance + leave + part-time hours + incentives → one
// row per person. HR checks it, approves it and downloads it for the bank.
// Bill Pro never pays anyone by itself.
import { datesInMonth, dayMark, hoursWorked, leaveCovers, type AttendanceDay, type AttendanceSettings, type LeaveRequest } from './attendance';
import type { PayRecord, WorkType } from './pay';

export type DayCounts = {
  present: number;    // on time + late (full days)
  late: number;       // of which late
  half: number;       // half days worked (checked out before the half-day hours)
  paidLeave: number;
  unpaidLeave: number;
  absent: number;
  outsidePending: number; // checked in outside, not decided yet (counted as absent until approved)
  off: number;
  holiday: number;
  notYet: number;     // future days (month not finished)
  outOfContract: number;
  hours: number;      // worked hours (part-time hourly)
};

/** What HR types into the sheet. Kept when the sheet is refreshed. */
export type SheetInputs = { incentive: number; addition: number; extraDeduction: number; quantity: number; note: string };
export const emptyInputs = (): SheetInputs => ({ incentive: 0, addition: 0, extraDeduction: 0, quantity: 0, note: '' });

export type SheetRow = {
  uid: string;
  name: string;
  work_type: WorkType;
  counts: DayCounts;
  payDays: number;      // days paid (full-time / contract month) or days worked (part-time daily)
  lopDays: number;      // loss-of-pay days (full-time)
  basis: string;        // how base was worked out, in words
  base: number;
  inputs: SheetInputs;
  pf: number; esi: number; tds: number; otherDeduction: number;
  gross: number;        // base + incentive + addition
  deductions: number;   // pf + esi + tds + other + extra
  net: number;
  warnings: string[];
  piece: { rate: number; unit: 'jobs' | 'pieces' } | null; // contract paid per job or piece
  variableCap: number;  // usual monthly incentive (full-time)
  bank: { name: string; account_name: string; account_number: string; ifsc: string };
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const rupee = (n: number) => Math.round(n);
const WEEKDAY_NUM: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

export function countDays(opts: {
  month: string; pay: PayRecord; days: AttendanceDay[]; leaves: LeaveRequest[]; settings: AttendanceSettings; today: string;
}): DayCounts {
  const { month, pay, days, leaves, settings, today } = opts;
  const weekly = pay.weekly_off.length ? pay.weekly_off.map((d) => WEEKDAY_NUM[d]).filter((n) => n !== undefined) : settings.weekly_off;
  const s: AttendanceSettings = { ...settings, weekly_off: pay.work_type === 'contract' ? settings.weekly_off : weekly };
  const byDate = new Map(days.map((d) => [d.date, d]));
  const c: DayCounts = { present: 0, late: 0, half: 0, paidLeave: 0, unpaidLeave: 0, absent: 0, outsidePending: 0, off: 0, holiday: 0, notYet: 0, outOfContract: 0, hours: 0 };
  for (const date of datesInMonth(month)) {
    if (pay.work_type === 'contract' && ((pay.contract_start && date < pay.contract_start) || (pay.contract_end && date > pay.contract_end))) { c.outOfContract++; continue; }
    const day = byDate.get(date);
    if (date >= today && !day?.check_in) { c.notYet++; continue; }
    const mark = dayMark(date, day, leaves, s, today);
    if (day?.check_in && day.check_out && mark !== 'OUT') c.hours += hoursWorked(day);
    switch (mark) {
      case 'P': c.present++; break;
      case 'L': c.present++; c.late++; break;
      case 'H': c.half++; break;
      case 'OUT': c.outsidePending++; break;
      case 'LV': {
        const lv = leaves.find((l) => leaveCovers(l, date))!;
        // Half-day leave with no check-in: half is leave, the other half is absent.
        if (lv.half_day) { c.absent += 0.5; if (lv.kind === 'unpaid') c.unpaidLeave += 0.5; else c.paidLeave += 0.5; }
        else if (lv.kind === 'unpaid') c.unpaidLeave++;
        else c.paidLeave++;
        break;
      }
      case 'OFF': c.off++; break;
      case 'HOL': c.holiday++; break;
      case 'A': c.absent++; break;
      default: c.notYet++;
    }
  }
  c.hours = r2(c.hours);
  return c;
}

export function buildRow(opts: {
  uid: string; name: string; month: string; pay: PayRecord; counts: DayCounts; inputs?: SheetInputs;
}): SheetRow {
  const { uid, name, month, pay, counts } = opts;
  const inputs = { ...emptyInputs(), ...(opts.inputs ?? {}) };
  const monthDays = datesInMonth(month).length;
  const warnings: string[] = [];
  let base = 0, payDays = 0, lopDays = 0, basis = '';
  let piece: SheetRow['piece'] = null;

  if (pay.work_type === 'full_time') {
    lopDays = r2(counts.absent + counts.outsidePending + counts.unpaidLeave + counts.half * 0.5);
    payDays = r2(monthDays - counts.notYet - lopDays);
    const perDay = pay.monthly_fixed / monthDays;
    base = rupee(perDay * Math.max(0, monthDays - lopDays - counts.notYet));
    basis = `₹${pay.monthly_fixed.toLocaleString('en-IN')} ÷ ${monthDays} days × ${payDays} paid days`;
  } else if (pay.work_type === 'part_time') {
    if (pay.rate_type === 'hourly') {
      payDays = counts.present + counts.half;
      base = rupee(counts.hours * pay.rate);
      basis = `${counts.hours} hours × ₹${pay.rate}`;
    } else {
      payDays = r2(counts.present + counts.half * 0.5);
      base = rupee(payDays * pay.rate);
      basis = `${payDays} days × ₹${pay.rate}`;
    }
  } else {
    const inContract = monthDays - counts.outOfContract;
    if (pay.contract_rate_per === 'month') {
      payDays = inContract;
      base = rupee((pay.contract_rate * inContract) / monthDays);
      basis = inContract === monthDays ? `₹${pay.contract_rate.toLocaleString('en-IN')} for the month` : `₹${pay.contract_rate.toLocaleString('en-IN')} × ${inContract}/${monthDays} days in contract`;
    } else {
      piece = { rate: pay.contract_rate, unit: pay.contract_rate_per === 'job' ? 'jobs' : 'pieces' };
    }
    if (inContract === 0) warnings.push('Not under contract this month');
  }

  if (counts.notYet > 0) warnings.push(`Month not finished: ${counts.notYet} day${counts.notYet > 1 ? 's' : ''} still to come`);
  if (counts.outsidePending > 0) warnings.push(`${counts.outsidePending} outside check-in${counts.outsidePending > 1 ? 's' : ''} not approved yet (counted as absent)`);
  if (!pay.account_number || !pay.ifsc) warnings.push('No salary bank account');

  return applyInputs({
    uid, name, work_type: pay.work_type, counts, payDays, lopDays, basis, base, inputs,
    pf: pay.pf, esi: pay.esi, tds: pay.tds, otherDeduction: pay.other_deduction,
    gross: 0, deductions: 0, net: 0, warnings, piece, variableCap: pay.work_type === 'full_time' ? pay.monthly_variable : 0,
    bank: { name: pay.bank_name, account_name: pay.account_name, account_number: pay.account_number, ifsc: pay.ifsc },
  }, inputs);
}

const INPUT_WARNINGS = ['Enter how many', 'Deductions are more', 'Incentive is above'];

/** Works out the money columns from what HR typed (incentive, additions, advance, quantity). */
export function applyInputs(row: SheetRow, typed: SheetInputs): SheetRow {
  const inputs = { ...emptyInputs(), ...typed };
  const warnings = row.warnings.filter((w) => !INPUT_WARNINGS.some((p) => w.startsWith(p)));
  let { base, basis } = row;
  if (row.piece) {
    base = rupee(inputs.quantity * row.piece.rate);
    basis = `${inputs.quantity} ${row.piece.unit} × ₹${row.piece.rate}`;
    if (!inputs.quantity) warnings.push(`Enter how many ${row.piece.unit} this month`);
  }
  if (row.variableCap > 0 && inputs.incentive > row.variableCap) warnings.push(`Incentive is above the usual ₹${row.variableCap.toLocaleString('en-IN')}`);
  const gross = rupee(base + inputs.incentive + inputs.addition);
  const deductions = rupee(row.pf + row.esi + row.tds + row.otherDeduction + inputs.extraDeduction);
  if (gross - deductions < 0) warnings.push('Deductions are more than the pay; net set to ₹0');
  return { ...row, base, basis, inputs, gross, deductions, net: Math.max(0, gross - deductions), warnings };
}

export function sheetTotals(rows: SheetRow[]) {
  return rows.reduce((t, r) => ({ gross: t.gross + r.gross, deductions: t.deductions + r.deductions, net: t.net + r.net }), { gross: 0, deductions: 0, net: 0 });
}

const csvCell = (v: string | number) => {
  const s = String(v ?? '');
  // Stop spreadsheet formula injection from names/notes.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n');

/** Bank upload file: one line per person with something to pay. */
export function bankCsv(rows: SheetRow[]): string {
  return toCsv([
    ['Name', 'Account name', 'Account number', 'IFSC', 'Bank', 'Amount'],
    ...rows.filter((r) => r.net > 0).map((r) => [r.name, r.bank.account_name || r.name, r.bank.account_number, r.bank.ifsc, r.bank.name, r.net]),
  ]);
}

/** Full sheet for the records. */
export function sheetCsv(rows: SheetRow[]): string {
  return toCsv([
    ['Name', 'Work type', 'Present', 'Late', 'Half days', 'Paid leave', 'Unpaid leave', 'Absent', 'Hours', 'Paid days', 'Loss of pay days', 'Base', 'Incentive', 'Other addition', 'PF', 'ESI', 'TDS', 'Other deduction', 'Extra deduction', 'Gross', 'Deductions', 'Net', 'Note'],
    ...rows.map((r) => [r.name, r.work_type, r.counts.present, r.counts.late, r.counts.half, r.counts.paidLeave, r.counts.unpaidLeave, r.counts.absent + r.counts.outsidePending, r.counts.hours, r.payDays, r.lopDays, r.base, r.inputs.incentive, r.inputs.addition, r.pf, r.esi, r.tds, r.otherDeduction, r.inputs.extraDeduction, r.gross, r.deductions, r.net, r.inputs.note]),
  ]);
}

