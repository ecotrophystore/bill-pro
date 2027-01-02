import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankStatement, parseBankDate, parseAmount } from './bankStatement';

test('dates: Indian formats, day first', () => {
  assert.equal(parseBankDate('02/01/27'), '2027-01-02');
  assert.equal(parseBankDate('02-01-2027'), '2027-01-02');
  assert.equal(parseBankDate('2027-01-02'), '2027-01-02');
  assert.equal(parseBankDate('02 Jan 2027'), '2027-01-02');
  assert.equal(parseBankDate('02-Jan-27'), '2027-01-02');
  assert.equal(parseBankDate('Opening balance'), null);
});

test('amounts with Indian grouping and brackets', () => {
  assert.equal(parseAmount('1,23,456.50'), 123456.5);
  assert.equal(parseAmount('(200)'), -200);
  assert.equal(parseAmount(''), 0);
});

test('HDFC-style statement: header after bank details, split money columns', () => {
  const csv = [
    'HDFC BANK Ltd,,,,,,',
    'Account No :,XXXX1234,,,,,',
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    '02/01/27,"UPI-SRI VIDYA SCHOOL-PAYMENT, ADVANCE",000123,02/01/27,,"12,400.00","1,05,000.00"',
    '03/01/27,NEFT-ACRYLIC TRADERS,UTR99,03/01/27,"8,000.00",,"97,000.00"',
    ',,,,,,',
    'Statement Summary,,,,,,',
  ].join('\n');
  const s = parseBankStatement(csv);
  assert.equal(s.lines.length, 2);
  assert.deepEqual(s.lines[0], { date: '2027-01-02', description: 'UPI-SRI VIDYA SCHOOL-PAYMENT, ADVANCE', ref: '000123', debit: 0, credit: 12400, balance: 105000 });
  assert.equal(s.lines[1].debit, 8000);
  assert.equal(s.from, '2027-01-02');
  assert.equal(s.to, '2027-01-03');
});

test('single amount column with Dr/Cr', () => {
  const csv = 'Transaction Date,Description,Amount,Dr / Cr,Balance\n05-01-2027,Cash deposit,500,CR,1500\n06-01-2027,ATM,200,DR,1300';
  const s = parseBankStatement(csv);
  assert.equal(s.lines[0].credit, 500);
  assert.equal(s.lines[1].debit, 200);
});

test('a file without bank columns is refused clearly', () => {
  assert.throws(() => parseBankStatement('Name,Phone\nA,1'), /column names/);
});
