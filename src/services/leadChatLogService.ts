// Saves every live WhatsApp Web message (customer's and ours) to Firestore
// `messages` against the lead it belongs to, so the lead page shows the whole
// conversation on any computer, not only the first enquiry.
import { collection, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { findLeadForWhatsAppContact } from './whatsappCrmSyncService';
import type { ChatMessage, ConversationSummary } from './whatsappMultiSessionService';
import type { Lead } from '../types';
import { isOpenLead } from '../utils/dashboardMetrics';
import { phoneVariants } from '../utils/leadConversation';

// Stage id -> label, so custom "Not Now" / "Lost" stages count as closed.
let stageLabelCache: { map: Record<string, string>; at: number } | null = null;
async function stageLabels(): Promise<Record<string, string>> {
  if (stageLabelCache && Date.now() - stageLabelCache.at < 10 * 60 * 1000) return stageLabelCache.map;
  const map: Record<string, string> = {};
  const snap = await getDocs(collection(db, 'pipelines')).catch(() => null);
  snap?.docs.forEach((d) => {
    ((d.data().stages || []) as { id?: string; label?: string }[]).forEach((st) => {
      if (st?.id) map[st.id] = st.label || '';
    });
  });
  stageLabelCache = { map, at: Date.now() };
  return map;
}

function createdMs(lead: Lead): number {
  const c: any = (lead as any).created_at;
  if (!c) return 0;
  if (typeof c.toMillis === 'function') return c.toMillis();
  if (typeof c.seconds === 'number') return c.seconds * 1000;
  return new Date(c).getTime() || 0;
}

const LEAD_CACHE_MS = 5 * 60 * 1000;
// A "no lead yet" answer is kept briefly: the lead may be created a moment later.
const NO_LEAD_CACHE_MS = 20 * 1000;
const leadByPhone = new Map<string, { leadId: string | null; at: number }>();

function contactPhone(remoteJid: string, message: ChatMessage, conversation?: ConversationSummary): string {
  if (conversation?.phone) return conversation.phone;
  if (!message.fromMe && message.senderPhone) return message.senderPhone;
  if (remoteJid.endsWith('@s.whatsapp.net')) return remoteJid.split('@')[0];
  return '';
}

/** Only one-to-one chats with real people are lead conversations. */
export function isLeadChat(remoteJid: string, conversation?: ConversationSummary): boolean {
  if (!remoteJid) return false;
  if (remoteJid.endsWith('@g.us') || remoteJid.includes('status') || remoteJid.includes('newsletter') || remoteJid.includes('broadcast')) return false;
  if (conversation?.isGroup || conversation?.isSelfChat) return false;
  return true;
}

/**
 * The OPEN lead for this contact. A repeat customer can have old leads that
 * are completed, lost or "not now"; new messages never go to those. With no
 * open lead we save nothing (the lead sync decides whether to open a new one).
 */
async function leadIdForPhone(phone: string, remoteJid: string, name?: string): Promise<string | null> {
  const key = phone.replace(/\D/g, '').slice(-10) || remoteJid;
  const cached = leadByPhone.get(key);
  if (cached && Date.now() - cached.at < (cached.leadId ? LEAD_CACHE_MS : NO_LEAD_CACHE_MS)) return cached.leadId;

  const labels = await stageLabels();
  const variants = phoneVariants(phone);
  const found = new Map<string, Lead>();
  if (variants.length > 0) {
    const snaps = await Promise.all(
      ['phone', 'normalized_phone', 'whatsapp_number'].map((field) =>
        getDocs(query(collection(db, 'leads'), where(field, 'in', variants), limit(25))).catch(() => null)
      )
    );
    snaps.forEach((snap) => snap?.docs.forEach((d) => found.set(d.id, { ...(d.data() as Lead), id: d.id })));
  }
  if (found.size === 0) {
    // Numbers saved in odd formats: fall back to the sync's own matcher.
    const match = await findLeadForWhatsAppContact({ phone, remoteJid, name }).catch(() => null);
    if (match) found.set(match.id, { ...match.data, id: match.id });
  }
  const open = [...found.values()]
    .filter((l) => isOpenLead(l, labels))
    .sort((a, b) => createdMs(b) - createdMs(a));
  const leadId = open[0]?.id || null;
  leadByPhone.set(key, { leadId, at: Date.now() });
  return leadId;
}

/** Forget a cached "no lead" answer, e.g. right after a lead was created. */
export function forgetLeadLookup(phone?: string) {
  const key = String(phone || '').replace(/\D/g, '').slice(-10);
  if (key) leadByPhone.delete(key);
}

export async function recordWhatsAppChatMessage(params: {
  sessionId: string;
  remoteJid: string;
  message: ChatMessage;
  conversation?: ConversationSummary;
}): Promise<'saved' | 'no_lead' | 'skipped'> {
  const { sessionId, remoteJid, message, conversation } = params;
  if (!db || !message?.id || !isLeadChat(remoteJid, conversation)) return 'skipped';
  const text = (message.text || '').trim();
  if (!text && !message.hasMedia) return 'skipped';

  const phone = contactPhone(remoteJid, message, conversation);
  const leadId = await leadIdForPhone(phone, remoteJid, conversation?.name);
  if (!leadId) return 'no_lead';

  // One id per WhatsApp message, so several open Bill Pro tabs write it once.
  const docId = `wa_${sessionId}_${message.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const sentAt = message.timestamp ? new Date(message.timestamp < 1e12 ? message.timestamp * 1000 : message.timestamp) : null;
  await setDoc(
    doc(db, 'messages', docId),
    {
      leadId,
      conversationId: `${sessionId}:${remoteJid}`,
      senderPhone: phone.replace(/\D/g, ''),
      senderName: message.fromMe ? 'EcoTrophy Team' : message.senderName || conversation?.name || '',
      direction: message.fromMe ? 'outbound' : 'inbound',
      type: message.hasMedia ? message.mediaType || 'media' : 'text',
      content: text,
      ...(message.hasMedia ? { mediaType: message.mediaType || 'media' } : {}),
      metaMessageId: message.id,
      platform: 'whatsapp',
      sourceAccount: conversation?.sessionLabel || 'WhatsApp Web',
      aiProcessed: true,
      created_at: sentAt || serverTimestamp()
    },
    { merge: true }
  );
  return 'saved';
}

/**
 * Mark a message we sent through WhatsApp Web as written by the AI (or an
 * automation), so the lead chat labels it. Same document id as the chat log,
 * so whichever write lands first, both fields end up on one record.
 */
export async function markWhatsAppMessageSender(sessionId: string, messageId: string | undefined, sentBy: 'ai' | 'automation' | 'team') {
  if (!db || !sessionId || !messageId) return;
  const docId = `wa_${sessionId}_${messageId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  await setDoc(doc(db, 'messages', docId), { sentBy, direction: 'outbound' }, { merge: true }).catch(() => {});
}
