import { collection, query, where, getDocs, limit, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { extractLast10Digits } from './whatsappNumberUtils';

export type CustomerBadgeTier = 'VIP' | 'REPEAT' | 'WARM' | 'NEW';

export interface CustomerHistoryProfile {
  tier: CustomerBadgeTier;
  badgeLabel: string;
  badgeColor: {
    bg: string;
    text: string;
    border: string;
  };
  orderCount: number;
  lifetimeValue: number;
  lastOrderDate?: string;
  invoices: {
    id: string;
    number: string;
    amount: number;
    status: string;
    date: string;
  }[];
  leadCount: number;
  pastLeads: {
    id: string;
    name: string;
    status: string;
    stage: string;
    date: string;
  }[];
}

const BADGE_CONFIG: Record<CustomerBadgeTier, { label: string; bg: string; text: string; border: string }> = {
  VIP: {
    label: 'VIP Client (LTV > ₹1L)',
    bg: 'bg-amber-100 dark:bg-amber-950/40',
    text: 'text-amber-800 dark:text-amber-300',
    border: 'border-amber-300 dark:border-amber-700',
  },
  REPEAT: {
    label: 'Repeat Buyer',
    bg: 'bg-emerald-100 dark:bg-emerald-950/40',
    text: 'text-emerald-800 dark:text-emerald-300',
    border: 'border-emerald-300 dark:border-emerald-700',
  },
  WARM: {
    label: 'Warm Prospect (Inquiries on Record)',
    bg: 'bg-blue-100 dark:bg-blue-950/40',
    text: 'text-blue-800 dark:text-blue-300',
    border: 'border-blue-300 dark:border-blue-700',
  },
  NEW: {
    label: 'New Customer',
    bg: 'bg-slate-100 dark:bg-slate-800',
    text: 'text-slate-700 dark:text-slate-300',
    border: 'border-slate-300 dark:border-slate-700',
  },
};

/**
 * Calculates real-time 3-tier customer badge and order history from Firestore
 * given any phone number (matches against invoices and leads by 10-digit number).
 */
export async function getCustomerHistoryByPhone(rawPhone?: string): Promise<CustomerHistoryProfile> {
  const digits10 = extractLast10Digits(rawPhone || '');
  if (!db || digits10.length < 10) {
    return {
      tier: 'NEW',
      badgeLabel: BADGE_CONFIG.NEW.label,
      badgeColor: BADGE_CONFIG.NEW,
      orderCount: 0,
      lifetimeValue: 0,
      invoices: [],
      leadCount: 0,
      pastLeads: [],
    };
  }

  const phoneVariants = [
    digits10,
    `91${digits10}`,
    `+91${digits10}`,
    `+91 ${digits10}`,
    `0${digits10}`,
  ];

  let invoices: CustomerHistoryProfile['invoices'] = [];
  let pastLeads: CustomerHistoryProfile['pastLeads'] = [];
  let lifetimeValue = 0;
  let orderCount = 0;

  try {
    // 1. Check Invoices collection (find past completed orders & LTV)
    const invSnap = await getDocs(
      query(
        collection(db, 'invoices'),
        where('customer_phone', 'in', phoneVariants.slice(0, 10)),
        limit(20)
      )
    ).catch(() => null);

    if (invSnap && !invSnap.empty) {
      invSnap.forEach((docSnap) => {
        const d = docSnap.data();
        const amt = Number(d.grand_total || d.total || d.subtotal || 0);
        lifetimeValue += amt;
        orderCount += 1;
        invoices.push({
          id: docSnap.id,
          number: d.invoice_number || d.number || docSnap.id.slice(0, 8),
          amount: amt,
          status: d.payment_status || d.status || 'paid',
          date: d.invoice_date || d.created_at?.toDate?.()?.toISOString?.().slice(0, 10) || '',
        });
      });
    }

    // Fallback: If customer_phone yielded nothing, also check 'phone' field
    if (invoices.length === 0) {
      const invAltSnap = await getDocs(
        query(
          collection(db, 'invoices'),
          where('phone', 'in', phoneVariants.slice(0, 10)),
          limit(20)
        )
      ).catch(() => null);

      if (invAltSnap && !invAltSnap.empty) {
        invAltSnap.forEach((docSnap) => {
          const d = docSnap.data();
          const amt = Number(d.grand_total || d.total || d.subtotal || 0);
          lifetimeValue += amt;
          orderCount += 1;
          invoices.push({
            id: docSnap.id,
            number: d.invoice_number || d.number || docSnap.id.slice(0, 8),
            amount: amt,
            status: d.payment_status || d.status || 'paid',
            date: d.invoice_date || d.created_at?.toDate?.()?.toISOString?.().slice(0, 10) || '',
          });
        });
      }
    }

    // 2. Check Leads collection
    const leadSnap = await getDocs(
      query(
        collection(db, 'leads'),
        where('normalized_phone', 'in', phoneVariants.slice(0, 10)),
        limit(20)
      )
    ).catch(() => null);

    if (leadSnap && !leadSnap.empty) {
      leadSnap.forEach((docSnap) => {
        const d = docSnap.data();
        pastLeads.push({
          id: docSnap.id,
          name: d.name || 'Lead',
          status: d.status || 'active',
          stage: d.qualification_status || d.status || '',
          date: d.created_at?.toDate?.()?.toISOString?.().slice(0, 10) || '',
        });
      });
    }
  } catch (err) {
    console.warn('[customerHistoryBadges] Error fetching customer history:', err);
  }

  // 3. Determine Badge Tier
  let tier: CustomerBadgeTier = 'NEW';

  if (lifetimeValue >= 100000) {
    tier = 'VIP'; // LTV > ₹1,00,000
  } else if (orderCount >= 2 || (orderCount >= 1 && lifetimeValue >= 10000)) {
    tier = 'REPEAT'; // 2+ past orders or single large order >= 10k
  } else if (pastLeads.length > 0 || orderCount === 1) {
    tier = 'WARM'; // Previous inquiries on record
  } else {
    tier = 'NEW';
  }

  const badgeColor = BADGE_CONFIG[tier];
  let customLabel = badgeColor.label;
  if (tier === 'VIP') {
    customLabel = `VIP Client (₹${lifetimeValue.toLocaleString('en-IN')} LTV • ${orderCount} Orders)`;
  } else if (tier === 'REPEAT') {
    customLabel = `Repeat Buyer (${orderCount} Orders • ₹${lifetimeValue.toLocaleString('en-IN')})`;
  } else if (tier === 'WARM') {
    customLabel = `Warm Prospect (${pastLeads.length} Previous Inquiries)`;
  }

  return {
    tier,
    badgeLabel: customLabel,
    badgeColor,
    orderCount,
    lifetimeValue,
    lastOrderDate: invoices[0]?.date,
    invoices,
    leadCount: pastLeads.length,
    pastLeads,
  };
}
