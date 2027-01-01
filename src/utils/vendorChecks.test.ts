import test from 'node:test';
import assert from 'node:assert/strict';
import { gstinChecksumOk, validGstin, validPan, validIfsc, normalizeName, vendorChecks, stateFromGstin } from './vendorChecks';

// Build a GSTIN with a correct check digit for tests.
function withCheck(first14: string) {
  for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (gstinChecksumOk(first14 + c)) return first14 + c;
  throw new Error('no check digit');
}

test('vendor: GSTIN format, check digit and state', () => {
  const g = withCheck('33ABCDE1234F1Z');
  assert.equal(validGstin(g), true);
  assert.equal(validGstin(g.slice(0, 14) + (g[14] === 'A' ? 'B' : 'A')), false);
  assert.equal(validGstin('33ABCDE1234F1X5'), false);
  assert.equal(stateFromGstin(g), 'Tamil Nadu');
  assert.equal(validPan('abcde1234f'), true);
  assert.equal(validPan('ABCD1234F'), false);
  assert.equal(validIfsc('SBIN0001234'), true);
  assert.equal(validIfsc('SBIN1001234'), false);
});

test('vendor: names match across Pvt/Ltd spellings but not Pvt vs OPC', () => {
  assert.equal(normalizeName('Eco Trophies Innovations Pvt. Ltd.'), normalizeName('ECO TROPHIES INNOVATIONS PRIVATE LIMITED'));
  assert.notEqual(normalizeName('Eco Trophies Innovations (OPC) Pvt Ltd'), normalizeName('Eco Trophies Innovations Pvt Ltd'));
});

test('vendor: checks flag PAN not inside GSTIN, missing docs and name mismatch', () => {
  const g = withCheck('33ABCDE1234F1Z');
  const checks = vendorChecks({
    legal_name: 'Shree Acrylics Pvt Ltd', gstin: g, pan: 'ZZZZZ9999Z', bank_account_name: 'Shree Acrylics', ifsc: 'HDFC0000123',
    documents: { pan: 'x', gst: 'y' }, agreements_signed: true,
  });
  const bad = checks.filter((c) => !c.ok).map((c) => c.label);
  assert.ok(bad.includes('GSTIN contains the PAN'));
  assert.ok(bad.includes('Bank account name matches legal name'));
  assert.ok(bad.includes('Cancelled cheque'));
  assert.ok(!bad.includes('MSME / Udyam certificate'));
  assert.ok(!bad.includes('Agreements signed'));
});
