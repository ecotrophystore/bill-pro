import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { askText } from '../lib/askConfirm';
import { Plus, Loader2, Link2, Trash2, X, AlertCircle, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Customer } from '../types';
import FilterBar from '../components/Shared/filters/FilterBar';
import { BILL_SORT_OPTIONS, useListFilters, type FilterField, type QuickView } from '../components/Shared/filters/listFilters';
import { applyBillFilters, formatINR } from '../components/Shared/filters/billFilters';
import { getDocAmount } from '../utils/dashboardMetrics';
import {
  PAYMENT_METHODS,
  RECEIPT_COLLECTIONS,
  RECEIPT_DOC_LABELS,
  normalizeReceipt,
  type Receipt,
  type ReceiptDocType,
} from '../utils/receipts';
import { applyReceipt, recordReceipt, remainingFor, voidReceipt } from '../services/receiptService';
import { notify } from '../lib/notify';

type BillType = Exclude<ReceiptDocType, 'none'>;

const LINK_FIELD: FilterField = {
  type: 'select',
  key: 'link',
  label: 'Linked to',
  allLabel: 'Any document',
  inline: true,
  options: [
    { value: 'none', label: 'Unallocated (no bill yet)' },
    { value: 'quotation', label: 'Quotation (advance)' },
    { value: 'proforma_invoice', label: 'Proforma' },
    { value: 'invoice', label: 'Invoice' },
    { value: 'cash_memo', label: 'Cash memo' },
  ],
};
const METHOD_FIELD: FilterField = {
  type: 'select',
  key: 'method',
  label: 'Method',
  allLabel: 'Any method',
  options: PAYMENT_METHODS.map((m) => ({ value: m, label: m })),
};
const STATUS_FIELD: FilterField = {
  type: 'select',
  key: 'st',
  label: 'Status',
  allLabel: 'Active only',
  options: [
    { value: 'voided', label: 'Voided' },
    { value: 'any', label: 'Active and voided' },
  ],
};
const AMOUNT_FIELD: FilterField = { type: 'amount', key: 'amount', label: 'Amount' };
const FIELDS: FilterField[] = [LINK_FIELD, METHOD_FIELD, STATUS_FIELD, AMOUNT_FIELD];
const QUICK_VIEWS: QuickView[] = [
  { id: 'today', label: 'Today', params: { date: 'today' } },
  { id: 'month', label: 'This month', params: { date: 'month' } },
  { id: 'unallocated', label: 'Unallocated', params: { link: 'none' } },
  { id: 'advances', label: 'Quotation advances', params: { link: 'quotation' } },
];

const ROUTES: Record<BillType, string> = {
  invoice: '/invoices',
  cash_memo: '/cash-memos',
  proforma_invoice: '/proforma-invoices',
  quotation: '/quotations',
};

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const showDate = (r: Receipt) => (r.date ? r.date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** Money received: every receipt, whatever it is linked to. */
export default function PaymentsReceived() {
  const navigate = useNavigate();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [showRecord, setShowRecord] = useState(false);
  const [applying, setApplying] = useState<Receipt | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filters = useListFilters({ fields: FIELDS, defaultSort: 'date_desc' });
  const { values, dateRange } = filters;

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      collection(db, 'payments'),
      (snap) => {
        setReceipts(snap.docs.map((d) => normalizeReceipt({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        console.error('Payments load failed:', err);
        setLoading(false);
      },
    );
    getDocs(collection(db, 'customers'))
      .then((s) => setCustomers(s.docs.map((d) => ({ id: d.id, ...d.data() } as Customer))))
      .catch((e) => console.warn('Customers load failed:', e));
    return () => unsub();
  }, []);

  const customerName = (r: Receipt) => r.customerName || customers.find((c) => c.id === r.customerId)?.name || '';

  const rows = useMemo(
    () =>
      applyBillFilters(receipts, values, dateRange, {
        date: (r) => r.date,
        created: (r) => r.createdAt,
        number: (r) => r.docNumber,
        amount: (r) => r.amount,
        searchText: (r) => [customerName(r), r.reference, r.note, r.quotationNumber, r.proformaNumber, r.method],
        match: (r, v) => {
          if (v.st === 'voided' ? r.status !== 'voided' : v.st !== 'any' && r.status === 'voided') return false;
          if (v.link && r.docType !== v.link) return false;
          if (v.method && r.method !== v.method) return false;
          return true;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [receipts, values, dateRange, customers],
  );

  const totals = useMemo(() => {
    let total = 0;
    let unallocated = 0;
    rows.forEach((r) => {
      if (r.status !== 'completed') return;
      total += r.amount;
      if (r.docType === 'none') unallocated += r.amount;
    });
    return { total, unallocated };
  }, [rows]);

  const handleVoid = async (r: Receipt) => {
    const reason = await askText({ title: `Void ${formatINR(r.amount)} received on ${showDate(r)}?`, body: 'The payment stays on record, marked void.', placeholder: 'Reason', required: true, danger: true, confirmLabel: 'Void payment' });
    if (!reason) return;
    setBusyId(r.id);
    try {
      await voidReceipt(r, reason);
    } catch (err: any) {
      notify.error(err?.message || 'Could not void.');
    } finally {
      setBusyId(null);
    }
  };

  const linkCell = (r: Receipt) => {
    if (r.docType === 'none') return <span className="text-orange-700 font-semibold">Unallocated</span>;
    return (
      <button type="button" onClick={() => navigate(`${ROUTES[r.docType as BillType]}?q=${encodeURIComponent(r.docNumber)}`)} className="text-primary hover:underline text-left">
        {RECEIPT_DOC_LABELS[r.docType]} {r.docNumber}
        {r.quotationNumber && r.docType !== 'quotation' && <span className="block text-[11px] text-secondary">advance from {r.quotationNumber}</span>}
      </button>
    );
  };

  const canApply = (r: Receipt) => r.status === 'completed' && (r.docType === 'none' || r.docType === 'quotation');

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary-dark">Payments Received</h1>
          <p className="text-secondary mt-1">All money in: advances on quotations, bill payments, and money with no bill yet.</p>
        </div>
        <button onClick={() => setShowRecord(true)} className="neo-btn-primary flex items-center gap-2">
          <Plus size={18} /> Record payment
        </button>
      </div>

      <FilterBar
        pageKey="payments"
        filters={filters}
        fields={FIELDS}
        sortOptions={BILL_SORT_OPTIONS}
        defaultSort="date_desc"
        searchPlaceholder="Search customer, bill no., reference…"
        quickViews={QUICK_VIEWS}
        summary={
          loading ? null : (
            <>
              Showing {rows.length} · Received {formatINR(totals.total)}
              {totals.unallocated > 0 && <span className="text-orange-600"> · Unallocated {formatINR(totals.unallocated)}</span>}
            </>
          )
        }
      />

      <div className="neo-card overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse hidden md:table">
            <thead>
              <tr className="border-b border-shadow-darker/10">
                <th className="p-4 font-semibold text-primary-dark">Date</th>
                <th className="p-4 font-semibold text-primary-dark">Customer</th>
                <th className="p-4 font-semibold text-primary-dark">Linked to</th>
                <th className="p-4 font-semibold text-primary-dark">Method / Ref</th>
                <th className="p-4 font-semibold text-primary-dark text-right">Amount</th>
                <th className="p-4 font-semibold text-primary-dark text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-shadow-darker/5">
              {loading ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary"><Loader2 className="animate-spin mx-auto mb-2" /> Loading payments…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary">No payments found.</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id} className={`hover:bg-shadow-darker/5 transition-colors ${r.status === 'voided' ? 'opacity-60' : ''}`}>
                  <td className="p-4 text-secondary whitespace-nowrap">{showDate(r)}</td>
                  <td className="p-4 text-primary-dark font-medium">{customerName(r) || <span className="italic text-secondary">No customer</span>}</td>
                  <td className="p-4 text-sm">{linkCell(r)}</td>
                  <td className="p-4 text-sm text-secondary">
                    {r.method || '—'}
                    {r.reference && <span className="block text-[11px]">Ref: {r.reference}</span>}
                    {r.note && <span className="block text-[11px]">{r.note}</span>}
                  </td>
                  <td className="p-4 text-right font-bold text-primary-dark whitespace-nowrap">
                    {formatINR(r.amount)}
                    {r.status === 'voided' && <span className="block text-[11px] text-error font-bold">VOIDED</span>}
                  </td>
                  <td className="p-4">
                    <div className="flex justify-center items-center gap-1">
                      {canApply(r) && (
                        <button onClick={() => setApplying(r)} className="neo-btn !py-1 !px-2 text-xs flex items-center gap-1" title="Link this money to a bill">
                          <Link2 size={14} /> Apply to bill
                        </button>
                      )}
                      {r.status === 'completed' && (
                        <button onClick={() => handleVoid(r)} disabled={busyId === r.id} className="p-2 text-secondary hover:text-red-600 transition-colors" title="Void" aria-label="Void payment">
                          {busyId === r.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="md:hidden divide-y divide-shadow-darker/10">
            {loading ? (
              <div className="p-8 text-center text-secondary"><Loader2 className="animate-spin mx-auto mb-2" /> Loading payments…</div>
            ) : rows.length === 0 ? (
              <div className="p-8 text-center text-secondary">No payments found.</div>
            ) : rows.map((r) => (
              <div key={r.id} className={`p-4 space-y-2 ${r.status === 'voided' ? 'opacity-60' : ''}`}>
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-primary-dark truncate">{customerName(r) || 'No customer'}</div>
                    <div className="text-xs text-secondary">{showDate(r)} · {r.method || '—'}</div>
                    <div className="text-xs mt-1">{linkCell(r)}</div>
                  </div>
                  <div className="text-right font-black text-primary-dark whitespace-nowrap">
                    {formatINR(r.amount)}
                    {r.status === 'voided' && <span className="block text-[11px] text-error font-bold">VOIDED</span>}
                  </div>
                </div>
                <div className="flex gap-2">
                  {canApply(r) && (
                    <button onClick={() => setApplying(r)} className="neo-btn flex-1 !py-2 text-xs flex items-center justify-center gap-1"><Link2 size={14} /> Apply to bill</button>
                  )}
                  {r.status === 'completed' && (
                    <button onClick={() => handleVoid(r)} className="neo-btn !py-2 !px-3 text-xs text-error" aria-label="Void payment"><Trash2 size={14} /></button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showRecord && <RecordPaymentModal customers={customers} onClose={() => setShowRecord(false)} />}
      {applying && <ApplyToBillModal receipt={applying} onClose={() => setApplying(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------------ */

interface OpenDoc {
  id: string;
  number: string;
  customerId: string;
  customerName: string;
  total: number;
  left: number;
}

/** Open documents of one type that can still take money (balance left > 0). */
function useOpenDocs(type: BillType | null) {
  const [docs, setDocs] = useState<OpenDoc[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!type || !db) {
      setDocs([]);
      return;
    }
    let alive = true;
    setLoading(true);
    getDocs(collection(db, RECEIPT_COLLECTIONS[type]))
      .then((snap) => {
        if (!alive) return;
        const list: OpenDoc[] = [];
        snap.docs.forEach((d) => {
          const data: any = { id: d.id, ...d.data() };
          if (data.status === 'cancelled') return;
          if (type === 'quotation' && (data.status === 'converted' || data.conversion_status === 'converted')) return;
          if (type === 'proforma_invoice' && data.status === 'converted') return;
          const left = remainingFor(type, data);
          if (!(left > 0)) return;
          list.push({ id: d.id, number: data.number || d.id, customerId: data.customer_id || '', customerName: data.customer_name || '', total: getDocAmount(data), left });
        });
        list.sort((a, b) => b.number.localeCompare(a.number, undefined, { numeric: true }));
        setDocs(list);
      })
      .catch((e) => console.error('Open documents load failed:', e))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [type]);
  return { docs, loading };
}

function DocPicker({ type, customerId, value, onChange, minAmount = 0 }: { type: BillType; customerId?: string; value: string; onChange: (d: OpenDoc | null) => void; minAmount?: number }) {
  const { docs, loading } = useOpenDocs(type);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.toLowerCase().trim();
    return docs
      .filter((d) => !customerId || !d.customerId || d.customerId === customerId)
      .filter((d) => !needle || d.number.toLowerCase().includes(needle) || d.customerName.toLowerCase().includes(needle))
      .slice(0, 60);
  }, [docs, q, customerId]);
  return (
    <div className="space-y-2">
      <input className="neo-input w-full text-sm" placeholder={`Search ${RECEIPT_DOC_LABELS[type].toLowerCase()} no. or customer…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search documents" />
      <div className="max-h-52 overflow-y-auto rounded-xl border border-shadow-darker/10 divide-y divide-shadow-darker/5">
        {loading ? (
          <div className="p-4 text-center text-secondary text-sm"><Loader2 className="animate-spin inline mr-2" size={14} />Loading…</div>
        ) : list.length === 0 ? (
          <div className="p-4 text-center text-secondary text-sm">No open {RECEIPT_DOC_LABELS[type].toLowerCase()} with a balance{customerId ? ' for this customer' : ''}.</div>
        ) : list.map((d) => {
          const tooSmall = minAmount > d.left + 0.004;
          return (
            <button
              type="button"
              key={d.id}
              disabled={tooSmall}
              onClick={() => onChange(value === d.id ? null : d)}
              className={`w-full text-left px-3 py-2 text-sm flex justify-between gap-3 ${value === d.id ? 'bg-primary/10' : 'hover:bg-shadow-darker/5'} ${tooSmall ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              <span className="min-w-0">
                <span className="font-semibold text-primary-dark">{d.number}</span>
                <span className="text-secondary"> · {d.customerName || 'No name'}</span>
              </span>
              <span className="text-xs text-secondary whitespace-nowrap">Left {formatINR(d.left)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ModalShell({ title, subtitle, onClose, children, footer }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-black/50 backdrop-blur-sm animate-fade-in" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-surface w-full max-w-xl sm:rounded-2xl shadow-neo-raised border border-shadow-darker/10 overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[90vh]">
        <div className="p-5 border-b border-shadow-darker/10 flex justify-between items-center bg-primary-light/10">
          <div>
            <h2 className="text-lg font-bold text-primary-dark flex items-center gap-2"><Wallet size={18} /> {title}</h2>
            {subtitle && <p className="text-sm text-secondary">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 text-secondary hover:text-error rounded-full hover:bg-error/10"><X size={22} /></button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 space-y-4">{children}</div>
        <div className="p-4 border-t border-shadow-darker/10 flex justify-end gap-2 bg-primary-light/5">{footer}</div>
      </div>
    </div>
  );
}

const TYPE_OPTIONS: { value: ReceiptDocType; label: string }[] = [
  { value: 'none', label: 'No bill yet (unallocated)' },
  { value: 'quotation', label: 'Quotation (advance)' },
  { value: 'proforma_invoice', label: 'Proforma' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'cash_memo', label: 'Cash memo' },
];

function RecordPaymentModal({ customers, onClose }: { customers: Customer[]; onClose: () => void }) {
  const [customerText, setCustomerText] = useState('');
  const [linkType, setLinkType] = useState<ReceiptDocType>('none');
  const [docSel, setDocSel] = useState<OpenDoc | null>(null);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState('Cash');
  const [date, setDate] = useState(todayYmd());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customer = customers.find((c) => c.name?.toLowerCase().trim() === customerText.toLowerCase().trim()) || null;

  const save = async () => {
    setError(null);
    if (!(amount > 0)) return setError('Enter an amount.');
    if (linkType !== 'none' && !docSel) return setError('Pick the document, or choose "No bill yet".');
    if (docSel && amount > docSel.left + 0.004) return setError(`More than the balance left on ${docSel.number} (${formatINR(docSel.left)}).`);
    setSaving(true);
    try {
      await recordReceipt({
        docType: linkType,
        docId: docSel?.id,
        amount,
        method,
        date,
        reference,
        note,
        // Money with no bill may be saved without a customer.
        customerId: customer?.id ?? (linkType === 'none' ? '' : undefined),
        customerName: customer?.name ?? (linkType === 'none' ? customerText.trim() : undefined),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Record payment"
      subtitle="Money received from a customer"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="neo-btn">Cancel</button>
          <button onClick={save} disabled={saving || !(amount > 0)} className="neo-btn-primary flex items-center gap-2">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Save payment
          </button>
        </>
      }
    >
      <div className="space-y-1">
        <label className="text-xs font-semibold text-secondary" htmlFor="rp-customer">Customer <span className="font-normal">(optional when there is no bill)</span></label>
        <input id="rp-customer" list="rp-customers" className="neo-input w-full" placeholder="Type to search, or leave empty" value={customerText} onChange={(e) => { setCustomerText(e.target.value); setDocSel(null); }} />
        <datalist id="rp-customers">
          {customers.slice(0, 500).map((c) => <option key={c.id} value={c.name}>{c.phone || ''}</option>)}
        </datalist>
        {customerText && !customer && <p className="text-[11px] text-secondary">Not a saved customer: the name is kept on the payment.</p>}
      </div>

      <div className="space-y-1">
        <label className="text-xs font-semibold text-secondary" htmlFor="rp-link">Received against</label>
        <select id="rp-link" className="neo-input w-full" value={linkType} onChange={(e) => { setLinkType(e.target.value as ReceiptDocType); setDocSel(null); }}>
          {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      {linkType !== 'none' && (
        <DocPicker type={linkType as BillType} customerId={customer?.id} value={docSel?.id || ''} onChange={(d) => { setDocSel(d); if (d && !amount) setAmount(d.left); }} />
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-secondary" htmlFor="rp-amount">Amount</label>
          <input id="rp-amount" type="number" inputMode="decimal" className="neo-input w-full" value={amount || ''} onChange={(e) => setAmount(parseFloat(e.target.value) || 0)} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-secondary" htmlFor="rp-date">Date received</label>
          <input id="rp-date" type="date" className="neo-input w-full" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-secondary" htmlFor="rp-method">Method</label>
          <select id="rp-method" className="neo-input w-full" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-secondary" htmlFor="rp-ref">Reference</label>
          <input id="rp-ref" className="neo-input w-full" placeholder="Optional" value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
        <div className="space-y-1 col-span-2">
          <label className="text-xs font-semibold text-secondary" htmlFor="rp-note">Note</label>
          <input id="rp-note" className="neo-input w-full" placeholder="e.g. token advance for school order" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm text-error flex items-center gap-1"><AlertCircle size={14} /> {error}</p>}
    </ModalShell>
  );
}

function ApplyToBillModal({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  const [type, setType] = useState<BillType>(receipt.docType === 'quotation' ? 'invoice' : 'quotation');
  const [docSel, setDocSel] = useState<OpenDoc | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!docSel) return setError('Pick a document.');
    setSaving(true);
    setError(null);
    try {
      await applyReceipt(receipt, { docType: type, docId: docSel.id });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not apply.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Apply to bill"
      subtitle={`${formatINR(receipt.amount)} received ${receipt.dateStr}${receipt.customerName ? ` from ${receipt.customerName}` : ''}`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="neo-btn">Cancel</button>
          <button onClick={save} disabled={saving || !docSel} className="neo-btn-primary flex items-center gap-2">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />} Apply
          </button>
        </>
      }
    >
      <p className="text-xs text-secondary">The payment moves to the document you pick and its balance goes down. It is still counted once, on the day it was received.</p>
      <div className="space-y-1">
        <label className="text-xs font-semibold text-secondary" htmlFor="ap-type">Document type</label>
        <select id="ap-type" className="neo-input w-full" value={type} onChange={(e) => { setType(e.target.value as BillType); setDocSel(null); }}>
          {TYPE_OPTIONS.filter((o) => o.value !== 'none' && o.value !== receipt.docType).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <DocPicker type={type} customerId={receipt.customerId || undefined} value={docSel?.id || ''} onChange={setDocSel} minAmount={receipt.amount} />
      {error && <p className="text-sm text-error flex items-center gap-1"><AlertCircle size={14} /> {error}</p>}
    </ModalShell>
  );
}
