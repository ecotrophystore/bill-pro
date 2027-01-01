// HR / admin: a person's work type and salary details, with the change history.
// Salary is visible only to HR, admin and the person themself.
import React, { useEffect, useState } from 'react';
import { History, Loader2, Lock, X } from 'lucide-react';
import {
  WEEKDAYS, WEEKDAY_LABEL, WORK_TYPES, WORK_TYPE_LABEL, FIELD_LABEL, emptyPay, fieldsFor, maskAccount, monthlyNet, payChanges, payProblems,
  type PayRecord, type WorkType,
} from '../../utils/pay';
import { savePay, watchPay, watchPayHistory, type PayHistoryEntry } from '../../services/payService';

const input = 'h-10 w-full rounded-input bg-surface px-3 text-sm text-ink';
const num = (v: string) => (v === '' ? 0 : Number(v.replace(/[^0-9.]/g, '')) || 0);
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-secondary">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-0.5 block text-[11px] text-secondary">{hint}</span>}
    </label>
  );
}

export function PayDialog({ person, current, history, onSave, onClose }: {
  person: { id: string; name: string; email?: string };
  current: PayRecord | null | undefined; // undefined = still loading
  history: PayHistoryEntry[];
  onSave: (next: PayRecord, reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [p, setP] = useState<PayRecord>(current ?? emptyPay());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAccount, setShowAccount] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (patch: Partial<PayRecord>) => setP((x) => ({ ...x, ...patch }));
  const fields = new Set(fieldsFor(p.work_type));
  const problems = payProblems(p);
  const changes = payChanges(current ?? null, p);
  const needsReason = !!current && changes.length > 0;
  const canSave = changes.length > 0 && problems.length === 0 && (!needsReason || reason.trim().length >= 3) && !saving;

  async function save() {
    setSaving(true); setError(null);
    try { await onSave(p, reason || (current ? '' : 'First record')); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Work and pay for ${person.name}`} onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-card bg-paper shadow-card sm:rounded-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-black/[0.06] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink [overflow-wrap:anywhere]">{person.name}</h2>
            <p className="flex items-center gap-1.5 text-xs text-secondary"><Lock size={12} /> Work and pay — only HR, admin and {person.name.split(' ')[0]} can see this</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-btn p-2 text-secondary hover:bg-surface hover:text-ink" aria-label="Close"><X size={18} /></button>
        </div>

        {current === undefined ? (
          <p className="flex items-center gap-2 p-6 text-sm text-secondary"><Loader2 size={16} className="animate-spin" /> Loading…</p>
        ) : (
          <div className="space-y-5 overflow-y-auto px-5 py-4">
            <div>
              <p className="text-xs font-semibold text-secondary">Work type</p>
              <div className="mt-1.5 flex gap-1 rounded-btn bg-surface p-1" role="radiogroup">
                {WORK_TYPES.map((t: WorkType) => (
                  <button key={t} type="button" role="radio" aria-checked={p.work_type === t} onClick={() => set({ work_type: t })}
                    className={`h-9 flex-1 rounded-btn text-sm font-semibold transition-colors ${p.work_type === t ? 'bg-ink text-white' : 'text-secondary hover:text-ink'}`}>
                    {WORK_TYPE_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>

            {p.work_type === 'full_time' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Monthly fixed pay"><input className={`${input} tabular-nums`} inputMode="decimal" value={p.monthly_fixed || ''} onChange={(e) => set({ monthly_fixed: num(e.target.value) })} placeholder="₹" /></Field>
                <Field label="Variable / incentive (up to, per month)"><input className={`${input} tabular-nums`} inputMode="decimal" value={p.monthly_variable || ''} onChange={(e) => set({ monthly_variable: num(e.target.value) })} placeholder="₹ (optional)" /></Field>
                <Field label="Leave days per year"><input className={`${input} tabular-nums`} inputMode="numeric" value={p.leave_days_per_year} onChange={(e) => set({ leave_days_per_year: num(e.target.value) })} /></Field>
              </div>
            )}
            {p.work_type === 'part_time' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Paid by">
                  <select className={input} value={p.rate_type} onChange={(e) => set({ rate_type: e.target.value as PayRecord['rate_type'] })}><option value="hourly">Hour</option><option value="daily">Day</option></select>
                </Field>
                <Field label={p.rate_type === 'hourly' ? 'Rate per hour' : 'Rate per day'} hint="Hours and days come from attendance check-in and check-out.">
                  <input className={`${input} tabular-nums`} inputMode="decimal" value={p.rate || ''} onChange={(e) => set({ rate: num(e.target.value) })} placeholder="₹" />
                </Field>
              </div>
            )}
            {p.work_type === 'contract' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contract start"><input type="date" className={input} value={p.contract_start} onChange={(e) => set({ contract_start: e.target.value })} /></Field>
                <Field label="Contract end" hint="HR gets a reminder 15 days before."><input type="date" className={input} value={p.contract_end} onChange={(e) => set({ contract_end: e.target.value })} /></Field>
                <Field label="Rate"><input className={`${input} tabular-nums`} inputMode="decimal" value={p.contract_rate || ''} onChange={(e) => set({ contract_rate: num(e.target.value) })} placeholder="₹" /></Field>
                <Field label="Per">
                  <select className={input} value={p.contract_rate_per} onChange={(e) => set({ contract_rate_per: e.target.value as PayRecord['contract_rate_per'] })}><option value="month">Month</option><option value="job">Job</option><option value="piece">Piece</option></select>
                </Field>
              </div>
            )}

            {fields.has('weekly_off') && (
              <div>
                <p className="text-xs font-semibold text-secondary">Weekly off</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d) => {
                    const on = p.weekly_off.includes(d);
                    return (
                      <button key={d} type="button" aria-pressed={on} onClick={() => set({ weekly_off: on ? p.weekly_off.filter((x) => x !== d) : [...p.weekly_off, d] })}
                        className={`h-9 w-12 rounded-btn text-xs font-semibold transition-colors ${on ? 'bg-ink text-white' : 'bg-surface text-secondary hover:text-ink'}`}>{WEEKDAY_LABEL[d]}</button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold text-secondary">Monthly deductions <span className="font-normal">(as applicable)</span></p>
              <div className="mt-1.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(['pf', 'esi', 'tds', 'other_deduction'] as const).map((k) => (
                  <Field key={k} label={FIELD_LABEL[k]}><input className={`${input} tabular-nums`} inputMode="decimal" value={p[k] || ''} onChange={(e) => set({ [k]: num(e.target.value) } as Partial<PayRecord>)} placeholder="₹0" /></Field>
                ))}
              </div>
              {p.work_type === 'full_time' && p.monthly_fixed > 0 && (
                <p className="mt-2 text-sm text-ink tabular-nums">Take-home for a full month: <b>{inr(monthlyNet(p))}</b>{p.monthly_variable > 0 && <span className="text-secondary"> + variable up to {inr(p.monthly_variable)}</span>}</p>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold text-secondary">Salary bank account</p>
              <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
                <Field label="Account name"><input className={input} value={p.account_name} onChange={(e) => set({ account_name: e.target.value })} autoComplete="off" /></Field>
                <Field label="Bank"><input className={input} value={p.bank_name} onChange={(e) => set({ bank_name: e.target.value })} autoComplete="off" /></Field>
                <Field label="Account number">
                  <input className={`${input} tabular-nums`} inputMode="numeric" autoComplete="off" value={showAccount ? p.account_number : maskAccount(p.account_number)}
                    onFocus={() => setShowAccount(true)} onBlur={() => setShowAccount(false)} onChange={(e) => set({ account_number: e.target.value.replace(/[^0-9 ]/g, '') })} />
                </Field>
                <Field label="IFSC"><input className={`${input} uppercase`} value={p.ifsc} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} autoComplete="off" placeholder="SBIN0001234" /></Field>
              </div>
            </div>

            <Field label="Note (optional)"><input className={input} value={p.note} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. probation till March" /></Field>

            {history.length > 0 && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-secondary"><History size={13} /> Changes</p>
                <ol className="mt-1.5 space-y-2">
                  {history.map((h) => (
                    <li key={h.id} className="rounded-input bg-surface p-2.5 text-xs">
                      <p className="text-secondary">{h.at?.toMillis ? new Date(h.at.toMillis()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Just now'} · {h.by_name}{h.reason ? ` · “${h.reason}”` : ''}</p>
                      <ul className="mt-1 space-y-0.5 text-ink">
                        {h.changes.map((c, i) => <li key={i} className="[overflow-wrap:anywhere]">{FIELD_LABEL[c.field] ?? c.field}: <span className="text-secondary">{c.from}</span> → <b className="font-semibold">{c.to}</b></li>)}
                      </ul>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {current !== undefined && (
          <div className="space-y-2 border-t border-black/[0.06] px-5 py-3">
            {problems.length > 0 && changes.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-xs text-error">{problems.map((m) => <li key={m}>{m}</li>)}</ul>}
            {needsReason && (
              <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for this change (kept in history), e.g. yearly raise" />
            )}
            {error && <p className="text-xs text-error">{error}</p>}
            <div className="flex items-center justify-end gap-2">
              <span className="mr-auto text-xs text-secondary">{changes.length ? `${changes.length} change${changes.length > 1 ? 's' : ''}` : 'No changes'}</span>
              <button type="button" onClick={onClose} className="h-10 rounded-btn px-4 text-sm font-semibold text-secondary hover:text-ink">Cancel</button>
              <button type="button" disabled={!canSave} onClick={save} className="inline-flex h-10 items-center gap-2 rounded-btn bg-primary px-5 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40">
                {saving && <Loader2 size={16} className="animate-spin" />} Save
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Loads the person's record and history live, then shows the dialog. */
export function PayDialogLive({ person, by, onClose }: { person: { id: string; name: string; email?: string }; by: { uid: string; name: string }; onClose: () => void }) {
  const [current, setCurrent] = useState<PayRecord | null | undefined>(undefined);
  const [history, setHistory] = useState<PayHistoryEntry[]>([]);
  useEffect(() => watchPay(person.id, setCurrent), [person.id]);
  useEffect(() => watchPayHistory(person.id, setHistory), [person.id]);
  return (
    <PayDialog
      key={current === undefined ? 'loading' : 'ready'}
      person={person} current={current} history={history} onClose={onClose}
      onSave={async (next, reason) => { await savePay(person.id, current ?? null, next, reason, by); }}
    />
  );
}
