// Pricing calculator data: rate card (everyone reads, admin writes), costs
// (admin only), approval requests, and the server margin check.
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, limit } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../lib/firebase';
import { emptyRateCard, type ItemCost, type QuoteInput, type QuoteResult, type RateCard } from '../utils/pricingEngine';

export type CostsDoc = { items: Record<string, ItemCost>; extras: Record<string, number> };

export type PriceApproval = {
  id: string;
  requested_by: string;
  requested_by_name: string;
  key: string;
  input: QuoteInput;
  item_name: string;
  quantity: number;
  discount_pct: number;
  total: number;
  per_piece: number;
  reasons: QuoteResult['reasons'];
  note?: string;
  customer_name?: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by_name?: string;
  decided_note?: string;
  created_at?: { toMillis?: () => number };
};

export function watchRateCard(cb: (card: RateCard) => void) {
  return onSnapshot(doc(db, 'pricing', 'rate_card'), (s) => cb(s.exists() ? { ...emptyRateCard(), ...(s.data() as Partial<RateCard>) } : emptyRateCard()), () => cb(emptyRateCard()));
}

export function saveRateCard(card: RateCard, byUid: string) {
  return setDoc(doc(db, 'pricing', 'rate_card'), { ...card, updated_by: byUid, updated_at: serverTimestamp() });
}

export function watchCosts(cb: (c: CostsDoc) => void) {
  return onSnapshot(doc(db, 'pricing', 'costs'), (s) => {
    const d = (s.data() ?? {}) as Partial<CostsDoc>;
    cb({ items: d.items ?? {}, extras: d.extras ?? {} });
  }, () => cb({ items: {}, extras: {} }));
}

export function saveCosts(costs: CostsDoc, byUid: string) {
  return setDoc(doc(db, 'pricing', 'costs'), { ...costs, updated_by: byUid, updated_at: serverTimestamp() });
}

export type CheckResponse = { result: QuoteResult; key: string; approval: { id: string; status: string } | null };

export async function checkQuote(input: QuoteInput, extra: { requestApproval?: boolean; note?: string; customerName?: string; leadId?: string } = {}) {
  const res = await httpsCallable<unknown, CheckResponse>(functions, 'priceQuote')({ input, ...extra });
  return res.data;
}

export function watchApprovals(opts: { uid: string; isAdmin: boolean }, cb: (list: PriceApproval[]) => void) {
  const base = collection(db, 'price_approvals');
  const q = opts.isAdmin
    ? query(base, orderBy('created_at', 'desc'), limit(50))
    : query(base, where('requested_by', '==', opts.uid), orderBy('created_at', 'desc'), limit(20));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PriceApproval, 'id'>) }))), () => cb([]));
}

export async function decideApproval(a: PriceApproval, approve: boolean, by: { uid: string; name: string }, note: string) {
  await updateDoc(doc(db, 'price_approvals', a.id), {
    status: approve ? 'approved' : 'rejected',
    decided_by: by.uid,
    decided_by_name: by.name,
    decided_note: note || '',
    decided_at: serverTimestamp(),
  });
  await addDoc(collection(db, 'notifications'), {
    user_id: a.requested_by, type: 'price_approval',
    title: `Price ${approve ? 'approved' : 'not approved'}`,
    message: `${a.quantity} × ${a.item_name}: ${by.name} ${approve ? 'approved it. You can make the quotation now.' : 'did not approve it.'}${note ? ` Note: ${note}` : ''}`,
    link: '/pricing', is_read: false, created_at: serverTimestamp(),
  });
}
