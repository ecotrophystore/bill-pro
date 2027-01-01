// Bill of materials per job, stored at job_boms/{leadId}.
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Bom, BomTotals } from '../utils/bom';

export type BomEstimate = { total: number; materials: number; labour: number; trophies: number; by_name: string; at?: { toMillis?: () => number } };
export type BomDoc = Bom & { lead_id: string; estimate?: BomEstimate | null; updated_by_name?: string };

export function watchBom(leadId: string, cb: (b: BomDoc | null) => void) {
  return onSnapshot(doc(db, 'job_boms', leadId), (s) => cb(s.exists() ? (s.data() as BomDoc) : null), () => cb(null));
}

export async function saveBom(leadId: string, bom: Bom, by: { uid: string; name: string }, estimateFrom?: BomTotals) {
  await setDoc(doc(db, 'job_boms', leadId), {
    ...bom,
    lead_id: leadId,
    updated_by: by.uid, updated_by_name: by.name, updated_at: serverTimestamp(),
    ...(estimateFrom ? { estimate: { total: estimateFrom.total, materials: estimateFrom.materials, labour: estimateFrom.labour, trophies: bom.trophies, by_name: by.name, at: serverTimestamp() } } : {}),
  }, { merge: true });
}
