import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Shared list-filter helpers used by every list page (Invoices, Cash Memos, Proforma, Quotations…).
 * Filters live in the URL, so refresh, the back button and shared links keep the same view.
 *
 * Reserved URL keys:
 *   q      – search text
 *   date   – date preset (see DATE_PRESETS); "custom" uses `from` / `to` (YYYY-MM-DD)
 *   sort   – sort option key
 *   <key>Min / <key>Max – amount range for an "amount" field
 */

export type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'fy' | 'last_fy' | 'custom';

export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'all', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'fy', label: 'This FY' },
  { value: 'last_fy', label: 'Last FY' },
  { value: 'custom', label: 'Custom dates' },
];

export interface SelectFilterField {
  type: 'select';
  key: string;
  label: string;
  /** Shown as "All …" option, e.g. "All payments". */
  allLabel: string;
  options: { value: string; label: string }[];
  /** Inline fields show in the main bar on desktop; the rest go in "More filters". */
  inline?: boolean;
}

export interface AmountFilterField {
  type: 'amount';
  key: string;
  label: string;
}

export type FilterField = SelectFilterField | AmountFilterField;

export interface SortOption {
  value: string;
  label: string;
}

export interface QuickView {
  id: string;
  label: string;
  /** URL params this view sets. Every other filter is cleared when it is applied. */
  params: Record<string, string>;
}

export type FilterValues = Record<string, string>;

/* ---------------- Dates ---------------- */

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

/** Indian financial year (April–March) start year for a date. */
export const fyStartYear = (d: Date) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);

const parseYmd = (s?: string): Date | null => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Turns a preset (or custom from/to) into a [start, end] range. `null` means no date filter. */
export function getDateRange(preset: string | undefined, from?: string, to?: string, now = new Date()): { start: Date; end: Date } | null {
  switch (preset) {
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now) };
    case 'yesterday': {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case 'week': {
      // Week starts on Monday.
      const offset = (now.getDay() + 6) % 7;
      const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
      return { start: mon, end: endOfDay(sun) };
    }
    case 'month':
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
    case 'last_month':
      return { start: new Date(now.getFullYear(), now.getMonth() - 1, 1), end: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)) };
    case 'fy': {
      const y = fyStartYear(now);
      return { start: new Date(y, 3, 1), end: endOfDay(new Date(y + 1, 2, 31)) };
    }
    case 'last_fy': {
      const y = fyStartYear(now) - 1;
      return { start: new Date(y, 3, 1), end: endOfDay(new Date(y + 1, 2, 31)) };
    }
    case 'custom': {
      const s = parseYmd(from);
      const e = parseYmd(to);
      if (!s && !e) return null;
      return { start: s ? startOfDay(s) : new Date(0), end: e ? endOfDay(e) : new Date(8640000000000000) };
    }
    default:
      return null;
  }
}

export const inRange = (d: Date, range: { start: Date; end: Date } | null) => !range || (d >= range.start && d <= range.end);

/** Reads a Firestore Timestamp, Date, ISO string or millis as a Date. */
export function toDate(value: any): Date | null {
  if (!value) return null;
  if (typeof value?.toDate === 'function') return value.toDate();
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === 'object' && typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/** Bill date: the date typed on the bill (custom_date / date), else when it was created. */
export function getBillDate(docData: any): Date | null {
  return toDate(docData?.custom_date) || toDate(docData?.date) || toDate(docData?.created_at);
}

const fmtShort = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

export function describeDate(values: FilterValues): string | null {
  const preset = values.date;
  if (!preset || preset === 'all') return null;
  if (preset === 'custom') {
    const s = parseYmd(values.from);
    const e = parseYmd(values.to);
    if (s && e) return `${fmtShort(s)} – ${fmtShort(e)}`;
    if (s) return `From ${fmtShort(s)}`;
    if (e) return `Up to ${fmtShort(e)}`;
    return null;
  }
  return DATE_PRESETS.find((p) => p.value === preset)?.label || null;
}

/* ---------------- Matching & sorting ---------------- */

export function inAmountRange(amount: number, values: FilterValues, key = 'amount'): boolean {
  const min = parseFloat(values[`${key}Min`]);
  const max = parseFloat(values[`${key}Max`]);
  if (!isNaN(min) && amount < min) return false;
  if (!isNaN(max) && amount > max) return false;
  return true;
}

export const norm = (s: unknown) => String(s ?? '').toLowerCase().trim();

/**
 * Newest-first comparator for bills: newer bill date first; for the same day, the one entered
 * later (created_at) first. This is the default order on every bill list.
 */
export function compareNewestFirst(aDate: Date | null, aCreated: Date | null, bDate: Date | null, bCreated: Date | null): number {
  const dayA = aDate ? startOfDay(aDate).getTime() : 0;
  const dayB = bDate ? startOfDay(bDate).getTime() : 0;
  if (dayA !== dayB) return dayB - dayA;
  return (bCreated?.getTime() || 0) - (aCreated?.getTime() || 0);
}

const numberCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export const compareDocNumbers = (a: string, b: string) => numberCollator.compare(a || '', b || '');

export const BILL_SORT_OPTIONS: SortOption[] = [
  { value: 'date_desc', label: 'Newest first' },
  { value: 'date_asc', label: 'Oldest first' },
  { value: 'number_desc', label: 'Number (high → low)' },
  { value: 'number_asc', label: 'Number (low → high)' },
  { value: 'amount_desc', label: 'Amount (high → low)' },
  { value: 'amount_asc', label: 'Amount (low → high)' },
];

export interface BillSortAccessors<T> {
  date: (row: T) => Date | null;
  created: (row: T) => Date | null;
  number: (row: T) => string;
  amount: (row: T) => number;
}

export function sortBills<T>(rows: T[], sort: string, acc: BillSortAccessors<T>): T[] {
  const out = [...rows];
  switch (sort) {
    case 'date_asc':
      return out.sort((a, b) => -compareNewestFirst(acc.date(a), acc.created(a), acc.date(b), acc.created(b)));
    case 'number_desc':
      return out.sort((a, b) => compareDocNumbers(acc.number(b), acc.number(a)));
    case 'number_asc':
      return out.sort((a, b) => compareDocNumbers(acc.number(a), acc.number(b)));
    case 'amount_desc':
      return out.sort((a, b) => acc.amount(b) - acc.amount(a));
    case 'amount_asc':
      return out.sort((a, b) => acc.amount(a) - acc.amount(b));
    case 'date_desc':
    default:
      return out.sort((a, b) => compareNewestFirst(acc.date(a), acc.created(a), acc.date(b), acc.created(b)));
  }
}

/**
 * Text search for bills. Matches the doc number, customer name/phone and any extra text.
 * When the text matches a doc number, those rows are moved to the top (keeps the chosen order otherwise).
 */
export function searchBills<T>(rows: T[], q: string, getNumber: (row: T) => string, getText: (row: T) => unknown[]): T[] {
  const text = norm(q);
  if (!text) return rows;
  const numberHits: T[] = [];
  const otherHits: T[] = [];
  for (const row of rows) {
    if (norm(getNumber(row)).includes(text)) numberHits.push(row);
    else if (getText(row).some((v) => norm(v).includes(text))) otherHits.push(row);
  }
  return [...numberHits, ...otherHits];
}

/* ---------------- Hook ---------------- */

interface UseListFiltersOptions {
  fields: FilterField[];
  defaultSort: string;
  /** Older links used other names for the search text, e.g. `?customer=`. */
  legacySearchKeys?: string[];
}

export function useListFilters({ fields, defaultSort, legacySearchKeys = [] }: UseListFiltersOptions) {
  const [searchParams, setSearchParams] = useSearchParams();

  const filterKeys = useMemo(() => {
    const keys = ['q', 'date', 'from', 'to', 'sort', ...legacySearchKeys];
    fields.forEach((f) => {
      if (f.type === 'amount') keys.push(`${f.key}Min`, `${f.key}Max`);
      else keys.push(f.key);
    });
    return keys;
  }, [fields, legacySearchKeys]);

  const values: FilterValues = useMemo(() => {
    const v: FilterValues = {};
    filterKeys.forEach((k) => {
      const val = searchParams.get(k);
      if (val !== null && val !== '') v[k] = val;
    });
    if (!v.q) {
      for (const k of legacySearchKeys) {
        if (v[k]) {
          v.q = v[k];
          break;
        }
      }
    }
    legacySearchKeys.forEach((k) => delete v[k]);
    if (!v.sort) v.sort = defaultSort;
    return v;
  }, [searchParams, filterKeys, legacySearchKeys, defaultSort]);

  /** Replaces all filter params with `next` (other URL params are kept). */
  const replaceAll = useCallback(
    (next: FilterValues) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          filterKeys.forEach((k) => p.delete(k));
          Object.entries(next).forEach(([k, val]) => {
            if (val === undefined || val === null || val === '' || val === 'all') return;
            if (k === 'sort' && val === defaultSort) return;
            p.set(k, val);
          });
          return p;
        },
        { replace: true },
      );
    },
    [setSearchParams, filterKeys, defaultSort],
  );

  const setMany = useCallback((patch: FilterValues) => replaceAll({ ...values, ...patch }), [replaceAll, values]);
  const set = useCallback((key: string, value: string) => setMany({ [key]: value }), [setMany]);

  const clearAll = useCallback(() => replaceAll({ sort: values.sort }), [replaceAll, values.sort]);

  /** Number of active filters (search text and sort are not counted). */
  const activeCount = useMemo(() => {
    let n = 0;
    if (describeDate(values)) n++;
    fields.forEach((f) => {
      if (f.type === 'amount') {
        if (values[`${f.key}Min`] || values[`${f.key}Max`]) n++;
      } else if (values[f.key]) n++;
    });
    return n;
  }, [values, fields]);

  const dateRange = useMemo(() => getDateRange(values.date, values.from, values.to), [values.date, values.from, values.to]);

  return { values, set, setMany, replaceAll, clearAll, activeCount, dateRange };
}

export type ListFiltersApi = ReturnType<typeof useListFilters>;

/* ---------------- Saved views (this device only) ---------------- */

export interface SavedView {
  id: string;
  label: string;
  params: Record<string, string>;
}

const savedKey = (pageKey: string) => `billpro.savedViews.${pageKey}`;

export function loadSavedViews(pageKey: string): SavedView[] {
  try {
    const raw = localStorage.getItem(savedKey(pageKey));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function storeSavedViews(pageKey: string, views: SavedView[]) {
  try {
    localStorage.setItem(savedKey(pageKey), JSON.stringify(views));
  } catch {
    /* storage full or blocked: ignore */
  }
}

/** Do the current filters equal a view's params (ignoring sort unless the view sets it)? */
export function isViewActive(view: { params: Record<string, string> }, values: FilterValues, defaultSort: string): boolean {
  const viewSort = view.params.sort || defaultSort;
  if ((values.sort || defaultSort) !== viewSort) return false;
  const current = Object.entries(values).filter(([k]) => k !== 'sort');
  const wanted = Object.entries(view.params).filter(([k]) => k !== 'sort');
  if (current.length !== wanted.length) return false;
  return wanted.every(([k, v]) => values[k] === v);
}
