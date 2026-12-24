/**
 * Writes for money received (the `payments` collection). Every screen that records,
 * voids, applies or re-links a receipt goes through here, so the linked document's
 * balance (bills) or advance totals (quotations) always move with the receipt.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
  arrayUnion,
  Timestamp,
  type WriteBatch,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { getDocAmount } from '../utils/dashboardMetrics';
import {
  RECEIPT_COLLECTIONS,
  billBalance,
  normalizeReceipt,
  shouldAcceptOnAdvance,
  statusFromBalance,
  type Receipt,
  type ReceiptDocType,
} from '../utils/receipts';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface RecordReceiptInput {
  docType: ReceiptDocType;
  /** Empty for unallocated money. */
  docId?: string;
  amount: number;
  method: string;
  /** YYYY-MM-DD */
  date: string;
  reference?: string;
  note?: string;
  /** Optional for unallocated money (customer can be added later). */
  customerId?: string;
  customerName?: string;
  source?: 'manual' | 'ai_agent' | 'reconciliation';
}

async function loadLinkedDoc(docType: ReceiptDocType, docId?: string) {
  if (docType === 'none' || !docId) return null;
  const ref = doc(db!, RECEIPT_COLLECTIONS[docType], docId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error(`${docType.replace('_', ' ')} not found`);
  return { ref, data: { id: snap.id, ...snap.data() } as any };
}

/**
 * Money received means the customer said yes: a 'draft' or 'sent' quotation becomes
 * 'accepted' (never touches 'converted', 'rejected' etc.). Same status_note /
 * status_history shape the Quotations list writes when someone changes the status.
 */
export function acceptOnAdvanceUpdate(q: any, note: string) {
  if (!shouldAcceptOnAdvance(q)) return {};
  const trimmed = (note || '').trim();
  return {
    status: 'accepted',
    ...(trimmed ? { status_note: trimmed } : {}),
    status_history: arrayUnion({
      status: 'accepted',
      note: trimmed,
      at: Timestamp.now(),
      by: auth?.currentUser?.displayName || auth?.currentUser?.email || '',
    }),
  };
}

/** Quotation advance totals; `advance_amount` stays in step so PDFs and conversion keep working. */
function quotationAdvanceUpdate(q: any, delta: number, note = '') {
  const total = round2(Math.max(0, (Number(q.advance_received_total) || 0) + delta));
  const count = Math.max(0, (Number(q.advance_count) || 0) + (delta > 0 ? 1 : delta < 0 ? -1 : 0));
  return {
    advance_received_total: total,
    advance_count: count,
    advance_amount: total,
    // Voiding an advance does not move the status back.
    ...(delta > 0 ? acceptOnAdvanceUpdate(q, note) : {}),
    updated_at: serverTimestamp(),
  };
}

/** Bill balance after `amount` more is received (negative amount = reversed). */
function billPaymentUpdate(bill: any, amount: number) {
  const grand = getDocAmount(bill);
  const current = bill.payment_status === 'paid' && amount < 0 ? 0 : billBalance(bill);
  const balance = round2(Math.min(grand, Math.max(0, current - amount)));
  return { balance_amount: balance, payment_status: statusFromBalance(grand, balance) };
}

function applyEffect(batch: WriteBatch, docType: ReceiptDocType, linked: { ref: any; data: any } | null, amount: number, note = '') {
  if (!linked || docType === 'none') return;
  if (docType === 'quotation') batch.update(linked.ref, quotationAdvanceUpdate(linked.data, amount, note));
  else batch.update(linked.ref, billPaymentUpdate(linked.data, amount));
}

/** Largest amount that can still be received against a document (Infinity for unallocated). */
export function remainingFor(docType: ReceiptDocType, docData: any): number {
  if (docType === 'none' || !docData) return Infinity;
  if (docType === 'quotation') return round2(Math.max(0, getDocAmount(docData) - (Number(docData.advance_received_total) || 0)));
  return billBalance(docData);
}

/** Note kept on the quotation when no note was typed, e.g. "Advance ₹5,000 received by GPay on 2026-12-19". */
function defaultAcceptNote(amount: number, method: string, date: string) {
  return `Advance ₹${amount.toLocaleString('en-IN')} received${method ? ` by ${method}` : ''}${date ? ` on ${date}` : ''}`;
}

export async function recordReceipt(input: RecordReceiptInput): Promise<string> {
  if (!db) throw new Error('Database offline');
  const amount = round2(Number(input.amount) || 0);
  if (amount <= 0) throw new Error('Amount must be more than zero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Pick a valid date.');

  const linked = await loadLinkedDoc(input.docType, input.docId);
  if (linked) {
    const left = remainingFor(input.docType, linked.data);
    if (amount > left + 0.004) throw new Error(`Amount is more than the balance left (₹${left.toLocaleString('en-IN')}).`);
  }
  const d = linked?.data;
  const batch = writeBatch(db);
  const payRef = doc(collection(db, 'payments'));
  const isAdvance = input.docType === 'quotation' || input.docType === 'none' || input.docType === 'proforma_invoice';
  batch.set(payRef, {
    linked_document_type: input.docType,
    linked_document_id: input.docId || '',
    linked_document_number: d?.number || '',
    customer_id: input.customerId ?? d?.customer_id ?? '',
    customer_name: input.customerName ?? d?.customer_name ?? '',
    kind: isAdvance ? 'advance' : 'payment',
    amount,
    method: input.method,
    date: input.date,
    reference_number: input.reference || '',
    note: input.note || '',
    status: 'completed',
    source: input.source || 'manual',
    ...(input.docType === 'quotation' && d ? { quotation_id: d.id, quotation_number: d.number || '' } : {}),
    ...(input.docType === 'proforma_invoice' && d ? { proforma_id: d.id, proforma_number: d.number || '' } : {}),
    created_at: serverTimestamp(),
    created_by: auth?.currentUser?.uid || 'unknown',
  });
  applyEffect(batch, input.docType, linked, amount, input.note || defaultAcceptNote(amount, input.method, input.date));

  // Invoices already feed bank reconciliation; keep doing that.
  if (input.docType === 'invoice' && d) {
    batch.set(doc(collection(db, 'transactions')), {
      date: input.date,
      description: `Payment for Invoice ${d.number}`,
      reference_number: input.reference || '',
      amount,
      type: 'credit',
      source: 'manual_entry',
      match_status: 'pending',
      created_at: serverTimestamp(),
      linked_invoice_id: d.id,
      payment_id: payRef.id,
    });
  }
  await batch.commit();
  return payRef.id;
}

export async function voidReceipt(receipt: Receipt, reason: string): Promise<void> {
  if (!db) throw new Error('Database offline');
  if (receipt.status === 'voided') return;
  let linked = null;
  try {
    linked = await loadLinkedDoc(receipt.docType, receipt.docId);
  } catch {
    linked = null; // document was deleted: just void the receipt
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'payments', receipt.id), {
    status: 'voided',
    void_reason: reason,
    voided_at: serverTimestamp(),
    voided_by: auth?.currentUser?.uid || 'unknown',
  });
  applyEffect(batch, receipt.docType, linked, -receipt.amount);
  await batch.commit();
}

/**
 * Link an unallocated receipt (or a quotation advance) to a bill or quotation.
 * The receipt is moved, not copied, so it is still counted once.
 */
export async function applyReceipt(receipt: Receipt, target: { docType: Exclude<ReceiptDocType, 'none'>; docId: string }): Promise<void> {
  if (!db) throw new Error('Database offline');
  if (receipt.status !== 'completed') throw new Error('This receipt is voided.');
  if (receipt.docType !== 'none' && receipt.docType !== 'quotation') throw new Error('Only unallocated money or a quotation advance can be applied to a bill.');
  if (receipt.docId === target.docId) return;
  const to = await loadLinkedDoc(target.docType, target.docId);
  if (!to) throw new Error('Pick a bill.');
  const left = remainingFor(target.docType, to.data);
  if (receipt.amount > left + 0.004) throw new Error(`₹${receipt.amount.toLocaleString('en-IN')} is more than the balance left on ${to.data.number} (₹${left.toLocaleString('en-IN')}).`);
  let from = null;
  if (receipt.docType === 'quotation') {
    try { from = await loadLinkedDoc('quotation', receipt.docId); } catch { from = null; }
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'payments', receipt.id), {
    linked_document_type: target.docType,
    linked_document_id: to.data.id,
    linked_document_number: to.data.number || '',
    customer_id: receipt.customerId || to.data.customer_id || '',
    customer_name: receipt.customerName || to.data.customer_name || '',
    ...(target.docType === 'quotation' ? { quotation_id: to.data.id, quotation_number: to.data.number || '' } : {}),
    ...(target.docType === 'proforma_invoice' ? { proforma_id: to.data.id, proforma_number: to.data.number || '' } : {}),
    applied_at: serverTimestamp(),
    applied_by: auth?.currentUser?.uid || 'unknown',
  });
  if (from) applyEffect(batch, 'quotation', from, -receipt.amount);
  applyEffect(batch, target.docType, to, receipt.amount, receipt.note || defaultAcceptNote(receipt.amount, receipt.method, receipt.dateStr));
  await batch.commit();
}

/** Receipts currently linked to a document (newest first). */
export async function fetchReceiptsFor(docId: string): Promise<Receipt[]> {
  if (!db || !docId) return [];
  const [a, b] = await Promise.all([
    getDocs(query(collection(db, 'payments'), where('linked_document_id', '==', docId))),
    // Rows the AI agent wrote before the shapes were unified.
    getDocs(query(collection(db, 'payments'), where('document_id', '==', docId))),
  ]);
  const seen = new Set<string>();
  const list: Receipt[] = [];
  [...a.docs, ...b.docs].forEach((s) => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    list.push(normalizeReceipt({ id: s.id, ...s.data() }));
  });
  return list.sort((x, y) => (y.date?.getTime() || 0) - (x.date?.getTime() || 0) || (y.createdAt?.getTime() || 0) - (x.createdAt?.getTime() || 0));
}

/**
 * After a quotation/proforma becomes a bill, move its receipts to the new bill.
 * The bill's advance/balance was already set from the source document by the
 * conversion, so only the links change. The quotation/proforma ids stay on the
 * receipt as a trail.
 */
export async function relinkReceiptsAfterConversion(
  from: { docType: 'quotation' | 'proforma_invoice'; docId: string; docNumber?: string },
  to: { docType: 'invoice' | 'cash_memo' | 'proforma_invoice'; docId: string; docNumber: string },
): Promise<number> {
  if (!db || !from.docId || !to.docId) return 0;
  const snap = await getDocs(query(collection(db, 'payments'), where('linked_document_id', '==', from.docId)));
  if (snap.empty) return 0;
  const batch = writeBatch(db);
  snap.docs.forEach((s) => {
    const data = s.data();
    batch.update(s.ref, {
      linked_document_type: to.docType,
      linked_document_id: to.docId,
      linked_document_number: to.docNumber,
      ...(from.docType === 'quotation' ? { quotation_id: data.quotation_id || from.docId, quotation_number: data.quotation_number || from.docNumber || '' } : {}),
      ...(from.docType === 'proforma_invoice' || to.docType === 'proforma_invoice'
        ? { proforma_id: to.docType === 'proforma_invoice' ? to.docId : data.proforma_id || from.docId, proforma_number: to.docType === 'proforma_invoice' ? to.docNumber : data.proforma_number || from.docNumber || '' }
        : {}),
      relinked_at: serverTimestamp(),
    });
  });
  await batch.commit();
  return snap.size;
}
