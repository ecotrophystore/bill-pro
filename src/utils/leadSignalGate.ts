/**
 * Lead Signal Gate — the single rule every WhatsApp path uses before a chat becomes a CRM lead.
 *
 * Rule (agreed with sales head, see docs/crm-redesign-spec.md):
 *  - Same rules for everyone, saved contacts included.
 *  - A chat is a sales lead only if the customer's messages contain ANY ONE of:
 *      event details · trophy / award need · pricing question · location (city / delivery address)
 *  - The whole chat is judged, not only the latest message.
 *  - Promotions (brand broadcasts, vendor pitches, other trophy shops, forwarded messages) never become leads.
 *  - Everything that does not qualify goes to the "Maybe a lead?" review tray.
 */

import {
  WHATSAPP_NUMBERED_QTY_RE,
  WHATSAPP_SPAM_OR_ALERT_RE,
  WHATSAPP_VENDOR_OR_INDIAMART_RE
} from './whatsappEnquiryQualifier';

export type LeadSignalKey = 'event' | 'product' | 'pricing' | 'location';

export type LeadGateVerdict = 'lead' | 'review' | 'ignore';

export type LeadReviewCategory = 'maybe' | 'promo';

export interface LeadGateResult {
  verdict: LeadGateVerdict;
  /** Only set when verdict === 'review' */
  category?: LeadReviewCategory;
  signals: Record<LeadSignalKey, boolean>;
  /** Short words that triggered each signal / block, for the review tray and audit */
  matched: string[];
  reason: string;
}

export interface LeadGateInput {
  /** The newest customer message */
  latestText: string;
  /** All recent customer messages in this chat (newest last). Agent messages must NOT be included. */
  chatText?: string;
  /** WhatsApp marked the latest message as forwarded */
  isForwarded?: boolean;
  /** Structured fields an AI/heuristic extracted from the chat (used as extra signals) */
  extracted?: {
    quantity?: string | number;
    budget?: string | number;
    eventName?: string;
    eventDate?: string;
    location?: string;
    trophyType?: string;
  };
}

// ---------------------------------------------------------------------------
// Signal patterns
// ---------------------------------------------------------------------------

const PRODUCT_RE =
  /\b(troph(?:y|ies)|awards?|medals?|mementos?|momentos?|momentoes|shields?|plaques?|crests?|souvenirs?|corporate\s*gifts?|return\s*gifts?|citations?|ecotrophy)\b/i;

/** Event words specific enough to count on their own */
const SPECIFIC_EVENT_RE =
  /\b(annual\s*day|sports\s*(?:day|meet)|convocation|graduation\s*(?:day|ceremony)|prize\s*distribution|felicitation|award(?:s)?\s*(?:function|ceremony|night|show|event)|tournament|championship|marathon|culturals?|symposium|school\s*day|college\s*day|founders?\s*day|teachers?\s*day|alumni\s*meet|farewell|retirement\s*(?:function|ceremony|party)|inter[\s-]*(?:school|college)|district\s*level|state\s*level|zonal\s*level)\b/i;

/** Generic event words — count only together with a date reference */
const GENERIC_EVENT_RE = /\b(event|function|ceremony|programme|program|fest)\b/i;

const DATE_REFERENCE_RE =
  /\b(\d{1,2}(?:st|nd|rd|th)?\s*(?:of\s*)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{1,2}|\d{1,2}[/\-.]\d{1,2}(?:[/\-.]\d{2,4})?|on\s*\d{1,2}(?:st|nd|rd|th)?|next\s*(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this\s*(?:week|month|saturday|sunday)|tomorrow|day\s*after\s*tomorrow|date)\b/i;

/** Personal events — a friend's invitation is not a trophy enquiry */
const PERSONAL_EVENT_RE =
  /\b(wedding|marriage|kalyanam|reception|engagement|nichayathartham|birthday|bday|house\s*warming|griha\s*pravesam|baby\s*shower|seemantham|valaikappu|funeral|death|condolence|puberty|ear\s*piercing)\b/i;

const PRICING_RE =
  /\b(price|prices|pricing|rate|rates|cost|costs|costing|quot(?:e|es|ation|ations)|estimate|estimation|budget|how\s*much|evlo|evvalavu|evalavu|yevlo|ethana\s*rupa|vilai|price\s*list|catalog(?:ue)?s?|brochure|moq|minimum\s*order|discount)\b/i;

const LOCATION_PHRASE_RE =
  /\b(deliver(?:y|ed)?\s*(?:to|at|in|for)|ship(?:ping)?\s*to|courier\s*to|send\s*(?:it\s*)?to\s*[A-Z]|delivery\s*address|our\s*address|address\s*(?:is|:)|pin\s*code|pincode)\b/i;

const CITY_RE =
  /\b(chennai|madras|coimbatore|kovai|madurai|trichy|tiruchi(?:rappalli)?|salem|tirunelveli|nellai|erode|tiruppur|tirupur|vellore|thanjavur|tanjore|thoothukudi|tuticorin|dindigul|karur|namakkal|nagercoil|kanyakumari|kanchipuram|kanchi|chengalpattu|tambaram|hosur|krishnagiri|dharmapuri|pollachi|kumbakonam|cuddalore|villupuram|pondicherry|puducherry|ooty|udhagamandalam|karaikudi|sivakasi|virudhunagar|theni|ramanathapuram|pudukkottai|tiruvannamalai|nagapattinam|mayiladuthurai|ariyalur|perambalur|tenkasi|bangalore|bengaluru|mysore|mysuru|hyderabad|kochi|cochin|trivandrum|thiruvananthapuram|palakkad|mumbai|delhi|pune|kerala|karnataka|tamil\s*nadu|andhra|telangana)\b/i;

// ---------------------------------------------------------------------------
// Block patterns (promotions)
// ---------------------------------------------------------------------------

/** One of these alone marks a message as a promotion */
const STRONG_PROMO_RE =
  /(\d{1,2}\s*%\s*(?:off|discount)|flat\s*(?:rs\.?|₹)?\s*\d+\s*(?:off|discount)|use\s*(?:the\s*)?code|coupon\s*code|promo\s*code|t\s*&\s*c\s*apply|terms\s*(?:and|&)\s*conditions\s*apply|reply\s*stop|send\s*stop|to\s*unsubscribe|opt[\s-]*out|cashback\s*(?:of|up\s*to)|mega\s*sale|sale\s*(?:is\s*)?(?:live|ends)|offer\s*(?:valid|ends|expires)|limited\s*(?:time|period|stock)\s*offer|wa\.me\/c\/|whatsapp\.com\/channel)/i;

/** Other trophy shops / resellers advertising */
const COMPETITOR_PROMO_RE =
  /\b(we\s*(?:are|r)\s*(?:the\s*)?(?:leading|best|top|no\.?\s*1|number\s*one)|our\s*(?:new\s*|latest\s*)?(?:products?|collections?|range|catalogue|catalog)|new\s*arrivals?|dealers?\s*(?:welcome|wanted|enquir(?:y|ies)\s*welcome)|resellers?\s*welcome|wholesale\s*(?:price|rate)s?|bulk\s*orders?\s*(?:are\s*)?(?:accepted|undertaken|welcome)|orders?\s*(?:are\s*)?(?:accepted|undertaken)|contact\s*us\s*(?:for|now|today)|call\s*us\s*(?:for|now|today)|available\s*at\s*(?:best|lowest|affordable|reasonable)\s*prices?)\b/i;

/** Weak markers — need two or more together */
const WEAK_PROMO_RE_LIST: RegExp[] = [
  /https?:\/\/\S+|www\.\S+|bit\.ly\/\S+/i,
  /\b(shop|buy|order|book)\s*now\b/i,
  /\bhurry\b/i,
  /\bgrab\s*(?:the|this|your)\b/i,
  /\bvisit\s*(?:our|us)\b/i,
  /\bclick\s*(?:the\s*)?(?:link|here|below)\b/i,
  /\bdownload\s*(?:the\s*|our\s*)?app\b/i,
  /\bfree\s*(?:delivery|shipping|gift)\b/i,
  /\b(?:special|exclusive|festive|diwali|pongal|new\s*year)\s*offers?\b/i,
  /\bnow\s*available\b/i,
  /\bfollow\s*us\b/i,
  /\bstarting\s*(?:from|at)\s*(?:rs\.?|₹)/i
];

const FORWARDED_TEXT_RE = /^\s*(?:forwarded(?:\s*many\s*times)?|fwd:|fw:)/i;

const SYSTEM_NOISE_RE =
  /^(this message was deleted|you deleted this message|waiting for this message\.?|missed\s*(?:voice|video)\s*call|null|undefined)$/i;

// ---------------------------------------------------------------------------

function firstMatch(re: RegExp, text: string): string | null {
  const m = text.match(re);
  return m ? m[0].trim().slice(0, 40) : null;
}

function promoMarkers(text: string): string[] {
  const markers: string[] = [];
  const strong = firstMatch(STRONG_PROMO_RE, text);
  if (strong) markers.push(strong);
  const competitor = firstMatch(COMPETITOR_PROMO_RE, text);
  if (competitor) markers.push(competitor);
  const vendor = firstMatch(WHATSAPP_VENDOR_OR_INDIAMART_RE, text);
  if (vendor) markers.push(vendor);
  const spam = firstMatch(WHATSAPP_SPAM_OR_ALERT_RE, text);
  if (spam) markers.push(spam);
  return markers;
}

/** Returns a short reason when the text reads as a promotion, otherwise null. */
export function detectPromotion(text: string): string | null {
  const t = String(text || '');
  if (!t.trim()) return null;
  if (STRONG_PROMO_RE.test(t)) return `Promotion ("${firstMatch(STRONG_PROMO_RE, t)}")`;
  if (COMPETITOR_PROMO_RE.test(t)) return `Shop / reseller advert ("${firstMatch(COMPETITOR_PROMO_RE, t)}")`;
  if (WHATSAPP_VENDOR_OR_INDIAMART_RE.test(t)) return `Vendor pitch ("${firstMatch(WHATSAPP_VENDOR_OR_INDIAMART_RE, t)}")`;
  if (WHATSAPP_SPAM_OR_ALERT_RE.test(t)) return `Spam / alert ("${firstMatch(WHATSAPP_SPAM_OR_ALERT_RE, t)}")`;
  const weakHits = WEAK_PROMO_RE_LIST.filter((re) => re.test(t)).length;
  if (weakHits >= 2) return 'Broadcast-style promotion';
  return null;
}

function hasValue(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  const s = String(v).trim();
  return s.length > 0 && s !== '0' && !/^(n\/a|na|none|unknown|-)$/i.test(s);
}

/** Detects the four sales signals in a block of customer text. */
export function detectLeadSignals(
  text: string,
  extracted?: LeadGateInput['extracted']
): { signals: Record<LeadSignalKey, boolean>; matched: string[] } {
  const t = String(text || '');
  const matched: string[] = [];
  const signals: Record<LeadSignalKey, boolean> = {
    event: false,
    product: false,
    pricing: false,
    location: false
  };

  // Trophy / award need
  const product = firstMatch(PRODUCT_RE, t) || firstMatch(WHATSAPP_NUMBERED_QTY_RE, t);
  if (product) {
    signals.product = true;
    matched.push(`need: ${product}`);
  } else if (hasValue(extracted?.trophyType) && PRODUCT_RE.test(String(extracted?.trophyType))) {
    signals.product = true;
    matched.push(`need: ${String(extracted?.trophyType).slice(0, 30)}`);
  } else if (hasValue(extracted?.quantity) && /\d/.test(String(extracted?.quantity)) && PRODUCT_RE.test(t + ' ' + String(extracted?.trophyType || ''))) {
    signals.product = true;
    matched.push(`qty: ${extracted?.quantity}`);
  }

  // Event details (personal events like weddings/birthdays don't count)
  const isPersonal = PERSONAL_EVENT_RE.test(t);
  const specificEvent = firstMatch(SPECIFIC_EVENT_RE, t);
  if (specificEvent) {
    signals.event = true;
    matched.push(`event: ${specificEvent}`);
  } else if (!isPersonal && GENERIC_EVENT_RE.test(t) && DATE_REFERENCE_RE.test(t)) {
    signals.event = true;
    matched.push(`event: ${firstMatch(GENERIC_EVENT_RE, t)} + date`);
  } else if (hasValue(extracted?.eventName) && !PERSONAL_EVENT_RE.test(String(extracted?.eventName))) {
    signals.event = true;
    matched.push(`event: ${String(extracted?.eventName).slice(0, 30)}`);
  }

  // Pricing details
  const pricing = firstMatch(PRICING_RE, t);
  if (pricing) {
    signals.pricing = true;
    matched.push(`pricing: ${pricing}`);
  } else if (hasValue(extracted?.budget) && /\d/.test(String(extracted?.budget))) {
    signals.pricing = true;
    matched.push(`budget: ${String(extracted?.budget).slice(0, 20)}`);
  }

  // Location
  const location = firstMatch(LOCATION_PHRASE_RE, t) || firstMatch(CITY_RE, t);
  if (location) {
    signals.location = true;
    matched.push(`location: ${location}`);
  } else if (hasValue(extracted?.location) && CITY_RE.test(String(extracted?.location))) {
    signals.location = true;
    matched.push(`location: ${String(extracted?.location).slice(0, 30)}`);
  }

  return { signals, matched };
}

/**
 * Decide what to do with a chat from a contact that is not yet a lead.
 *  - 'lead'   → create the CRM lead
 *  - 'review' → put the chat in the "Maybe a lead?" tray (category 'promo' or 'maybe')
 *  - 'ignore' → system noise only (deleted message, missed call); nothing to review
 */
export function evaluateLeadGate(input: LeadGateInput): LeadGateResult {
  const latest = String(input.latestText || '').trim();
  const chat = String(input.chatText || '').trim() || latest;
  const emptySignals: Record<LeadSignalKey, boolean> = {
    event: false,
    product: false,
    pricing: false,
    location: false
  };

  if (!chat || SYSTEM_NOISE_RE.test(chat)) {
    return { verdict: 'ignore', signals: emptySignals, matched: [], reason: 'No customer text' };
  }

  // 1. Promotions are never leads, even if they mention trophies or prices
  const latestPromo = detectPromotion(latest);
  const isForwarded = Boolean(input.isForwarded) || FORWARDED_TEXT_RE.test(latest);
  if (latestPromo) {
    return {
      verdict: 'review',
      category: 'promo',
      signals: emptySignals,
      matched: promoMarkers(latest),
      reason: latestPromo
    };
  }

  // Extracted fields from AI are only trusted when the chat itself isn't a promotion
  const chatPromo = detectPromotion(chat);
  const { signals, matched } = detectLeadSignals(chatPromo ? latest : chat, chatPromo ? undefined : input.extracted);
  const hasAnySignal = signals.event || signals.product || signals.pricing || signals.location;

  if (isForwarded) {
    return {
      verdict: 'review',
      category: hasAnySignal ? 'maybe' : 'promo',
      signals,
      matched,
      reason: hasAnySignal
        ? 'Forwarded message with sales details — please check'
        : 'Forwarded message'
    };
  }

  if (chatPromo && !hasAnySignal) {
    return { verdict: 'review', category: 'promo', signals, matched, reason: chatPromo };
  }

  if (hasAnySignal) {
    return {
      verdict: 'lead',
      signals,
      matched,
      reason: `Sales signal found (${matched.join(', ')})`
    };
  }

  return {
    verdict: 'review',
    category: 'maybe',
    signals,
    matched,
    reason: 'No event, trophy need, pricing or location yet'
  };
}

/** Human-readable labels for the four signals (plain words for the team) */
export const LEAD_SIGNAL_LABELS: Record<LeadSignalKey, string> = {
  event: 'Event',
  product: 'Trophy need',
  pricing: 'Pricing',
  location: 'Location'
};
