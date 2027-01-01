// Firestore rules vs the access table, against the local emulator (never live).
// Run: npm run test:rules
import { after, before, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

const ROLES = ['admin', 'sales', 'marketing', 'accounts', 'hr', 'design', 'production', 'user'] as const;
type Role = typeof ROLES[number];
let env: RulesTestEnvironment;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-bill-pro-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 },
  });
});
after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const r of ROLES) await setDoc(doc(db, 'users', r), { role: r, is_active: true, name: `TEST ${r}` });
    await setDoc(doc(db, 'users', 'gone'), { role: 'sales', is_active: false });
    await setDoc(doc(db, 'leads', 'L1'), { name: 'TEST lead', owner_id: 'sales' });
    await setDoc(doc(db, 'invoices', 'I1'), { total: 100 });
    await setDoc(doc(db, 'quotations', 'Q1'), { total: 100 });
    await setDoc(doc(db, 'cash_memos', 'C1'), { total: 100 });
    await setDoc(doc(db, 'expenses', 'E1'), { amount: 10 });
    await setDoc(doc(db, 'purchases', 'P1'), { total: 10, userId: 'accounts' });
    await setDoc(doc(db, 'audit_logs', 'A1'), { action: 'x' });
  });
});

const as = (uid: string) => env.authenticatedContext(uid).firestore();
const expectFor = async (allowed: Role[], run: (uid: Role) => Promise<unknown>) => {
  for (const r of ROLES) {
    const p = run(r);
    const want = allowed.includes(r) || r === 'admin';
    try { if (want) await assertSucceeds(p); else await assertFails(p); }
    catch { throw new Error(`${r} should ${want ? 'be allowed' : 'be blocked'}`); }
  }
};
let n = 0; const id = () => `t${++n}`;

describe('billing', () => {
  test('invoices: makers create, only Approve changes', async () => {
    await expectFor(['sales', 'accounts'], (u) => setDoc(doc(as(u), 'invoices', id()), { total: 1 }));
    await expectFor(['accounts'], (u) => updateDoc(doc(as(u), 'invoices', 'I1'), { note: u }));
  });
  test('quotations and cash memos: edit creates, approve deletes', async () => {
    await expectFor(['sales', 'accounts', 'user'], (u) => setDoc(doc(as(u), 'quotations', id()), { total: 1 }));
    await expectFor(['sales', 'accounts', 'user'], (u) => setDoc(doc(as(u), 'cash_memos', id()), { total: 1 }));
    await assertFails(deleteDoc(doc(as('sales'), 'quotations', 'Q1')));
    await assertSucceeds(deleteDoc(doc(as('accounts'), 'quotations', 'Q1')));
    await assertFails(deleteDoc(doc(as('user'), 'cash_memos', 'C1')));
  });
  test('payments: anyone who bills can record one', async () => {
    await expectFor(['sales', 'accounts', 'user'], (u) => setDoc(doc(as(u), 'payments', id()), { amount: 1 }));
  });
  test('customers: billing and lead teams can add', async () => {
    await expectFor(['sales', 'accounts', 'user', 'marketing'], (u) => setDoc(doc(as(u), 'customers', id()), { name: 'TEST' }));
  });
});

describe('money in and out', () => {
  test('purchases: only purchase teams read the list', async () => {
    await expectFor(['accounts'], (u) => getDocs(collection(as(u), 'purchases')));
    await expectFor(['accounts'], (u) => setDoc(doc(as(u), 'purchases', id()), { total: 1, userId: u }));
  });
  test('bank lines: finance and payment viewers read', async () => {
    await expectFor(['accounts', 'sales'], (u) => getDocs(collection(as(u), 'transactions')));
  });
  test('expenses: submit and delete', async () => {
    await expectFor(['marketing', 'accounts', 'hr', 'user'], (u) => setDoc(doc(as(u), 'expenses', id()), { amount: 1 }));
    await expectFor(['accounts', 'hr'], (u) => getDoc(doc(as(u), 'expenses', 'E1')).then(() => deleteDoc(doc(as(u), 'expenses', 'E1'))).finally(() => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'expenses', 'E1'), { amount: 10 }))));
  });
  test('audit log: hr and accounts read', async () => {
    await expectFor(['hr', 'accounts'], (u) => getDoc(doc(as(u), 'audit_logs', 'A1')));
  });
});

describe('leads', () => {
  test('create: lead teams only', async () => {
    await expectFor(['sales', 'marketing'], (u) => setDoc(doc(as(u), 'leads', id()), { name: 'TEST', owner_id: u }));
  });
  test('update: lead, design, production and billing teams', async () => {
    await expectFor(['sales', 'marketing', 'design', 'production', 'accounts', 'user'], (u) => updateDoc(doc(as(u), 'leads', 'L1'), { note: u }));
  });
  test('only admin changes the owner', async () => {
    await assertFails(updateDoc(doc(as('sales'), 'leads', 'L1'), { owner_id: 'marketing' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'leads', 'L1'), { owner_id: 'marketing' }));
  });
});

describe('the saved table and personal extras', () => {
  test('admin turning a team off in the table blocks it', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'access_policy', 'main'), { matrix: { invoices: { sales: 'none' } } }));
    await assertFails(setDoc(doc(as('sales'), 'invoices', id()), { total: 1 }));
    await assertSucceeds(setDoc(doc(as('accounts'), 'invoices', id()), { total: 1 })); // untouched teams keep defaults
  });
  test('a personal extra adds access', async () => {
    await assertFails(setDoc(doc(as('hr'), 'invoices', id()), { total: 1 }));
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'users', 'hr'), { access_overrides: { invoices: 'edit' } }));
    await assertSucceeds(setDoc(doc(as('hr'), 'invoices', id()), { total: 1 }));
  });
  test('inactive people and strangers get nothing', async () => {
    await assertFails(setDoc(doc(as('gone'), 'quotations', id()), { total: 1 }));
    await assertFails(setDoc(doc(as('nobody'), 'quotations', id()), { total: 1 }));
  });
  test('only admin edits the table', async () => {
    await assertFails(setDoc(doc(as('hr'), 'access_policy', 'main'), { matrix: {} }));
  });
});
