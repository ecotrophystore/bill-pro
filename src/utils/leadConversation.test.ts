import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fromSavedMessage,
  fromWhatsAppWebMessage,
  mergeLeadConversation,
  phoneVariants,
  samePhone,
  whoseTurn
} from './leadConversation';

const T = Date.UTC(2026, 11, 31, 5, 0, 0);

test('phone variants cover the ways a number is stored', () => {
  const v = phoneVariants('+91 81431 43501');
  assert.ok(v.includes('918143143501'));
  assert.ok(v.includes('8143143501'));
  assert.ok(v.includes('+918143143501'));
  assert.ok(v.length <= 10);
  assert.deepEqual(phoneVariants(''), []);
  assert.ok(samePhone('08143143501', '918143143501'));
});

test('both sides of the chat appear, oldest first', () => {
  const saved = [
    { id: 'a', direction: 'inbound', content: 'Need 150 trophies', created_at: { seconds: T / 1000 } }
  ].map(fromSavedMessage);
  const web = [
    { id: 'w1', sessionId: 's1', fromMe: false, text: 'Need 150 trophies', timestamp: T + 20_000 },
    { id: 'w2', sessionId: 's1', fromMe: true, text: 'Sure, sending the catalogue', timestamp: T + 60_000 },
    { id: 'w3', sessionId: 's1', fromMe: false, text: 'Price?', timestamp: T + 120_000 }
  ].map(fromWhatsAppWebMessage);
  const lines = mergeLeadConversation(saved, web);
  // The enquiry saved by the sync and the same one from WhatsApp Web count once.
  assert.deepEqual(lines.map((l) => [l.direction, l.text]), [
    ['inbound', 'Need 150 trophies'],
    ['outbound', 'Sure, sending the catalogue'],
    ['inbound', 'Price?']
  ]);
  const turn = whoseTurn(lines, T + 180_000);
  assert.equal(turn.waitingOn, 'us');
  assert.equal(turn.sinceMs, 60_000);
});

test('the same words on different days are two messages', () => {
  const lines = mergeLeadConversation(
    [fromWhatsAppWebMessage({ id: '1', fromMe: true, text: 'Hi', timestamp: T })],
    [fromWhatsAppWebMessage({ id: '2', fromMe: true, text: 'Hi', timestamp: T + 86_400_000 })]
  );
  assert.equal(lines.length, 2);
  assert.equal(whoseTurn(lines, T + 86_400_000).waitingOn, 'customer');
});

test('a saved reply still being written (no time yet) is not shown twice', () => {
  const lines = mergeLeadConversation(
    [fromSavedMessage({ id: 'x', direction: 'outbound', content: 'Quotation sent', created_at: null })],
    [fromWhatsAppWebMessage({ id: 'y', fromMe: true, text: 'Quotation sent', timestamp: T })]
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0].at, T);
});

test('empty messages are dropped, attachments are kept', () => {
  const lines = mergeLeadConversation([
    fromSavedMessage({ id: 'e', direction: 'inbound', content: '  ' }),
    fromWhatsAppWebMessage({ id: 'm', fromMe: false, text: '', hasMedia: true, mediaType: 'image', timestamp: T })
  ]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].mediaType, 'image');
  assert.equal(whoseTurn([]).waitingOn, 'nobody');
});

test("a closed lead shows only its own period, not the customer's later messages", async () => {
  const { leadChatWindow, splitByWindow } = await import('./leadConversation');
  const DAY = 86_400_000;
  const created = T;
  const closed = T + 10 * DAY;
  const at = (d: number, id: string, fromMe = false) =>
    fromWhatsAppWebMessage({ id, fromMe, text: `m${id}`, timestamp: T + d * DAY });
  const lines = mergeLeadConversation([at(-30, 'old'), at(0, 'a'), at(5, 'b', true), at(40, 'new')]);

  const closedLead = splitByWindow(lines, leadChatWindow({ createdAt: created, closedAt: closed, open: false }));
  assert.deepEqual(closedLead.inside.map((l) => l.text), ['ma', 'mb']);
  assert.equal(closedLead.before, 1);
  assert.equal(closedLead.after, 1);

  const openLead = splitByWindow(lines, leadChatWindow({ createdAt: T + 39 * DAY, open: true }));
  assert.deepEqual(openLead.inside.map((l) => l.text), ['mnew']);
  assert.equal(openLead.before, 3);
});

test('our messages are labelled team, AI or automatic', async () => {
  const { classifySender } = await import('./leadConversation');
  assert.equal(classifySender({ sentBy: 'ai' }), 'ai');
  assert.equal(classifySender({ triggeredBy: 'stage_change_auto' }), 'automation');
  assert.equal(classifySender({ triggeredBy: 'daily_730am_followup_cloud_function' }), 'automation');
  assert.equal(classifySender({ triggeredBy: 'welcome_kit_automation' }), 'automation');
  assert.equal(classifySender({ triggeredBy: 'live_chat' }), 'team');
  assert.equal(classifySender({ triggeredBy: 'manual' }), 'team');
  assert.equal(classifySender({}), 'team');

  // WhatsApp Web copy wins the merge, but keeps the "AI" label from the saved copy.
  const lines = mergeLeadConversation(
    [fromWhatsAppWebMessage({ id: 'w', fromMe: true, text: 'Here is the price', timestamp: T })],
    [fromSavedMessage({ id: 's', direction: 'outbound', sentBy: 'ai', content: 'Here is the price', created_at: T + 1000 })]
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0].sentBy, 'ai');
});

test('custom pipeline stages get the right playbook', async () => {
  const { playbookKeyFor } = await import('./salesIntelligenceEngine');
  assert.equal(playbookKeyFor('ready_for_dispatch'), 'dispatch');
  assert.equal(playbookKeyFor('stage_17', 'Ready for Dispatch'), 'dispatch');
  assert.equal(playbookKeyFor('printing'), 'production');
  assert.equal(playbookKeyFor('quotation_sent'), 'quotation_sent');
  assert.equal(playbookKeyFor('not_now'), 'lost_cancelled');
  assert.equal(playbookKeyFor('x', 'Delivered'), 'completed');
  assert.equal(playbookKeyFor('mystery'), 'new_enquiry');
});
