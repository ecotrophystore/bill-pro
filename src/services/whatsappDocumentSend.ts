import { addDoc, arrayUnion, collection, doc, updateDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { resolveApiUrl } from '../lib/apiBase';
import { fetchAllSessions } from './whatsappMultiSessionService';
import { formatIndianPhoneNumber } from './inbuiltWhatsAppShareService';
import { askConfirm } from '../lib/askConfirm';

/**
 * Sends a bill PDF (quotation, invoice, proforma, cash memo) to a customer through the
 * WhatsApp that staff are logged in to inside Bill Pro. Nothing is uploaded anywhere:
 * the PDF goes straight from memory into the WhatsApp chat.
 */

export type BillDocType = 'Invoice' | 'Quotation' | 'Cash Memo' | 'Proforma Invoice';

export interface WhatsAppConnection {
  /** 'webTab' = WhatsApp Web tab in the desktop app; 'baileys' = Multi-Account linked phone. */
  via: 'webTab' | 'baileys';
  fromNumber: string;
  label: string;
}

export interface SendDocumentResult {
  ok: boolean;
  via: 'webTab' | 'baileys' | 'none';
  fromNumber?: string;
  error?: string;
  /** True when we can't tell whether WhatsApp sent it (e.g. a timeout). Check the chat before retrying. */
  uncertain?: boolean;
}

type TabStatus = { id: string; label: string; ownPhone: string; active: boolean };
type RemoteSend = (payload: {
  targetPhone: string;
  contactName?: string;
  message: string;
  media?: { bytes: Uint8Array; fileName: string; mimeType: string };
  timeoutMs?: number;
}) => Promise<{ ok: boolean; error?: string; fromNumber?: string }>;

const win = () => window as unknown as { __ecobillWhatsAppStatus?: () => TabStatus[]; __ecobillRemoteSendWhatsapp?: RemoteSend };

/** Which logged-in WhatsApp will send, or null when none is connected on this device. */
export async function getWhatsAppConnection(): Promise<WhatsAppConnection | null> {
  const tabs = win().__ecobillWhatsAppStatus?.() || [];
  const tab = tabs.find(t => t.active) || tabs[0];
  if (tab && win().__ecobillRemoteSendWhatsapp) {
    return { via: 'webTab', fromNumber: tab.ownPhone, label: tab.ownPhone ? `+${tab.ownPhone}` : tab.label };
  }
  try {
    const sessions = await fetchAllSessions();
    const s = sessions.find(x => x.status === 'connected');
    if (s) return { via: 'baileys', fromNumber: s.phoneNumber || '', label: s.phoneNumber ? `+${s.phoneNumber}` : s.id };
  } catch {
    // Multi-Account service not running on this device.
  }
  return null;
}

export function billFileName(docType: BillDocType, docNumber: string, customerName: string): string {
  const clean = (v: string) => (v || '').replace(/[^a-zA-Z0-9.-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${docType.replace(/\s+/g, '_')}_${clean(docNumber) || 'DOC'}${customerName ? `_${clean(customerName)}` : ''}.pdf`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Sends the PDF with the caption. Only call this after the user pressed Send. */
export async function sendDocumentOnWhatsApp(params: {
  phone: string;
  contactName: string;
  caption: string;
  blob: Blob;
  fileName: string;
}): Promise<SendDocumentResult> {
  const target = formatIndianPhoneNumber(params.phone);
  if (target.length < 12) return { ok: false, via: 'none', error: 'Enter a valid 10-digit WhatsApp number.' };
  const conn = await getWhatsAppConnection();
  if (!conn) {
    return { ok: false, via: 'none', error: 'WhatsApp is not connected on this device. Open the WhatsApp tab in Bill Pro and log in, then try again.' };
  }

  if (conn.via === 'webTab') {
    const bytes = new Uint8Array(await params.blob.arrayBuffer());
    const res = await win().__ecobillRemoteSendWhatsapp!({
      targetPhone: target,
      contactName: params.contactName,
      message: params.caption,
      media: { bytes, fileName: params.fileName, mimeType: 'application/pdf' },
      timeoutMs: 55000,
    });
    if (res.ok) return { ok: true, via: 'webTab', fromNumber: res.fromNumber || conn.fromNumber };
    const uncertain = /time ?out|timed out/i.test(res.error || '');
    return { ok: false, via: 'webTab', fromNumber: conn.fromNumber, error: res.error || 'WhatsApp could not send the file.', uncertain };
  }

  try {
    const sessions = await fetchAllSessions();
    const s = sessions.find(x => x.status === 'connected');
    const res = await fetch(resolveApiUrl('/api/whatsapp/send'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: s?.id,
        phone: target,
        message: params.caption,
        fileDataUrl: await blobToDataUrl(params.blob),
        mimeType: 'application/pdf',
        fileName: params.fileName,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) return { ok: true, via: 'baileys', fromNumber: conn.fromNumber };
    return { ok: false, via: 'baileys', fromNumber: conn.fromNumber, error: data?.error || 'WhatsApp could not send the file.' };
  } catch (err) {
    return { ok: false, via: 'baileys', error: (err as Error)?.message || 'WhatsApp service is not reachable.', uncertain: true };
  }
}

const COLLECTION: Record<BillDocType, string> = {
  Quotation: 'quotations',
  Invoice: 'invoices',
  'Proforma Invoice': 'proforma_invoices',
  'Cash Memo': 'cash_memos',
};

/**
 * Records a send on the bill (send log, "Sent" status for draft quotations) and on the lead's
 * timeline. Failures here never undo the send; they're logged only.
 */
export async function recordDocumentSent(params: {
  docType: BillDocType;
  docId: string;
  docNumber: string;
  currentStatus?: string;
  leadId?: string;
  to: string;
  result: SendDocumentResult;
}): Promise<void> {
  if (!db || !params.docId) return;
  const user = auth?.currentUser;
  const entry = {
    at: Timestamp.now(),
    to: formatIndianPhoneNumber(params.to),
    from: params.result.fromNumber || '',
    via: params.result.via,
    ok: params.result.ok,
    by: user?.uid || '',
    by_name: user?.displayName || user?.email || '',
    ...(params.result.error ? { error: params.result.error } : {}),
  };
  try {
    const update: Record<string, unknown> = { send_log: arrayUnion(entry) };
    if (params.result.ok) {
      update.last_sent_at = serverTimestamp();
      update.last_sent_to = entry.to;
      update.last_sent_via = 'whatsapp';
      if (params.docType === 'Quotation' && (!params.currentStatus || params.currentStatus === 'draft')) update.status = 'sent';
    }
    await updateDoc(doc(db, COLLECTION[params.docType], params.docId), update);
  } catch (err) {
    console.warn('Could not save the send log on the bill', err);
  }
  if (!params.result.ok || !params.leadId) return;
  try {
    const from = params.result.fromNumber ? ` from +${params.result.fromNumber}` : '';
    await addDoc(collection(db, 'activities'), {
      lead_id: params.leadId,
      leadId: params.leadId,
      type: 'whatsapp_document_sent',
      content: `📄 ${params.docType} ${params.docNumber} sent on WhatsApp to +${entry.to}${from}`,
      message: `${params.docType} ${params.docNumber} sent on WhatsApp to +${entry.to}${from}`,
      user_id: user?.uid || '',
      user_name: entry.by_name,
      created_at: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not add the send to the lead timeline', err);
  }
}

/** Phone / no-WhatsApp fallback: the system share sheet with the PDF, when the device supports it. */
export async function sharePdfWithSystem(blob: Blob, fileName: string, caption: string): Promise<boolean> {
  const file = new File([blob], fileName, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: caption });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * After a quotation goes out, asks whether to move the lead to "Quotation Sent"
 * (only when the lead is in an earlier stage). Returns a short result line, or ''.
 */
export async function offerQuotationSentStage(leadId: string): Promise<string> {
  if (!db || !leadId) return '';
  const { getDoc } = await import('firebase/firestore');
  const { STANDARD_CRM_STAGES, DEFAULT_QUANTITY_PIPELINES } = await import('../types');
  const { executeManualStageMove } = await import('./stageNotificationService');
  const leadSnap = await getDoc(doc(db, 'leads', leadId));
  if (!leadSnap.exists()) return '';
  const lead = { id: leadSnap.id, ...leadSnap.data() } as import('../types').Lead;
  const pipelineId = String((lead as { pipeline_id?: string }).pipeline_id || '');
  let pipeline = DEFAULT_QUANTITY_PIPELINES.find(p => p.id === pipelineId);
  if (pipelineId) {
    const pSnap = await getDoc(doc(db, 'pipelines', pipelineId)).catch(() => null);
    if (pSnap?.exists()) pipeline = { id: pSnap.id, ...pSnap.data() } as import('../types').Pipeline;
  }
  const stages = pipeline?.stages?.length ? pipeline.stages : STANDARD_CRM_STAGES;
  const toIndex = stages.findIndex(s => s.id === 'quotation_sent' || /quotation\s*sent/i.test(s.label));
  const fromIndex = stages.findIndex(s => s.id === lead.status);
  if (toIndex < 0 || (fromIndex >= 0 && fromIndex >= toIndex)) return '';
  const toStage = stages[toIndex]!;
  if (!await askConfirm(`Quotation sent. Move ${lead.name || 'this lead'} to "${toStage.label}"?`)) return '';
  const user = auth?.currentUser;
  const res = await executeManualStageMove({
    lead,
    fromStage: stages[fromIndex] || { ...toStage, id: lead.status || 'unknown', label: lead.status || 'Previous stage' },
    toStage,
    pipelineId: pipeline?.id || pipelineId || 'default',
    pipelineName: pipeline?.name || 'Pipeline',
    sendMessage: false,
    customReason: 'Quotation sent on WhatsApp',
    currentUserId: user?.uid,
    currentUserName: user?.displayName || user?.email || undefined,
  });
  return res.message || `Moved to ${toStage.label}`;
}
