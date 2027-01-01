import { useEffect, useState, type ReactNode } from 'react';
import { askText } from '../../../lib/askConfirm';
import { createPortal } from 'react-dom';
import { Search, SlidersHorizontal, X, Calendar, ArrowUpDown, Bookmark, Plus } from 'lucide-react';
import {
  DATE_PRESETS,
  describeDate,
  isViewActive,
  loadSavedViews,
  storeSavedViews,
  type FilterField,
  type ListFiltersApi,
  type QuickView,
  type SavedView,
  type SortOption,
} from './listFilters';

interface FilterBarProps {
  /** localStorage key for this page's saved views, e.g. "invoices". */
  pageKey: string;
  filters: ListFiltersApi;
  fields: FilterField[];
  sortOptions: SortOption[];
  defaultSort: string;
  searchPlaceholder: string;
  quickViews?: QuickView[];
  /** e.g. "Showing 12 of 140 · ₹ 1,20,000". */
  summary?: ReactNode;
}

const selectCls =
  'neo-input !py-2 !pr-8 text-sm text-ink cursor-pointer appearance-none bg-no-repeat bg-[length:14px] bg-[right_0.6rem_center]';
const chevron =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23607C7B' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

function Select({ value, onChange, children, label, className = '!pl-3' }: { value: string; onChange: (v: string) => void; children: ReactNode; label: string; className?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${selectCls} ${className}`} style={{ backgroundImage: chevron }}>
      {children}
    </select>
  );
}

export default function FilterBar({ pageKey, filters, fields, sortOptions, defaultSort, searchPlaceholder, quickViews = [], summary }: FilterBarProps) {
  const { values, set, setMany, replaceAll, clearAll, activeCount } = filters;
  const [moreOpen, setMoreOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => loadSavedViews(pageKey));

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheetOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  const inlineFields = fields.filter((f) => f.type === 'select' && f.inline);
  const moreFields = fields.filter((f) => !(f.type === 'select' && f.inline));
  const moreActive = moreFields.filter((f) => (f.type === 'amount' ? values[`${f.key}Min`] || values[`${f.key}Max`] : values[f.key])).length;

  /* ---- Active chips ---- */
  const chips: { key: string; label: string; clear: () => void }[] = [];
  const dateLabel = describeDate(values);
  if (dateLabel) chips.push({ key: 'date', label: dateLabel, clear: () => setMany({ date: '', from: '', to: '' }) });
  fields.forEach((f) => {
    if (f.type === 'select') {
      const v = values[f.key];
      if (!v) return;
      const opt = f.options.find((o) => o.value === v);
      chips.push({ key: f.key, label: `${f.label}: ${opt?.label || v}`, clear: () => set(f.key, '') });
    } else {
      const min = values[`${f.key}Min`];
      const max = values[`${f.key}Max`];
      if (!min && !max) return;
      const fmt = (n: string) => `₹${Number(n).toLocaleString('en-IN')}`;
      const label = min && max ? `${fmt(min)} – ${fmt(max)}` : min ? `≥ ${fmt(min)}` : `≤ ${fmt(max)}`;
      chips.push({ key: f.key, label: `${f.label} ${label}`, clear: () => setMany({ [`${f.key}Min`]: '', [`${f.key}Max`]: '' }) });
    }
  });
  if (values.q) chips.unshift({ key: 'q', label: `“${values.q}”`, clear: () => set('q', '') });

  const hasAnything = chips.length > 0;

  /* ---- Saved views ---- */
  const saveCurrentView = async () => {
    const name = await askText({ title: 'Name this view', body: 'Saved on this device.', placeholder: 'e.g. My open leads', required: true });
    if (!name || !name.trim()) return;
    const params = { ...values };
    if (params.sort === defaultSort) delete params.sort;
    const next = [...savedViews, { id: `${Date.now()}`, label: name.trim().slice(0, 40), params }];
    setSavedViews(next);
    storeSavedViews(pageKey, next);
  };
  const removeSavedView = (id: string) => {
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    storeSavedViews(pageKey, next);
  };
  const applyView = (view: { params: Record<string, string> }) => {
    if (isViewActive(view, values, defaultSort)) replaceAll({ sort: values.sort });
    else replaceAll({ ...view.params });
  };

  /* ---- Field renderers ---- */
  const renderDate = (stack = false) => (
    <div className={`flex ${stack ? 'flex-col' : 'flex-wrap items-center'} gap-2`}>
      <div className="relative">
        <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary pointer-events-none" />
        <Select
          label="Date"
          value={values.date || 'all'}
          onChange={(v) => setMany(v === 'custom' ? { date: v } : { date: v, from: '', to: '' })}
          className={`!pl-9 ${stack ? 'w-full' : ''}`}
        >
          {DATE_PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
      </div>
      {values.date === 'custom' && (
        <div className="flex items-center gap-2">
          <input type="date" aria-label="From date" className="neo-input !py-2 text-sm flex-1 min-w-0" value={values.from || ''} max={values.to || undefined} onChange={(e) => set('from', e.target.value)} />
          <span className="text-secondary text-sm">to</span>
          <input type="date" aria-label="To date" className="neo-input !py-2 text-sm flex-1 min-w-0" value={values.to || ''} min={values.from || undefined} onChange={(e) => set('to', e.target.value)} />
        </div>
      )}
    </div>
  );

  const renderField = (f: FilterField, full = false) => {
    if (f.type === 'select') {
      return (
        <Select key={f.key} label={f.label} value={values[f.key] || 'all'} onChange={(v) => set(f.key, v)} className={`!pl-3 ${full ? 'w-full' : ''}`}>
          <option value="all">{f.allLabel}</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      );
    }
    return (
      <div key={f.key} className="flex items-center gap-2">
        <span className="text-xs font-semibold text-secondary whitespace-nowrap">{f.label} ₹</span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          placeholder="Min"
          aria-label={`${f.label} minimum`}
          className="neo-input !py-2 text-sm w-full min-w-0"
          value={values[`${f.key}Min`] || ''}
          onChange={(e) => set(`${f.key}Min`, e.target.value)}
        />
        <span className="text-secondary text-sm">–</span>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          placeholder="Max"
          aria-label={`${f.label} maximum`}
          className="neo-input !py-2 text-sm w-full min-w-0"
          value={values[`${f.key}Max`] || ''}
          onChange={(e) => set(`${f.key}Max`, e.target.value)}
        />
      </div>
    );
  };

  const renderSort = (full = false) => (
    <div className="relative">
      <ArrowUpDown size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary pointer-events-none" />
      <Select label="Sort" value={values.sort || defaultSort} onChange={(v) => set('sort', v)} className={`!pl-9 ${full ? 'w-full' : ''}`}>
        {sortOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );

  const searchBox = (
    <div className="relative flex-1 min-w-0 md:min-w-[240px]">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary pointer-events-none" size={18} />
      <input
        type="search"
        placeholder={searchPlaceholder}
        aria-label="Search"
        className="neo-input w-full !pl-10 !pr-9"
        value={values.q || ''}
        onChange={(e) => set('q', e.target.value)}
      />
      {values.q && (
        <button type="button" aria-label="Clear search" onClick={() => set('q', '')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-secondary hover:text-ink">
          <X size={15} />
        </button>
      )}
    </div>
  );

  const viewChip = (view: QuickView | SavedView, removable: boolean) => {
    const active = isViewActive(view, values, defaultSort);
    return (
      <span key={view.id} className="inline-flex shrink-0">
        <button
          type="button"
          aria-pressed={active}
          onClick={() => applyView(view)}
          className={`h-8 rounded-full px-3.5 text-[12px] font-bold whitespace-nowrap transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${
            active ? 'bg-primary text-white shadow-card' : 'bg-paper text-ink/75 shadow-card hover:text-ink'
          } ${removable ? 'rounded-r-none pr-2.5' : ''}`}
        >
          {removable && <Bookmark size={11} className="inline -mt-0.5 mr-1" />}
          {view.label}
        </button>
        {removable && (
          <button
            type="button"
            aria-label={`Delete saved view ${view.label}`}
            onClick={() => removeSavedView(view.id)}
            className={`h-8 rounded-r-full pl-1 pr-2.5 shadow-card ${active ? 'bg-primary text-white/80 hover:text-white' : 'bg-paper text-secondary hover:text-error'}`}
          >
            <X size={12} />
          </button>
        )}
      </span>
    );
  };

  return (
    <div className="neo-card p-4 space-y-3">
      {/* Desktop / tablet */}
      <div className="hidden md:flex flex-wrap items-center gap-3">
        {searchBox}
        {renderDate()}
        {inlineFields.map((f) => renderField(f))}
        {moreFields.length > 0 && (
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
            className={`neo-btn !py-2 !px-3 text-sm flex items-center gap-2 ${moreActive ? 'text-primary-dark font-bold' : 'text-secondary'}`}
          >
            <SlidersHorizontal size={15} />
            More{moreActive ? ` (${moreActive})` : ''}
          </button>
        )}
        {renderSort()}
      </div>
      {moreOpen && moreFields.length > 0 && (
        <div className="hidden md:grid grid-cols-2 lg:grid-cols-3 gap-3 pt-1">{moreFields.map((f) => renderField(f, true))}</div>
      )}

      {/* Phone */}
      <div className="flex md:hidden items-center gap-2">
        {searchBox}
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className={`neo-btn !py-2.5 !px-3 text-sm flex items-center gap-1.5 shrink-0 ${activeCount ? 'text-primary-dark font-bold' : 'text-secondary'}`}
        >
          <SlidersHorizontal size={16} />
          Filters{activeCount ? ` (${activeCount})` : ''}
        </button>
      </div>

      {/* Quick + saved views */}
      {(quickViews.length > 0 || savedViews.length > 0 || hasAnything) && (
        <div className="flex items-center gap-2 overflow-x-auto md:flex-wrap -mx-1 px-1 pb-1 md:pb-0 [scrollbar-width:none]">
          {quickViews.map((v) => viewChip(v, false))}
          {savedViews.map((v) => viewChip(v, true))}
          {hasAnything && (
            <button
              type="button"
              onClick={saveCurrentView}
              className="h-8 shrink-0 rounded-full px-3 text-[12px] font-bold text-primary-dark whitespace-nowrap hover:bg-primary/10 inline-flex items-center gap-1"
              title="Save these filters as a quick view on this device"
            >
              <Plus size={13} /> Save view
            </button>
          )}
        </div>
      )}

      {/* Active filter chips + summary */}
      {(hasAnything || summary) && (
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          {chips.map((c) => (
            <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary-dark font-semibold pl-3 pr-1 h-7">
              {c.label}
              <button type="button" aria-label={`Remove ${c.label}`} onClick={c.clear} className="p-1 rounded-full hover:bg-primary/15">
                <X size={12} />
              </button>
            </span>
          ))}
          {hasAnything && (
            <button type="button" onClick={() => clearAll()} className="h-7 px-2 font-bold text-error/90 hover:text-error">
              Clear all
            </button>
          )}
          {summary && <span className="ml-auto text-secondary font-semibold">{summary}</span>}
        </div>
      )}

      {/* Phone bottom sheet */}
      {sheetOpen && createPortal(
        <div className="md:hidden fixed inset-0 z-[1000] flex items-end" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setSheetOpen(false)} />
          <div className="relative w-full max-h-[85vh] overflow-y-auto rounded-t-2xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 shadow-card">
            <div className="mx-auto h-1 w-10 rounded-full bg-shadow-dark" />
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Filters</h2>
              <button type="button" aria-label="Close filters" onClick={() => setSheetOpen(false)} className="p-2 rounded-full text-secondary hover:text-ink">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-secondary">Date</span>
              {renderDate(true)}
            </div>
            {fields.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <span className="text-xs font-bold uppercase tracking-wide text-secondary">{f.label}</span>
                {renderField(f, true)}
              </div>
            ))}
            <div className="space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-secondary">Sort</span>
              {renderSort(true)}
            </div>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => clearAll()} className="neo-btn flex-1 justify-center">
                Clear all
              </button>
              <button type="button" onClick={() => setSheetOpen(false)} className="neo-btn-primary flex-1 justify-center">
                Show results
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
