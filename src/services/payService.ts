// Work type and salary: salaries/{uid} and its history. HR and admin write;
// each person can read only their own (see firestore.rules).
import { collection, doc, onSnapshot, orderBy, query, limit, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { normalizePay, payChanges, type PayChange, type PayRecord } from '../utils/pay';

export type PayHistoryEntry = { id: string; changes: PayChange[]; reason: string; by_name: string; at?: { toMillis?: () => number } };

export function watchPay(uid: string, cb: (p: PayRecord | null) => void) {
  return onSnapshot(doc(db, 'salaries', uid), (s) => cb(s.exists() ? normalizePay(s.data() as Partial<PayRecord>) : null), () => cb(null));
}

export function watchPayHistory(uid: string, cb: (list: PayHistoryEntry[]) => void) {
  return onSnapshot(query(collection(db, 'salaries', uid, 'history'), orderBy('at', 'desc'), limit(30)),
    (s) => cb(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PayHistoryEntry, 'id'>) }))), () => cb([]));
}

/** Saves the record, the work type on the person's profile, and one history line — together. */
export async function savePay(uid: string, before: PayRecord | null, after: PayRecord, reason: string, by: { uid: string; name: string }) {
  const changes = payChanges(before, after);
  if (changes.length === 0) return 0;
  const clean = { ...after, account_number: after.account_number.replace(/\s/g, ''), ifsc: after.ifsc.trim().toUpperCase() };
  const batch = writeBatch(db);
  batch.set(doc(db, 'salaries', uid), { ...clean, updated_by: by.uid, updated_at: serverTimestamp() });
  batch.update(doc(db, 'users', uid), { work_type: after.work_type });
  batch.set(doc(collection(db, 'salaries', uid, 'history')), { changes, reason: reason.trim(), by: by.uid, by_name: by.name, at: serverTimestamp() });
  await batch.commit();
  return changes.length;
}
