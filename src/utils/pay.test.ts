import test from 'node:test';
import assert from 'node:assert/strict';
import { daysToContractEnd, emptyPay, maskAccount, monthlyNet, normalizePay, payChanges, payLine, payProblems } from './pay';

test('pay: full-time needs monthly pay; numbers can’t be negative', () => {
  const p = emptyPay('full_time');
  assert.ok(payProblems(p).includes('Enter the monthly fixed pay'));
  assert.deepEqual(payProblems({ ...p, monthly_fixed: 25000 }), []);
  assert.ok(payProblems({ ...p, monthly_fixed: 25000, pf: -1 }).includes('PF must be 0 or more'));
});

test('pay: part-time needs a rate; contract needs dates in order and a rate', () => {
  assert.ok(payProblems(emptyPay('part_time')).some((m) => m.includes('hourly rate')));
  const c = { ...emptyPay('contract'), contract_rate: 30000, contract_start: '2027-02-01', contract_end: '2027-01-01' };
  assert.ok(payProblems(c).includes('Contract end is before the start'));
  assert.deepEqual(payProblems({ ...c, contract_end: '2027-07-31' }), []);
});

test('pay: bank details are checked when given', () => {
  const p = { ...emptyPay(), monthly_fixed: 20000 };
  assert.ok(payProblems({ ...p, ifsc: 'SBIN1234' }).some((m) => m.startsWith('IFSC')));
  assert.deepEqual(payProblems({ ...p, ifsc: 'SBIN0001234', account_number: '123456789012' }), []);
  assert.ok(payProblems({ ...p, account_number: '12ab' }).some((m) => m.startsWith('Account number')));
});

test('pay: history lists what changed and masks account numbers', () => {
  const before = { ...emptyPay(), monthly_fixed: 20000, account_number: '111122223333' };
  const after = { ...before, monthly_fixed: 22000, account_number: '999988887777' };
  const ch = payChanges(before, after);
  assert.deepEqual(ch.map((c) => c.field), ['monthly_fixed', 'account_number']);
  assert.equal(ch[1]!.from, '•••• 3333');
  assert.equal(ch[1]!.to, '•••• 7777');
  assert.deepEqual(payChanges(before, { ...before, weekly_off: ['sun'] }), []);
});

test('pay: first record lists only the fields that were filled', () => {
  const ch = payChanges(null, { ...emptyPay(), monthly_fixed: 18000 });
  assert.ok(ch.some((c) => c.field === 'monthly_fixed'));
  assert.ok(!ch.some((c) => c.field === 'bank_name'));
});

test('pay: net, contract days and the short line', () => {
  assert.equal(monthlyNet({ ...emptyPay(), monthly_fixed: 25000, pf: 1800, esi: 0, tds: 200 }), 23000);
  assert.equal(daysToContractEnd({ work_type: 'contract', contract_end: '2027-01-16' }, '2027-01-01'), 15);
  assert.equal(daysToContractEnd({ work_type: 'full_time', contract_end: '2027-01-16' }, '2027-01-01'), undefined);
  assert.equal(payLine({ ...emptyPay('part_time'), rate: 150 }), '₹150 / hour');
  assert.equal(maskAccount('1234'), '1234');
  assert.equal(normalizePay({ work_type: 'contract' } as never).contract_rate_per, 'month');
});
