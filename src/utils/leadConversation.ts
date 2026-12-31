// One timeline for a lead's chat, built from every place messages live:
// Firestore `messages` (saved by the sync, Meta webhooks, our sends) and the
// local WhatsApp Web service (full history of both sides while it runs).

export type ChatDirection = 'inbound' | 'outbound';

export interface LeadChatLine {
  id: string;
  direction: ChatDirection;
  text: string;
  at: number; // epoch ms, 0 when unknown
  platform: string; // whatsapp | instagram | facebook_messenger | ...
  source: 'saved' | 'whatsapp_web';
  senderName?: string;
  mediaType?: string;
  /** For our messages: a person on the team, the AI, or an automatic message. */
  sentBy?: SentBy;
}

export type SentBy = 'team' | 'ai' | 'automation';

const AUTOMATION_TRIGGER = /stage_change|^auto|welcome|follow_?up|testimonial|730am|daily|reminder|campaign|broadcast/i;

/** Who sent one of our saved messages, from the fields each sender writes. */
export function classifySender(doc: any): SentBy {
  const explicit = String(doc?.sentBy || '').toLowerCase();
  if (explicit === 'ai' || explicit === 'automation' || explicit === 'team') return explicit as SentBy;
  if (doc?.ai_generated || doc?.aiReply || doc?.sent_by_ai) return 'ai';
  const trigger = String(doc?.triggeredBy || '');
  if (/(^|_)ai(_|$)|agent/i.test(trigger)) return 'ai';
  if (AUTOMATION_TRIGGER.test(trigger)) return 'automation';
  return 'team';
}

/** Phone spellings a lead's number may be stored under (max 10, for Firestore `in`). */
export function phoneVariants(raw?: string | null): string[] {
  const trimmed = String(raw || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return [];
  const local10 = digits.length > 10 ? digits.slice(-10) : digits;
  const canonical = digits.length === 10 ? `91${digits}` : digits;
  return Array.from(
    new Set([trimmed, digits, canonical, `+${canonical}`, local10, `0${local10}`].filter(Boolean))
  ).slice(0, 10);
}

/** True when two numbers are the same phone (compares the last 10 digits). */
export function samePhone(a?: string | null, b?: string | null): boolean {
  const da = String(a || '').replace(/\D/g, '').slice(-10);
  const dbb = String(b || '').replace(/\D/g, '').slice(-10);
  return da.length >= 8 && da === dbb;
}

function toMillis(value: any): number {
  if (!value) return 0;
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

/** A Firestore `messages` document as a chat line. */
export function fromSavedMessage(doc: any): LeadChatLine | null {
  const text = String(doc?.content ?? doc?.text ?? '').trim();
  const mediaType = doc?.mediaType || (doc?.type && doc.type !== 'text' ? doc.type : undefined);
  if (!text && !mediaType) return null;
  return {
    id: `saved:${doc.id}`,
    direction: doc.direction === 'outbound' || doc.fromMe === true ? 'outbound' : 'inbound',
    text,
    at: toMillis(doc.created_at ?? doc.timestamp ?? doc.createdAt),
    platform: doc.platform || 'whatsapp',
    source: 'saved',
    senderName: doc.senderName,
    mediaType,
    sentBy: doc.direction === 'outbound' || doc.fromMe === true ? classifySender(doc) : undefined
  };
}

/** A message from the local WhatsApp Web service as a chat line. */
export function fromWhatsAppWebMessage(msg: any): LeadChatLine | null {
  const text = String(msg?.text || '').trim();
  if (!text && !msg?.hasMedia) return null;
  return {
    id: `wa:${msg.sessionId || ''}:${msg.id}`,
    direction: msg.fromMe ? 'outbound' : 'inbound',
    text,
    at: toMillis(msg.timestamp),
    platform: 'whatsapp',
    source: 'whatsapp_web',
    senderName: msg.senderName,
    mediaType: msg.hasMedia ? msg.mediaType || 'media' : undefined
  };
}

const normalise = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 160);
const SAME_MESSAGE_WINDOW_MS = 3 * 60 * 1000;

/**
 * Merge lines from every source into one oldest-first timeline. The same
 * message often exists twice (saved by the sync and in WhatsApp Web history);
 * lines with the same direction and text within 3 minutes are one message.
 * A saved copy with no time (still being written) matches any time.
 */
export function mergeLeadConversation(...groups: (LeadChatLine | null)[][]): LeadChatLine[] {
  const all = groups.flat().filter((l): l is LeadChatLine => Boolean(l));
  // WhatsApp Web copies first: they carry the exact send time.
  all.sort((a, b) => (a.source === b.source ? 0 : a.source === 'whatsapp_web' ? -1 : 1));
  const kept: LeadChatLine[] = [];
  const seenIds = new Set<string>();
  for (const line of all) {
    if (seenIds.has(line.id)) continue;
    seenIds.add(line.id);
    const key = normalise(line.text);
    const dupe = key
      ? kept.find(
          (k) =>
            k.direction === line.direction &&
            normalise(k.text) === key &&
            (!k.at || !line.at || Math.abs(k.at - line.at) <= SAME_MESSAGE_WINDOW_MS)
        )
      : undefined;
    if (dupe) {
      if (!dupe.at && line.at) dupe.at = line.at;
      // The saved copy knows who sent it (AI / automatic); WhatsApp Web does not.
      if (line.sentBy && line.sentBy !== 'team') dupe.sentBy = line.sentBy;
      else if (!dupe.sentBy && line.sentBy) dupe.sentBy = line.sentBy;
      continue;
    }
    kept.push({ ...line });
  }
  return kept.sort((a, b) => (a.at || Number.MAX_SAFE_INTEGER) - (b.at || Number.MAX_SAFE_INTEGER));
}

export interface ConversationTurn {
  /** Who has to act next: 'us' when the customer wrote last. */
  waitingOn: 'us' | 'customer' | 'nobody';
  /** How long since the last message, in ms (0 when unknown). */
  sinceMs: number;
}

export function whoseTurn(lines: LeadChatLine[], now = Date.now()): ConversationTurn {
  const last = lines[lines.length - 1];
  if (!last) return { waitingOn: 'nobody', sinceMs: 0 };
  return {
    waitingOn: last.direction === 'inbound' ? 'us' : 'customer',
    sinceMs: last.at ? Math.max(0, now - last.at) : 0
  };
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * The stretch of chat that belongs to one lead. A repeat customer's phone has
 * the chat of every order; a lead shows from just before it was opened and,
 * once closed (completed / lost / not now), up to shortly after it closed.
 */
export function leadChatWindow(opts: { createdAt?: number; closedAt?: number; open: boolean }): { from: number; to: number } {
  return {
    from: opts.createdAt ? opts.createdAt - 2 * DAY : 0,
    to: !opts.open && opts.closedAt ? opts.closedAt + DAY : Number.MAX_SAFE_INTEGER
  };
}

/** Split lines into this lead's period and the rest (earlier or later orders). */
export function splitByWindow(lines: LeadChatLine[], window: { from: number; to: number }) {
  const inside: LeadChatLine[] = [];
  let before = 0;
  let after = 0;
  for (const l of lines) {
    if (!l.at || (l.at >= window.from && l.at <= window.to)) inside.push(l);
    else if (l.at < window.from) before += 1;
    else after += 1;
  }
  return { inside, before, after };
}
