import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Customer } from '../types';

/** Last 10 digits of a phone number, so "+91 94430 11122" and "9443011122" match. */
export function phoneKey(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

/** Finds a customer in the loaded library by phone (or exact name when there is no phone). */
export function findCustomer(customers: Customer[], name: string, phone?: string): Customer | undefined {
  const key = phoneKey(phone);
  if (key) {
    const byPhone = customers.find(c => phoneKey(c.phone) === key || phoneKey(c.whatsapp_number) === key);
    if (byPhone) return byPhone;
  }
  const n = name.trim().toLowerCase();
  return n ? customers.find(c => (c.name || '').trim().toLowerCase() === n) : undefined;
}

/**
 * Returns the customer for a bill, adding them to the Customer Library when they are new,
 * so nobody has to add the customer separately before saving a quotation or bill.
 */
export async function findOrCreateCustomer(
  customers: Customer[],
  details: { name: string; phone?: string; address?: string; gstin?: string; gst?: boolean }
): Promise<{ id: string; name: string; created: boolean; customer: Customer }> {
  const existing = findCustomer(customers, details.name, details.phone);
  if (existing) return { id: existing.id, name: existing.name, created: false, customer: existing };
  if (!db) throw new Error('Database is not ready.');
  const data = {
    name: details.name.trim() || 'New Customer',
    phone: (details.phone || '').trim(),
    phone_key: phoneKey(details.phone),
    email: '',
    billing_address: (details.address || '').trim(),
    gst_number: (details.gstin || '').trim(),
    type: details.gst ? 'business' : 'individual',
    notes: 'Added automatically when saving a bill',
    created_at: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, 'customers'), data);
  const customer = { id: ref.id, ...data } as unknown as Customer;
  return { id: ref.id, name: data.name, created: true, customer };
}
