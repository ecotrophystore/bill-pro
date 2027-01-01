import test from 'node:test';
import assert from 'node:assert/strict';
import { applyInputs, bankCsv, buildRow, countDays, sheetTotals } from './salarySheet';
import { DEFAULT_SETTINGS, type AttendanceDay, type LeaveRequest } from './attendance';
import { emptyPay } from './pay';

// January 2027: 31 days, Sundays are 3, 10, 17, 24, 31.
const M = '2027-01';
const ist = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+05:30`);
const day = (date: string, inAt = '09:20', outAt = '18:00', status: AttendanceDay['status'] = 'present'): AttendanceDay =>
  ({ uid: 'u', date, status, check_in: { at: ist(date, inAt), inside: true }, check_out: { at: ist(date, outAt), inside: true } });
const workdays = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2027-01-${String(from + i).padStart(2, '0')}`)
  .filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0);
const S = { ...DEFAULT_SETTINGS, weekly_off: [0] };

test('salary: full-time, full month present gets full pay minus deductions', () => {
  const pay = { ...emptyPay('full_time'), monthly_fixed: 31000, pf: 1800, tds: 200 };
  const counts = countDays({ month: M, pay, days: workdays(1, 31).map((d) => day(d)), leaves: [], settings: S, today: '2027-02-01' });
  assert.equal(counts.present, 26); assert.equal(counts.off, 5); assert.equal(counts.absent, 0);
  const row = buildRow({ uid: 'u', name: 'TEST', month: M, pay, counts });
  assert.equal(row.base, 31000); assert.equal(row.net, 29000); assert.equal(row.lopDays, 0);
});

test('salary: absent days, unpaid leave and short days lose pay; paid leave does not', () => {
  const pay = { ...emptyPay('full_time'), monthly_fixed: 31000 };
  const present = workdays(1, 31).filter((d) => !['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'].includes(d));
  const days = present.map((d) => (d === '2027-01-12' ? day(d, '09:20', '12:00') : day(d)));
  const leaves: LeaveRequest[] = [
    { uid: 'u', from: '2027-01-06', to: '2027-01-06', kind: 'casual', status: 'approved' },
    { uid: 'u', from: '2027-01-07', to: '2027-01-07', kind: 'unpaid', status: 'approved' },
  ];
  const counts = countDays({ month: M, pay, days, leaves, settings: S, today: '2027-02-01' });
  assert.equal(counts.absent, 2); // 5th and 8th
  assert.equal(counts.paidLeave, 1); assert.equal(counts.unpaidLeave, 1); assert.equal(counts.half, 1);
  const row = buildRow({ uid: 'u', name: 'TEST', month: M, pay, counts });
  assert.equal(row.lopDays, 3.5); // 2 absent + 1 unpaid + half
  assert.equal(row.base, 27500); // 1000/day × 27.5
});

test('salary: late days are counted but still paid; outside check-in waits', () => {
  const pay = { ...emptyPay('full_time'), monthly_fixed: 31000 };
  const days = workdays(1, 31).map((d) => (d === '2027-01-04' ? day(d, '10:30', '18:00', 'late') : d === '2027-01-05' ? day(d, '09:20', '18:00', 'outside_pending') : day(d)));
  const counts = countDays({ month: M, pay, days, leaves: [], settings: S, today: '2027-02-01' });
  assert.equal(counts.late, 1); assert.equal(counts.outsidePending, 1);
  const row = buildRow({ uid: 'u', name: 'TEST', month: M, pay, counts });
  assert.equal(row.base, 30000);
  assert.ok(row.warnings.some((w) => w.includes('outside check-in')));
});

test('salary: part-time hourly pays hours worked; daily pays days', () => {
  const hourly = { ...emptyPay('part_time'), rate: 150 };
  const days = ['2027-01-04', '2027-01-05'].map((d) => day(d, '10:00', '14:00'));
  const c = countDays({ month: M, pay: hourly, days, leaves: [], settings: { ...S, half_day_hours: 3 }, today: '2027-02-01' });
  assert.equal(c.hours, 8);
  assert.equal(buildRow({ uid: 'u', name: 'T', month: M, pay: hourly, counts: c }).base, 1200);
  const daily = { ...emptyPay('part_time'), rate_type: 'daily' as const, rate: 700 };
  assert.equal(buildRow({ uid: 'u', name: 'T', month: M, pay: daily, counts: c }).base, 1400);
});

test('salary: contract month is prorated; per-piece needs a quantity', () => {
  const pay = { ...emptyPay('contract'), contract_rate: 31000, contract_rate_per: 'month' as const, contract_start: '2027-01-11', contract_end: '2027-06-30' };
  const c = countDays({ month: M, pay, days: [], leaves: [], settings: S, today: '2027-02-01' });
  assert.equal(c.outOfContract, 10);
  assert.equal(buildRow({ uid: 'u', name: 'T', month: M, pay, counts: c }).base, 21000);
  const piece = { ...pay, contract_rate_per: 'piece' as const, contract_rate: 40, contract_start: '2027-01-01' };
  const c2 = countDays({ month: M, pay: piece, days: [], leaves: [], settings: S, today: '2027-02-01' });
  const none = buildRow({ uid: 'u', name: 'T', month: M, pay: piece, counts: c2 });
  assert.ok(none.warnings.some((w) => w.includes('pieces')));
  assert.equal(buildRow({ uid: 'u', name: 'T', month: M, pay: piece, counts: c2, inputs: { incentive: 0, addition: 0, extraDeduction: 0, quantity: 250, note: '' } }).base, 10000);
});

test('salary: unfinished month warns; incentive and extra deduction apply; net never below 0', () => {
  const pay = { ...emptyPay('full_time'), monthly_fixed: 31000, monthly_variable: 2000 };
  const c = countDays({ month: M, pay, days: workdays(1, 15).map((d) => day(d)), leaves: [], settings: S, today: '2027-01-16' });
  const row = buildRow({ uid: 'u', name: 'T', month: M, pay, counts: c, inputs: { incentive: 3000, addition: 500, extraDeduction: 1000, quantity: 0, note: '' } });
  assert.ok(row.warnings.some((w) => w.startsWith('Month not finished')));
  assert.ok(row.warnings.some((w) => w.startsWith('Incentive is above')));
  assert.equal(row.base, 15000); assert.equal(row.net, 17500);
  const broke = buildRow({ uid: 'u', name: 'T', month: M, pay: { ...pay, pf: 50000 }, counts: c });
  assert.equal(broke.net, 0);
});

test('salary: bank file lists only people with pay, and blocks formula injection', () => {
  const pay = { ...emptyPay('full_time'), monthly_fixed: 31000, account_number: '123456789012', ifsc: 'SBIN0001234', account_name: '=HYPERLINK("x")' };
  const c = countDays({ month: M, pay, days: workdays(1, 31).map((d) => day(d)), leaves: [], settings: S, today: '2027-02-01' });
  const a = buildRow({ uid: 'a', name: 'TEST A', month: M, pay, counts: c });
  const b = buildRow({ uid: 'b', name: 'TEST B', month: M, pay: { ...pay, pf: 99999 }, counts: c });
  const csv = bankCsv([a, b]);
  assert.equal(csv.split('\n').length, 2);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.equal(sheetTotals([a, b]).net, 31000);
});

test('salary: typing a quantity or incentive later re-works the row the same way', () => {
  const piece = { ...emptyPay('contract'), contract_rate: 40, contract_rate_per: 'piece' as const, contract_start: '2027-01-01', contract_end: '2027-12-31', account_number: '123456789012', ifsc: 'SBIN0001234' };
  const c = countDays({ month: M, pay: piece, days: [], leaves: [], settings: S, today: '2027-02-01' });
  const row = buildRow({ uid: 'u', name: 'T', month: M, pay: piece, counts: c });
  assert.equal(row.piece?.unit, 'pieces');
  const typed = applyInputs(row, { incentive: 500, addition: 0, extraDeduction: 0, quantity: 250, note: '' });
  assert.equal(typed.base, 10000); assert.equal(typed.net, 10500);
  assert.deepEqual(typed.warnings, []);
  assert.equal(JSON.stringify(row).includes('undefined'), false);
});
