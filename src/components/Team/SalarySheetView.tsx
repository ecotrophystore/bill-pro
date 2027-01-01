// The monthly salary sheet screen. Data comes in as props so the live page and
// the dev preview share it. Bill Pro never pays anyone: HR downloads the bank
// file and pays from the bank.
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, Lock, RefreshCw, Unlock } from 'lucide-react';
import { WORK_TYPE_LABEL } from '../../utils/pay';
import { applyInputs, bankCsv, sheetCsv, sheetTotals, type SheetInputs, type SheetRow } from '../../utils/salarySheet';
import type { SalarySheetDoc } from '../../services/salarySheetService';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v.replace(/[^0-9.]/g, '')) || 0));
const cellInput = 'h-8 w-24 rounded-input bg-surface px-2 text-right text-sm tabular-nums text-ink disabled:bg-transparent disabled:text-secondary';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SalarySheetView({
  month, onMonth, saved, live, loading, me, isAdmin, onRefresh, onSave, onApprove, onReopen,
}: {
  month: string;
  onMonth: (m: string) => void;
  saved: SalarySheetDoc | null | undefined;           // undefined = loading
  live: { rows: SheetRow[]; missing: string[] } | null; // freshly built from attendance
  loading: boolean;
  me: string;
  isAdmin: boolean;
  onRefresh: (inputs: Record<string, SheetInputs>) => void;
  onSave: (rows: SheetRow[]) => Promise<void>;
  onApprove: (rows: SheetRow[]) => Promise<void>;
  onReopen: () => Promise<void>;
}) {
  const approved = saved?.status === 'approved';
  // Edits on top of whatever is showing (saved sheet or a fresh build).
  const [edits, setEdits] = useState<Record<string, SheetInputs>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const baseRows = useMemo(() => live?.rows ?? saved?.rows ?? [], [live, saved]);
  const rows = useMemo(() => baseRows.map((r) => (edits[r.uid] ? applyInputs(r, edits[r.uid]) : r)), [baseRows, edits]);
  const totals = sheetTotals(rows);
  const warnCount = rows.filter((r) => r.warnings.length).length;
  const dirty = Object.keys(edits).length > 0 || (!!live && !approved);

  const setInput = (r: SheetRow, patch: Partial<SheetInputs>) => setEdits((e) => ({ ...e, [r.uid]: { ...(e[r.uid] ?? r.inputs), ...patch } }));

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setError(null);
    try { await fn(); setEdits({}); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(null); setConfirming(false); }
  }

  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-secondary">Salary sheet</p>
          <h1 className="text-2xl font-bold text-ink">{monthLabel}</h1>
          <p className="text-sm text-secondary">From attendance, leave and each person's pay. Bill Pro never pays anyone; download the bank file and pay from the bank.</p>
        </div>
        <label className="flex items-center gap-2 text-sm text-secondary">
          Month
          <input type="month" value={month} onChange={(e) => { setEdits({}); onMonth(e.target.value); }} className="h-10 rounded-input bg-paper px-3 text-sm text-ink shadow-card" />
        </label>
      </header>

      <section className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-card bg-paper px-5 py-4 shadow-card">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">Total to pay</p>
          <p className="text-3xl font-bold tabular-nums text-ink">{inr(totals.net)}</p>
        </div>
        <div className="text-sm tabular-nums text-secondary">
          <p>Gross {inr(totals.gross)} · Deductions {inr(totals.deductions)}</p>
          <p>{rows.length} {rows.length === 1 ? 'person' : 'people'}{warnCount ? <span className="text-error"> · {warnCount} to check</span> : null}</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {approved ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary-dark">
              <Lock size={13} /> Approved{saved?.approved_by_name ? ` by ${saved.approved_by_name}` : ''}
            </span>
          ) : saved ? (
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-secondary">Draft saved{saved.prepared_by_name ? ` by ${saved.prepared_by_name}` : ''}</span>
          ) : (
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-secondary">Not saved yet</span>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {!approved && (
          <button type="button" disabled={loading || !!busy} onClick={() => { setEdits({}); onRefresh(Object.fromEntries(rows.map((r) => [r.uid, r.inputs]))); }}
            className="inline-flex h-10 items-center gap-2 rounded-btn bg-paper px-4 text-sm font-semibold text-ink shadow-card active:scale-[0.97] disabled:opacity-40">
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} {saved || live ? 'Refresh from attendance' : 'Build from attendance'}
          </button>
        )}
        {!approved && rows.length > 0 && (
          <button type="button" disabled={!dirty || !!busy} onClick={() => run('save', () => onSave(rows))}
            className="inline-flex h-10 items-center gap-2 rounded-btn bg-paper px-4 text-sm font-semibold text-ink shadow-card active:scale-[0.97] disabled:opacity-40">
            {busy === 'save' && <Loader2 size={15} className="animate-spin" />} Save draft
          </button>
        )}
        {!approved && rows.length > 0 && (
          confirming ? (
            <span className="inline-flex flex-wrap items-center gap-2 rounded-btn bg-paper px-3 py-1.5 text-sm shadow-card">
              Approve {inr(totals.net)} for {rows.length} {rows.length === 1 ? 'person' : 'people'}? It locks the sheet.
              <button type="button" onClick={() => run('approve', () => onApprove(rows))} className="h-8 rounded-btn bg-primary px-3 font-semibold text-white">{busy === 'approve' ? <Loader2 size={14} className="animate-spin" /> : 'Approve'}</button>
              <button type="button" onClick={() => setConfirming(false)} className="h-8 px-2 text-secondary">Cancel</button>
            </span>
          ) : (
            <button type="button" disabled={!!busy} onClick={() => setConfirming(true)}
              className="inline-flex h-10 items-center gap-2 rounded-btn bg-primary px-4 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40">
              <CheckCircle2 size={15} /> Approve sheet
            </button>
          )
        )}
        {approved && isAdmin && (
          <button type="button" disabled={!!busy} onClick={() => run('reopen', onReopen)} className="inline-flex h-10 items-center gap-2 rounded-btn bg-paper px-4 text-sm font-semibold text-ink shadow-card">
            <Unlock size={15} /> Reopen to correct
          </button>
        )}
        <span className="ml-auto flex flex-wrap gap-2">
          {rows.length > 0 && (
            <button type="button" onClick={() => download(`salary-sheet-${month}.csv`, sheetCsv(rows))} className="inline-flex h-10 items-center gap-2 rounded-btn px-3 text-sm font-semibold text-secondary hover:text-ink">
              <Download size={15} /> Full sheet
            </button>
          )}
          {rows.length > 0 && (
            <button type="button" disabled={!approved} title={approved ? '' : 'Approve the sheet first'} onClick={() => download(`bank-transfer-${month}.csv`, bankCsv(rows))}
              className="inline-flex h-10 items-center gap-2 rounded-btn px-3 text-sm font-semibold text-primary-dark hover:text-ink disabled:text-secondary disabled:opacity-50">
              <Download size={15} /> Bank file
            </button>
          )}
        </span>
      </div>
      {error && <p className="text-sm text-error">{error}</p>}
      {live && live.missing.length > 0 && (
        <p className="rounded-input bg-surface px-3 py-2 text-sm text-secondary">
          Not on the sheet (no pay details yet): <span className="text-ink">{live.missing.join(', ')}</span>. Add them in Team &amp; Roles → Work &amp; pay.
        </p>
      )}

      {saved === undefined ? (
        <p className="flex items-center gap-2 text-sm text-secondary"><Loader2 size={15} className="animate-spin" /> Loading…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-card bg-paper px-5 py-10 text-center shadow-card">
          <p className="font-semibold text-ink">No sheet for {monthLabel} yet</p>
          <p className="mt-1 text-sm text-secondary">Press <b>Build from attendance</b> to work out everyone's pay for the month.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-card bg-paper shadow-card">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-black/[0.06] text-left text-[11px] font-semibold uppercase tracking-wide text-secondary">
                <th className="sticky left-0 z-10 bg-paper px-3 py-3 sm:px-4">Person</th>
                <th className="px-2 py-3 text-right">Present</th>
                <th className="px-2 py-3 text-right">Leave</th>
                <th className="px-2 py-3 text-right" title="Loss-of-pay days: absent, unpaid leave, half days">Loss of pay</th>
                <th className="px-2 py-3 text-right">Base</th>
                <th className="px-2 py-3 text-right">Incentive</th>
                <th className="px-2 py-3 text-right">Other +</th>
                <th className="px-2 py-3 text-right">Advance / other −</th>
                <th className="px-2 py-3 text-right">Deductions</th>
                <th className="px-4 py-3 text-right">Net</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const locked = approved || (r.uid === me && !isAdmin);
                const qtyNeeded = !!r.piece;
                return (
                  <React.Fragment key={r.uid}>
                    <tr className="border-t border-black/[0.04] align-top">
                      <td className="sticky left-0 z-10 w-[140px] max-w-[140px] bg-paper px-3 py-3 sm:w-auto sm:max-w-[220px] sm:px-4">
                        <p className="font-semibold text-ink [overflow-wrap:anywhere]">{r.name}</p>
                        <p className="text-xs text-secondary">{WORK_TYPE_LABEL[r.work_type]}{r.uid === me && !isAdmin ? ' · admin sets your own' : ''}</p>
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums text-ink">
                        {r.counts.present}{r.counts.half ? <span className="text-secondary"> +{r.counts.half}½</span> : null}
                        {r.counts.late > 0 && <p className="text-xs text-secondary">{r.counts.late} late</p>}
                        {r.work_type === 'part_time' && <p className="text-xs text-secondary">{r.counts.hours} h</p>}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums text-ink">
                        {r.counts.paidLeave || '—'}{r.counts.unpaidLeave ? <p className="text-xs text-secondary">{r.counts.unpaidLeave} unpaid</p> : null}
                      </td>
                      <td className={`px-2 py-3 text-right tabular-nums ${r.lopDays ? 'text-error' : 'text-secondary'}`}>{r.work_type === 'full_time' ? r.lopDays || '—' : '—'}</td>
                      <td className="px-2 py-3 text-right tabular-nums text-ink">
                        {inr(r.base)}
                        <p className="ml-auto max-w-[180px] text-[11px] leading-tight text-secondary">{r.basis}</p>
                        {qtyNeeded && (
                          <input aria-label={`Quantity for ${r.name}`} className={`${cellInput} mt-1`} disabled={locked} inputMode="numeric" placeholder="Qty"
                            value={r.inputs.quantity || ''} onChange={(e) => setInput(r, { quantity: num(e.target.value) })} />
                        )}
                      </td>
                      <td className="px-2 py-3 text-right"><input aria-label={`Incentive for ${r.name}`} className={cellInput} disabled={locked} inputMode="decimal" placeholder="₹0" value={r.inputs.incentive || ''} onChange={(e) => setInput(r, { incentive: num(e.target.value) })} /></td>
                      <td className="px-2 py-3 text-right"><input aria-label={`Other addition for ${r.name}`} className={cellInput} disabled={locked} inputMode="decimal" placeholder="₹0" value={r.inputs.addition || ''} onChange={(e) => setInput(r, { addition: num(e.target.value) })} /></td>
                      <td className="px-2 py-3 text-right"><input aria-label={`Advance or other deduction for ${r.name}`} className={cellInput} disabled={locked} inputMode="decimal" placeholder="₹0" value={r.inputs.extraDeduction || ''} onChange={(e) => setInput(r, { extraDeduction: num(e.target.value) })} /></td>
                      <td className="px-2 py-3 text-right tabular-nums text-secondary" title={`PF ${inr(r.pf)} · ESI ${inr(r.esi)} · TDS ${inr(r.tds)} · other ${inr(r.otherDeduction)} · extra ${inr(r.inputs.extraDeduction)}`}>{inr(r.deductions)}</td>
                      <td className="px-4 py-3 text-right text-base font-semibold tabular-nums text-ink">{inr(r.net)}</td>
                    </tr>
                    {(r.warnings.length > 0 || !locked || r.inputs.note) && (
                      <tr>
                        <td colSpan={10} className="px-4 pb-3">
                          <div className="sticky left-4 flex max-w-[calc(100vw-4rem)] flex-wrap items-center gap-x-4 gap-y-1.5 sm:max-w-none">
                            {r.warnings.map((w) => <span key={w} className="inline-flex items-center gap-1 text-xs text-error"><AlertTriangle size={12} className="shrink-0" /> {w}</span>)}
                            {locked ? (r.inputs.note ? <span className="text-xs text-secondary">Note: {r.inputs.note}</span> : null) : (
                              <input aria-label={`Note for ${r.name}`} className="ml-auto h-8 w-full max-w-xs rounded-input bg-surface px-2 text-xs text-ink" placeholder="Note (e.g. Diwali bonus, advance of ₹2,000)"
                                value={r.inputs.note} onChange={(e) => setInput(r, { note: e.target.value })} />
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
