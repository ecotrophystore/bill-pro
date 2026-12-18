/**
 * "Maybe a lead?" review tray.
 *
 * Chats that don't pass the lead signal gate (greetings, friends, promotions, forwards) are kept here
 * instead of entering the pipeline. A team member taps "Lead" or "Not a lead".
 *
 * One document per contact (doc id `wa_<last 10 digits>`), so the whole chat is judged:
 * the customer's recent messages accumulate here, and the moment a later message adds
 * event / trophy / pricing / location details the contact becomes a lead automatically.
 */
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { Lead } from '../types';
import { evaluateLeadGate, type LeadGateResult, type LeadReviewCategory } from '../utils/leadSignalGate';
import type { AiLeadInsight } from './whatsappMultiSessionService';

export const LEAD_REVIEW_COLLECTION = 'lead_review_queue';
const MAX_STORED_MESSAGES = 12;

export type LeadReviewStatus = 'pending' | 'dismissed' | 'converted';
export type LeadReviewOrigin = 'whatsapp' | 'recheck';

export interface LeadReviewMessage {
  text: string;
  at: number;
}

export interface LeadReviewEntry {
  id: string;
  phone: string;
  name: string;
  pushname?: string;
  remoteJid?: string;
  sessionId?: string;
  sessionLabel?: string;
  sourceWhatsappNumber?: string;
  recent_messages: LeadReviewMessage[];
  last_message: string;
  last_message_at: number;
  category: LeadReviewCategory;
  reason: string;
  matched: string[];
  status: LeadReviewStatus;
  origin: LeadReviewOrigin;
  /** For 'recheck' entries: the existing lead that is hidden from the pipeline until decided */
  lead_id?: string;
  lead_stage?: string;
  insight?: Partial<AiLeadInsight>;
  decided_by?: string;
  decided_at?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
}

export function getLeadReviewKey(phone?: string, remoteJid?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 7) return `wa_${digits.slice(-10)}`;
  const jid = String(remoteJid || '')
    .replace(/@.*$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return jid ? `wa_${jid}` : '';
}

function stripUndefinedShallow<T extends Record<string, any>>(obj: T): T {
  const out: Record<string, any> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out as T;
}

function compactInsight(insight?: Partial<AiLeadInsight>): Partial<AiLeadInsight> | undefined {
  if (!insight) return undefined;
  const keep: (keyof AiLeadInsight)[] = [
    'leadName',
    'company',
    'phone',
    'email',
    'location',
    'requirement',
    'quantity',
    'budget',
    'trophyType',
    'eventName',
    'eventDate',
    'deliveryDate',
    'urgency',
    'stage',
    'pipelineStage',
    'isBusinessLead',
    'suggestedAction',
    'suggestedReply',
    'analyzedAt'
  ];
  const out: Record<string, any> = {};
  keep.forEach((k) => {
    const v = insight[k];
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  });
  return out as Partial<AiLeadInsight>;
}

/** Previously stored customer messages for this contact (newest last), joined as one block. */
export async function getReviewChatHistory(
  key: string
): Promise<{ text: string; status?: LeadReviewStatus }> {
  if (!db || !key) return { text: '' };
  try {
    const snap = await getDoc(doc(db, LEAD_REVIEW_COLLECTION, key));
    if (!snap.exists()) return { text: '' };
    const data = snap.data() as LeadReviewEntry;
    const text = (data.recent_messages || []).map((m) => m.text).join('\n');
    return { text, status: data.status };
  } catch {
    return { text: '' };
  }
}

/**
 * Store (or update) a chat in the review tray.
 * A contact someone already marked "Not a lead" stays dismissed — we only record the new message.
 */
export async function recordChatForReview(params: {
  key: string;
  gate: LeadGateResult;
  phone: string;
  name: string;
  pushname?: string;
  remoteJid?: string;
  sessionId?: string;
  sessionLabel?: string;
  sourceWhatsappNumber?: string;
  messageText: string;
  messageTimestamp?: number;
  insight?: Partial<AiLeadInsight>;
}): Promise<void> {
  if (!db || !params.key) return;
  const ref = doc(db, LEAD_REVIEW_COLLECTION, params.key);
  const at =
    params.messageTimestamp && params.messageTimestamp > 0 && params.messageTimestamp <= Date.now() + 60_000
      ? params.messageTimestamp
      : Date.now();
  const text = String(params.messageText || '').trim().slice(0, 1000);

  try {
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as LeadReviewEntry) : null;
    const messages = [...(existing?.recent_messages || [])];
    if (text && !messages.some((m) => m.text === text && Math.abs(m.at - at) < 5 * 60_000)) {
      messages.push({ text, at });
    }
    messages.sort((a, b) => a.at - b.at);
    const trimmed = messages.slice(-MAX_STORED_MESSAGES);

    const keepStatus: LeadReviewStatus =
      existing?.status === 'dismissed' ? 'dismissed' : 'pending';

    // A promo label never overrides an earlier "maybe" for the same chat (and vice versa only if worse)
    const category: LeadReviewCategory =
      existing?.category === 'maybe' && params.gate.category === 'promo' && existing.status === 'pending'
        ? 'maybe'
        : params.gate.category || 'maybe';

    const payload = stripUndefinedShallow({
      phone: params.phone || existing?.phone || '',
      name: params.name || existing?.name || params.phone || 'WhatsApp contact',
      pushname: params.pushname || existing?.pushname,
      remoteJid: params.remoteJid || existing?.remoteJid,
      sessionId: params.sessionId || existing?.sessionId,
      sessionLabel: params.sessionLabel || existing?.sessionLabel,
      sourceWhatsappNumber: params.sourceWhatsappNumber || existing?.sourceWhatsappNumber,
      recent_messages: trimmed,
      last_message: text || existing?.last_message || '',
      last_message_at: Math.max(at, existing?.last_message_at || 0),
      category,
      reason: params.gate.reason,
      matched: params.gate.matched || [],
      status: keepStatus,
      origin: existing?.origin || 'whatsapp',
      lead_id: existing?.lead_id,
      lead_stage: existing?.lead_stage,
      insight: compactInsight(params.insight) || existing?.insight,
      updated_at: serverTimestamp(),
      created_at: existing?.created_at || serverTimestamp()
    });
    await setDoc(ref, payload);
  } catch (err) {
    console.warn('[LeadReview] Could not record chat for review:', err);
  }
}

/** Called after a lead is created for this contact, so the tray entry disappears. */
export async function markReviewConverted(key: string, leadId?: string): Promise<void> {
  if (!db || !key) return;
  try {
    const ref = doc(db, LEAD_REVIEW_COLLECTION, key);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status === 'converted') return;
    await updateDoc(ref, {
      status: 'converted',
      lead_id: leadId || snap.data().lead_id || null,
      decided_at: serverTimestamp(),
      decided_by: auth?.currentUser?.uid || 'system',
      updated_at: serverTimestamp()
    });
  } catch {
    /* tray cleanup is best-effort */
  }
}

/** Live list of chats waiting for a decision, newest first. */
export function subscribeLeadReviewQueue(
  onUpdate: (entries: LeadReviewEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db) {
    onUpdate([]);
    return () => {};
  }
  const q = query(collection(db, LEAD_REVIEW_COLLECTION), where('status', '==', 'pending'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LeadReviewEntry, 'id'>) }))
        .sort((a, b) => (b.last_message_at || 0) - (a.last_message_at || 0));
      onUpdate(entries);
    },
    (err) => {
      console.warn('[LeadReview] subscription error:', err);
      onError?.(err);
    }
  );
}

/**
 * "Not a lead".
 * For an existing lead found by the re-check, the lead record is deleted (the person tapping is the confirmation).
 */
export async function dismissReviewEntry(entry: LeadReviewEntry): Promise<void> {
  if (!db) return;
  if (entry.origin === 'recheck' && entry.lead_id) {
    await deleteDoc(doc(db, 'leads', entry.lead_id));
  }
  await updateDoc(doc(db, LEAD_REVIEW_COLLECTION, entry.id), {
    status: 'dismissed',
    decided_at: serverTimestamp(),
    decided_by: auth?.currentUser?.uid || 'unknown',
    updated_at: serverTimestamp()
  });
}

/** "Keep as lead" for an existing lead found by the re-check: un-hide it in the pipeline. */
export async function restoreRecheckedLead(entry: LeadReviewEntry): Promise<void> {
  if (!db || !entry.lead_id) return;
  await updateDoc(doc(db, 'leads', entry.lead_id), {
    review_status: deleteField(),
    review_reason: deleteField(),
    updated_at: serverTimestamp()
  });
  await markReviewConverted(entry.id, entry.lead_id);
}

/** Bring a dismissed contact back (undo). */
export async function reopenReviewEntry(id: string): Promise<void> {
  if (!db) return;
  await updateDoc(doc(db, LEAD_REVIEW_COLLECTION, id), {
    status: 'pending',
    updated_at: serverTimestamp()
  });
}

/** Leads hidden from pipeline / lead lists while they wait in the review tray. */
export function isLeadPendingReview(lead: Partial<Lead> & { review_status?: string }): boolean {
  return lead?.review_status === 'pending';
}

// ---------------------------------------------------------------------------
// Re-check existing leads with the new rules
// ---------------------------------------------------------------------------

/** Only untouched, early-stage leads are re-checked; anything a rep has worked on is left alone. */
const RECHECK_STAGES = new Set(['new_enquiry', 'requirement_collection', 'fits_qualification', '']);

function isWhatsAppLead(lead: any, id: string): boolean {
  return (
    id.startsWith('lead_wa_') ||
    /whatsapp/i.test(String(lead.source || '')) ||
    lead.last_message_channel === 'whatsapp' ||
    Boolean(lead.source_whatsapp_number || lead.source_session_id)
  );
}

function hasBeenWorkedOn(lead: any): boolean {
  return Boolean(
    Number(lead.value) > 0 ||
      (Array.isArray(lead.stage_history) && lead.stage_history.some((h: any) => h?.changed_by && !/whatsapp|system|auto/i.test(String(h.changed_by_name || h.changed_by)))) ||
      Number(lead.notes_count) > 0 ||
      lead.quotation_id ||
      lead.leadStatus === 'won' ||
      lead.leadStatus === 'lost'
  );
}

export interface RecheckSummary {
  scanned: number;
  eligible: number;
  movedToTray: number;
  kept: number;
}

export async function recheckExistingLeads(): Promise<RecheckSummary> {
  if (!db) throw new Error('Firestore is not initialized');
  const snap = await getDocs(collection(db, 'leads'));
  const summary: RecheckSummary = { scanned: snap.size, eligible: 0, movedToTray: 0, kept: 0 };

  for (const d of snap.docs) {
    const lead = d.data() as any;
    if (lead.review_status === 'pending') continue;
    if (!isWhatsAppLead(lead, d.id)) continue;
    if (!RECHECK_STAGES.has(String(lead.status || ''))) continue;
    if (hasBeenWorkedOn(lead)) continue;
    summary.eligible += 1;

    const chatText = [lead.requirement, lead.last_message, lead.event_name, lead.trophy_type, lead.location]
      .filter((v) => typeof v === 'string' && v.trim())
      .join('\n');

    const gate = evaluateLeadGate({
      latestText: String(lead.last_message || lead.requirement || ''),
      chatText,
      extracted: {
        quantity: lead.required_quantity,
        budget: lead.budget,
        eventName: lead.event_name,
        eventDate: lead.event_date,
        location: lead.location,
        trophyType: lead.trophy_type
      }
    });

    if (gate.verdict === 'lead') {
      summary.kept += 1;
      continue;
    }

    const key = getLeadReviewKey(lead.phone || lead.whatsapp_number, lead.remoteJid) || `lead_${d.id}`;
    const createdMs =
      typeof lead.created_at?.toMillis === 'function' ? lead.created_at.toMillis() : Date.now();

    await setDoc(
      doc(db, LEAD_REVIEW_COLLECTION, key),
      stripUndefinedShallow({
        phone: lead.phone || lead.whatsapp_number || '',
        name: lead.name || lead.phone || 'WhatsApp contact',
        recent_messages: lead.last_message ? [{ text: String(lead.last_message).slice(0, 1000), at: createdMs }] : [],
        last_message: String(lead.last_message || lead.requirement || ''),
        last_message_at: createdMs,
        category: gate.category || 'maybe',
        reason: `Existing lead re-checked: ${gate.reason}`,
        matched: gate.matched,
        status: 'pending' as LeadReviewStatus,
        origin: 'recheck' as LeadReviewOrigin,
        lead_id: d.id,
        lead_stage: lead.status || '',
        sessionLabel: lead.whatsapp_session_label || lead.source_whatsapp_label,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      })
    );
    await updateDoc(doc(db, 'leads', d.id), {
      review_status: 'pending',
      review_reason: gate.reason,
      updated_at: serverTimestamp()
    });
    summary.movedToTray += 1;
  }

  return summary;
}
