import test from 'node:test';
import assert from 'node:assert/strict';
import { isOnlyPhoneNumber, formatWhatsAppNumberDisplay } from './whatsappNumberUtils';

test('isOnlyPhoneNumber detects pure phone numbers and missing names', () => {
  // Empty or missing name
  assert.equal(isOnlyPhoneNumber('', '9876543210'), true);
  assert.equal(isOnlyPhoneNumber(null, '9876543210'), true);
  assert.equal(isOnlyPhoneNumber(undefined, '9876543210'), true);
  assert.equal(isOnlyPhoneNumber('   ', '9876543210'), true);

  // Pure 10-digit or 12-digit numbers
  assert.equal(isOnlyPhoneNumber('9876543210'), true);
  assert.equal(isOnlyPhoneNumber('+91 98765 43210'), true);
  assert.equal(isOnlyPhoneNumber('+919876543210'), true);
  assert.equal(isOnlyPhoneNumber('91-9876543210'), true);
  assert.equal(isOnlyPhoneNumber('+1 (555) 123-4567'), true);

  // Lead + phone number patterns
  assert.equal(isOnlyPhoneNumber('Lead 9876543210'), true);
  assert.equal(isOnlyPhoneNumber('Lead +91 98765 43210'), true);
  assert.equal(isOnlyPhoneNumber('Lead: 9876543210'), true);
  assert.equal(isOnlyPhoneNumber('Lead #9876543210'), true);
  assert.equal(isOnlyPhoneNumber('Lead'), true);

  // Name identical to phone
  assert.equal(isOnlyPhoneNumber('+91 98765 43210', '+91 98765 43210'), true);
  assert.equal(isOnlyPhoneNumber('9876543210', '+91 98765 43210'), true);
});

test('isOnlyPhoneNumber detects real contact and company names properly', () => {
  assert.equal(isOnlyPhoneNumber('Rajesh Kumar'), false);
  assert.equal(isOnlyPhoneNumber('Apex Academy'), false);
  assert.equal(isOnlyPhoneNumber('Priya - St. Joseph School'), false);
  assert.equal(isOnlyPhoneNumber('Vikram (Trophy Mart)'), false);
  assert.equal(isOnlyPhoneNumber('Lead 50 trophies requirement'), false);
});
