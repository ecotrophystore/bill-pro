// Saves every live WhatsApp Web message (customer's and ours) to Firestore
// `messages` against the lead it belongs to, so the lead page shows the whole
// conversation on any computer, not only the first enquiry.
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { findLeadForWhatsAppContact } from './whatsappCrmSyncService';
import type { ChatMessage, ConversationSummary } from './whatsappMultiSessionService';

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

async function leadIdForPhone(phone: string, remoteJid: string, name?: string): Promise<string | null> {
  const key = phone.replace(/\D/g, '').slice(-10) || remoteJid;
  const cached = leadByPhone.get(key);
  if (cached && Date.now() - cached.at < (cached.leadId ? LEAD_CACHE_MS : NO_LEAD_CACHE_MS)) return cached.leadId;
  const found = await findLeadForWhatsAppContact({ phone, remoteJid, name }).catch(() => null);
  const leadId = found?.id || null;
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
