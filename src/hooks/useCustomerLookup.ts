// Loads the customers a list refers to: each id once, in parallel, and
// remembers ids that don't exist so a missing customer never causes a reload loop.
import { useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Customer } from '../types';

export function useCustomerLookup(ids: Array<string | null | undefined>): Record<string, Customer> {
  const [customers, setCustomers] = useState<Record<string, Customer>>({});
  const tried = useRef(new Set<string>());
  const key = [...new Set(ids.filter((id): id is string => !!id && id !== 'walk_in'))].sort().join('|');

  useEffect(() => {
    if (!db || !key) return;
    const missing = key.split('|').filter((id) => !tried.current.has(id));
    if (!missing.length) return;
    missing.forEach((id) => tried.current.add(id));
    let live = true;
    void Promise.all(missing.map((id) => getDoc(doc(db!, 'customers', id)).then((s) => (s.exists() ? ({ id, ...s.data() } as Customer) : null)).catch(() => null)))
      .then((found) => {
        if (!live) return;
        const add = found.filter((c): c is Customer => !!c);
        if (add.length) setCustomers((prev) => ({ ...prev, ...Object.fromEntries(add.map((c) => [c.id, c])) }));
      });
    return () => { live = false; };
  }, [key]);

  return customers;
}

/** The customer's name for a list row: the customer record, else the name saved on the bill. */
export function customerLabel(customers: Record<string, Customer>, row: { customer_id?: string | null; customer_name?: string | null }): string {
  return (row.customer_id && customers[row.customer_id]?.name) || row.customer_name || 'Customer not found';
}
