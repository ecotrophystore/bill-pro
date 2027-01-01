import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULES, ROLES, atLeast, levelFor, moduleForPath, setCurrentAccess, defaultMatrix } from '../config/accessModules';
import { canAccessRoute } from '../config/roleAccess';

test('access: default table gives every team exactly the pages it had before', () => {
  setCurrentAccess(null, null);
  for (const m of MODULES) for (const path of m.routes) for (const role of ROLES) {
    if (path === '/vendors' || path === '/team') continue; // new pages
    const legacy = canAccessRoute(role, path);
    const table = atLeast(levelFor(m.id, role, null), 'view');
    assert.equal(table, legacy, `${role} ${path}`);
  }
});

test('access: a saved table decides, and personal extras only add', () => {
  const matrix = defaultMatrix();
  matrix.invoices = { ...matrix.invoices, sales: 'none' };
  setCurrentAccess(matrix, null);
  assert.equal(canAccessRoute('sales', '/invoices'), false);
  assert.equal(canAccessRoute('accounts', '/invoices/new'), true);
  setCurrentAccess(matrix, { invoices: 'view' });
  assert.equal(canAccessRoute('sales', '/invoices'), true);
  assert.equal(levelFor('invoices', 'accounts', matrix, { invoices: 'view' }), 'approve');
  assert.equal(levelFor('settings', 'admin', matrix), 'approve');
  setCurrentAccess(null, null);
});

test('access: paths map to the longest matching module', () => {
  assert.equal(moduleForPath('/proforma-invoices/edit/1?x=1'), 'invoices');
  assert.equal(moduleForPath('/library/products'), 'products');
  assert.equal(moduleForPath('/dashboard'), undefined);
});
