import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCustomerEnquiryLead,
  hasCommercialEnquirySignal,
  isCasualConversationOnly,
  isMediaOrSystemNoise,
} from './whatsappEnquiryQualifier';
import { extractMetaRequirements } from './metaRequirementExtractor';

test('Casual conversations and non-commercial queries are NOT qualified as leads', () => {
  const casualMessages = [
    'Hi',
    'Hello',
    'Good morning sir',
    'Where are you located?',
    'Is your shop open today?',
    'Can you call me tomorrow morning?',
    'Send location',
    'Call me when you are free',
    'Tomorrow I will come',
    'Are you free now?',
    'Thanks bro',
    'Ok noted',
    'Vanakkam, how are you?',
    'Please call this number 918769958579',
    'Sent 10 rs',
  ];

  for (const msg of casualMessages) {
    const isLead = isCustomerEnquiryLead({
      latestText: msg,
      combinedText: msg,
    });
    assert.strictEqual(
      isLead,
      false,
      `Expected "${msg}" to NOT be qualified as a lead, but got true`
    );
  }
});

test('Small numbers or noise amounts like "Rs 10" do NOT extract as commercial budget', () => {
  const text1 = 'Sent Rs 10 via gpay';
  const ext1 = extractMetaRequirements(text1);
  assert.strictEqual(ext1.budget, undefined, 'Rs 10 should not be extracted as commercial budget');

  const text2 = 'Call me in 10 mins';
  const ext2 = extractMetaRequirements(text2);
  assert.strictEqual(ext2.budget, undefined, '10 mins should not be extracted as commercial budget');

  const text3 = 'Budget around Rs 25,000 for 50 trophies';
  const ext3 = extractMetaRequirements(text3);
  assert.strictEqual(ext3.budget, '₹25,000', 'Realistic budget should be extracted');
});

test('Genuine trophy, award, medal, and memento enquiries ARE qualified as leads', () => {
  const validEnquiries = [
    'Need 50 wooden trophies for annual sports day',
    'Can you share quotation and catalog for crystal awards?',
    'Looking for 100 medals with ribbon for school convocation',
    'What is the price of 8 inch acrylic memento?',
    'Want to place order for 25 shields, budget around 15k',
    'Paid advance amount 5000 via UPI utr 123456789',
    '50 pcs trophy venum, model anupunga',
  ];

  for (const msg of validEnquiries) {
    const hasSignal = hasCommercialEnquirySignal(msg);
    assert.strictEqual(
      hasSignal,
      true,
      `Expected commercial signal for "${msg}", but got false`
    );

    const isLead = isCustomerEnquiryLead({
      latestText: msg,
      combinedText: msg,
    });
    assert.strictEqual(
      isLead,
      true,
      `Expected "${msg}" to be qualified as a lead, but got false`
    );
  }
});

test('Vendor and IndiaMART pitches are strictly rejected', () => {
  const vendorPitches = [
    'We are leading manufacturer of acrylic sheets and laser machines from Rajkot',
    'IndiaMART Buy Lead: Requirement for acrylic boards',
    'Special wholesale rate for dealers on sublimation heat press',
  ];

  for (const msg of vendorPitches) {
    const isLead = isCustomerEnquiryLead({
      latestText: msg,
      combinedText: msg,
    });
    assert.strictEqual(
      isLead,
      false,
      `Expected vendor pitch "${msg}" to be rejected, but got true`
    );
  }
});

test('SQL Rule 1: Inquiries with total budget below MOV (₹10,000) are rejected for new customers', () => {
  const belowMovLead = isCustomerEnquiryLead({
    latestText: 'Need 2 acrylic trophies, budget is 2500 total',
    combinedText: 'Need 2 acrylic trophies, budget is 2500 total',
    budget: '₹2,500'
  });
  assert.strictEqual(belowMovLead, false, 'Expected budget under ₹10,000 to be rejected as below MOV');

  const meetsMovLead = isCustomerEnquiryLead({
    latestText: 'Need trophies for corporate event, budget is 15000',
    combinedText: 'Need trophies for corporate event, budget is 15000',
    budget: '₹15,000'
  });
  assert.strictEqual(meetsMovLead, true, 'Expected budget of ₹15,000 to qualify as SQL');
});

test('SQL Rule 2 (Option B): Inquiries with unstated quantity still qualify for Requirement Pending pipeline stage', () => {
  const missingQtyLead = isCustomerEnquiryLead({
    latestText: 'Please share catalog and quotation for sports day trophies',
    combinedText: 'Please share catalog and quotation for sports day trophies'
  });
  assert.strictEqual(missingQtyLead, true, 'Expected commercial inquiry without quantity to qualify under Option B');
});

test('SQL Rule 3: Repeat customers auto-qualify as SQL even with low or unstated budget', () => {
  const repeatLead = isCustomerEnquiryLead({
    latestText: 'Need 5 mementos like last time, budget around 3000',
    combinedText: 'Need 5 mementos like last time, budget around 3000',
    budget: '₹3,000',
    isRepeatCustomer: true
  });
  assert.strictEqual(repeatLead, true, 'Expected repeat customer to bypass new-customer MOV and auto-qualify as SQL');
});

test('SQL Rule 4: Inquiries with ready logo/artwork files immediately qualify as High-Priority SQL', () => {
  const artworkLead = isCustomerEnquiryLead({
    latestText: 'Sharing our school logo in CDR vector format for trophies',
    combinedText: 'Sharing our school logo in CDR vector format for trophies',
    hasArtworkOrLogo: true
  });
  assert.strictEqual(artworkLead, true, 'Expected ready artwork/logo to auto-qualify as High-Priority SQL');
});
