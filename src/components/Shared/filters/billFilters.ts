import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import {
  inAmountRange,
  inRange,
  searchBills,
  sortBills,
  toDate,
  type BillSortAccessors,
  type FilterValues,
  type SelectFilterField,
} from './listFilters';

export interface BillListConfig<T> extends BillSortAccessors<T> {
  /** Extra text searched besides the number (customer name, phone…). */
  searchText: (row: T) => unknown[];
  /** Page-specific filters (status, created by…). Return false to hide the row. */
  match?: (row: T, values: FilterValues) => boolean;
}

/** Date + amount + page filters, then sort, then search (number matches go first). */
export function applyBillFilters<T>(rows: T[], values: FilterValues, dateRange: { start: Date; end: Date } | null, cfg: BillListConfig<T>): T[] {
  const filtered = rows.filter((row) => {
    if (dateRange) {
      const d = cfg.date(row);
      if (!d || !inRange(d, dateRange)) return false;
    }
    if (!inAmountRange(cfg.amount(row), values)) return false;
    if (cfg.match && !cfg.match(row, values)) return false;
    return true;
  });
  const sorted = sortBills(filtered, values.sort || 'date_desc', cfg);
  return searchBills(sorted, values.q || '', cfg.number, cfg.searchText);
}

export const createdAtOf = (row: any) => toDate(row?.created_at);

/** Payment status filter shared by invoices, cash memos and proforma invoices. */
export const PAYMENT_FIELD: SelectFilterField = {
  type: 'select',
  key: 'pay',
  label: 'Payment',
  allLabel: 'All payments',
  inline: true,
  options: [
    { value: 'due', label: 'To collect (unpaid + partial)' },
    { value: 'unpaid', label: 'Unpaid' },
    { value: 'partial', label: 'Partial' },
    { value: 'paid', label: 'Paid' },
  ],
};

export function matchesPayment(paymentStatus: string | undefined, filter: string | undefined): boolean {
  if (!filter) return true;
  const s = paymentStatus || 'unpaid';
  if (filter === 'due') return s !== 'paid';
  return s === filter;
}

/** Balance still to collect on a bill. */
export function balanceOf(row: any): number {
  if ((row?.payment_status || 'unpaid') === 'paid') return 0;
  if (typeof row?.balance_amount === 'number') return row.balance_amount;
  return Number(row?.grand_total) || 0;
}

/** Reads staff names once (read-only) so "Created by" can show names instead of ids. */
export function useUserNames(): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!db) return;
    let alive = true;
    getDocs(collection(db, 'users'))
      .then((snap) => {
        if (!alive) return;
        const map: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as any;
          map[d.id] = data.name || data.email || d.id;
        });
        setNames(map);
      })
      .catch(() => {
        /* no permission to list users: fall back to ids */
      });
    return () => {
      alive = false;
    };
  }, []);
  return names;
}

/** "Created by" filter built from the people who actually created the loaded bills. */
export function useCreatedByField(rows: { created_by?: string }[], names: Record<string, string>): SelectFilterField {
  return useMemo(() => {
    const ids = Array.from(new Set(rows.map((r) => r.created_by).filter((v): v is string => !!v)));
    const options = ids
      .map((id) => ({ value: id, label: names[id] || `${id.slice(0, 6)}…` }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return { type: 'select', key: 'by', label: 'Created by', allLabel: 'Anyone', options };
  }, [rows, names]);
}

export const formatINR = (n: number) => `₹ ${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
