// Who can do what: one table of module × role × level, edited by the admin
// in Settings → Access. The defaults below match what each role could reach
// before the table existed, so nothing changes until the admin changes it.
// The table lives in Firestore at access_policy/main; per-person extras live
// on the user's doc as `access_overrides`.
import type { UserRole } from '../types';

// none: can't open it · view: read · edit: add and change · approve: also
// approve, lock and delete (what 'approve' allows depends on the module).
export type AccessLevel = 'none' | 'view' | 'edit' | 'approve';
export const LEVELS: AccessLevel[] = ['none', 'view', 'edit', 'approve'];
export const LEVEL_LABEL: Record<AccessLevel, string> = { none: 'No access', view: 'View', edit: 'Edit', approve: 'Approve' };
const RANK: Record<AccessLevel, number> = { none: 0, view: 1, edit: 2, approve: 3 };

export const ROLES: UserRole[] = ['sales', 'marketing', 'design', 'production', 'accounts', 'hr', 'user'];

export type ModuleId =
  | 'leads' | 'pipeline' | 'whatsapp' | 'design' | 'production'
  | 'quotations' | 'cash_memos' | 'invoices' | 'payments'
  | 'purchases' | 'vendors' | 'expenses' | 'finance' | 'reports' | 'products' | 'customers'
  | 'team' | 'payroll' | 'attendance' | 'audit' | 'settings';

export type ModuleDef = { id: ModuleId; label: string; group: string; hint: string; routes: string[]; defaults: Partial<Record<UserRole, AccessLevel>> };

export const MODULES: ModuleDef[] = [
  { id: 'leads', label: 'Leads', group: 'Sales', hint: 'Lead list and lead page', routes: ['/leads'], defaults: { marketing: 'edit', sales: 'edit', accounts: 'view' } },
  { id: 'pipeline', label: 'Sales pipeline', group: 'Sales', hint: 'Sales pipeline board', routes: ['/pipeline'], defaults: { marketing: 'view', sales: 'edit', accounts: 'view' } },
  { id: 'whatsapp', label: 'WhatsApp', group: 'Sales', hint: 'WhatsApp inbox and automations', routes: ['/whatsapp-automation'], defaults: { marketing: 'view', sales: 'edit' } },
  { id: 'design', label: 'Design queue', group: 'Operations', hint: 'Design board, artwork, Trophy Creator', routes: ['/trophy-creator'], defaults: { design: 'edit', sales: 'edit' } },
  { id: 'production', label: 'Production', group: 'Operations', hint: 'Production board, steps, templates', routes: [], defaults: { production: 'edit', sales: 'view', design: 'view', accounts: 'view' } },
  { id: 'quotations', label: 'Quotations', group: 'Billing', hint: 'Make and send quotations, pricing calculator', routes: ['/quotations', '/pricing'], defaults: { sales: 'edit', accounts: 'approve', user: 'edit' } },
  { id: 'cash_memos', label: 'Cash memos', group: 'Billing', hint: 'Cash memos', routes: ['/cash-memos'], defaults: { sales: 'edit', accounts: 'approve', user: 'edit' } },
  { id: 'invoices', label: 'Invoices & proformas', group: 'Billing', hint: 'Tax invoices and proforma invoices', routes: ['/invoices', '/proforma-invoices'], defaults: { sales: 'edit', accounts: 'approve' } },
  { id: 'payments', label: 'Payments received', group: 'Billing', hint: 'Record and see payments', routes: ['/payments'], defaults: { sales: 'view', accounts: 'approve' } },
  { id: 'purchases', label: 'Purchases', group: 'Finance', hint: 'Purchase bills and analytics', routes: ['/purchases', '/purchase-analytics'], defaults: { accounts: 'approve' } },
  { id: 'vendors', label: 'Vendors', group: 'Finance', hint: 'Vendor list, onboarding, approval', routes: ['/vendors'], defaults: { accounts: 'approve', production: 'view' } },
  { id: 'expenses', label: 'Expenses', group: 'Finance', hint: 'Submit and review expenses', routes: ['/expense'], defaults: { marketing: 'edit', accounts: 'approve', hr: 'approve', user: 'edit' } },
  { id: 'finance', label: 'Bank & audit', group: 'Finance', hint: 'Reconciliation and AI auditor', routes: ['/reconciliation', '/auditor'], defaults: { accounts: 'approve' } },
  { id: 'reports', label: 'Reports', group: 'Finance', hint: 'Business reports', routes: ['/reports'], defaults: { marketing: 'view', accounts: 'view', hr: 'view' } },
  { id: 'products', label: 'Product library', group: 'Libraries', hint: 'Products and prices', routes: ['/library/products'], defaults: { marketing: 'view', sales: 'view', accounts: 'edit', design: 'view', production: 'view', user: 'view' } },
  { id: 'customers', label: 'Customer library', group: 'Libraries', hint: 'Customers', routes: ['/library/customers'], defaults: { marketing: 'view', sales: 'edit', accounts: 'approve' } },
  { id: 'team', label: 'Team & roles', group: 'People', hint: 'Add members, roles, departments', routes: ['/team', '/hr'], defaults: { hr: 'approve' } },
  { id: 'payroll', label: 'Salary sheet', group: 'People', hint: 'Monthly pay from attendance; HR approves and downloads', routes: ['/salary-sheet'], defaults: { hr: 'approve' } },
  { id: 'attendance', label: 'Attendance & leave', group: 'People', hint: 'Everyone checks in; HR sees all and approves', routes: [], defaults: { marketing: 'edit', hr: 'approve', sales: 'edit', design: 'edit', production: 'edit', accounts: 'edit', user: 'edit' } },
  { id: 'audit', label: 'Audit log', group: 'People', hint: 'Who changed what', routes: ['/audit-logs'], defaults: { hr: 'view', accounts: 'view' } },
  { id: 'settings', label: 'Settings', group: 'People', hint: 'Company settings and integrations', routes: ['/settings'], defaults: { hr: 'view' } },
];

export type AccessMatrix = Partial<Record<ModuleId, Partial<Record<UserRole, AccessLevel>>>>;
export type AccessOverrides = Partial<Record<ModuleId, AccessLevel>>;

export function defaultMatrix(): AccessMatrix {
  const m: AccessMatrix = {};
  for (const mod of MODULES) m[mod.id] = { ...mod.defaults };
  return m;
}

/** A saved table on top of the defaults, per team, so a team or module added
 *  after the table was saved shows (and keeps) its default level. */
export function withDefaults(saved: AccessMatrix | null | undefined): AccessMatrix {
  const m = defaultMatrix();
  for (const mod of MODULES) m[mod.id] = { ...m[mod.id], ...(saved?.[mod.id] ?? {}) };
  return m;
}

/** The level a person has for a module. Admin always has everything. */
export function levelFor(
  module: ModuleId,
  role: UserRole | string | null | undefined,
  matrix: AccessMatrix | null | undefined,
  overrides?: AccessOverrides | null
): AccessLevel {
  if (role === 'admin') return 'approve';
  const own = overrides?.[module];
  const fromTable = matrix?.[module]?.[role as UserRole];
  const fallback = MODULES.find((m) => m.id === module)?.defaults[role as UserRole];
  const base = fromTable ?? fallback ?? 'none';
  // A personal extra only ever adds access.
  return own && RANK[own] > RANK[base] ? own : base;
}

export function atLeast(level: AccessLevel, need: AccessLevel) {
  return RANK[level] >= RANK[need];
}

export function moduleForPath(path: string): ModuleId | undefined {
  const clean = path.split('?')[0].split('#')[0];
  let best: { id: ModuleId; len: number } | undefined;
  for (const m of MODULES) {
    for (const r of m.routes) {
      if ((clean === r || clean.startsWith(r + '/')) && (!best || r.length > best.len)) best = { id: m.id, len: r.length };
    }
  }
  return best?.id;
}

// The current person's table, set once by AccessProvider so plain functions
// such as canAccessRoute can read it without a hook.
let current: { matrix: AccessMatrix | null; overrides: AccessOverrides | null } = { matrix: null, overrides: null };
export function setCurrentAccess(matrix: AccessMatrix | null, overrides: AccessOverrides | null) { current = { matrix, overrides }; }
export function getCurrentAccess() { return current; }
