import { useState, useEffect, useCallback } from 'react';
import { askText } from '../../lib/askConfirm';
import { X, Plus, Trash2, Loader2, AlertCircle, ArrowDownLeft } from 'lucide-react';
import { getDocAmount } from '../../utils/dashboardMetrics';
import { PAYMENT_METHODS, RECEIPT_DOC_LABELS, type Receipt } from '../../utils/receipts';
import { fetchReceiptsFor, recordReceipt, remainingFor, voidReceipt } from '../../services/receiptService';

export type PaymentDocType = 'invoice' | 'cash_memo' | 'proforma_invoice' | 'quotation';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** An invoice, cash memo, proforma or quotation. */
  document: any;
  documentType: PaymentDocType;
  onPaymentUpdated: () => void;
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Record / void money received against one document. For a quotation this is
 * "Advances received" (money before any invoice); for bills it is the payment history.
 */
export default function PaymentModal({ isOpen, onClose, document, documentType, onPaymentUpdated }: PaymentModalProps) {
  const isQuotation = documentType === 'quotation';
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState<number>(0);
  const [method, setMethod] = useState<string>(documentType === 'invoice' ? 'Bank Transfer' : 'Cash');
  const [date, setDate] = useState<string>(todayYmd());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Local copy so the numbers update right after a save, before the list page re-syncs.
  const [docState, setDocState] = useState<any>(document);

  useEffect(() => setDocState(document), [document]);

  const grandTotal = getDocAmount(docState);
  const remaining = remainingFor(documentType, docState);
  const received = isQuotation ? Number(docState?.advance_received_total) || 0 : Math.max(0, grandTotal - remaining);

  const load = useCallback(async () => {
    if (!document?.id) return;
    setLoading(true);
    try {
      setReceipts(await fetchReceiptsFor(document.id));
    } catch (err) {
      console.error('Error fetching receipts', err);
    } finally {
      setLoading(false);
    }
  }, [document?.id]);

  useEffect(() => {
    if (isOpen) {
      load();
      setAmount(isQuotation ? 0 : remainingFor(documentType, document));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, document?.id]);

  if (!isOpen) return null;

  const handleAdd = async () => {
    setError(null);
    if (amount <= 0) return setError('Enter an amount.');
    if (amount > remaining + 0.004) return setError(`That is more than the balance left (${inr(remaining)}).`);
    setIsSubmitting(true);
    try {
      await recordReceipt({ docType: documentType, docId: document.id, amount, method, date, reference, note });
      if (isQuotation) {
        setDocState((d: any) => ({ ...d, advance_received_total: (Number(d?.advance_received_total) || 0) + amount }));
      } else {
        const bal = Math.max(0, remaining - amount);
        setDocState((d: any) => ({ ...d, balance_amount: bal, payment_status: bal <= 0 ? 'paid' : 'partial' }));
      }
      setAmount(0);
      setReference('');
      setNote('');
      await load();
      onPaymentUpdated();
    } catch (err: any) {
      console.error('Error adding receipt', err);
      setError(err?.message || 'Could not save.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVoid = async (r: Receipt) => {
    const reason = await askText({ title: `Void ${inr(r.amount)} received on ${r.dateStr}?`, body: 'The payment stays on record, marked void.', placeholder: 'Reason', required: true, danger: true, confirmLabel: 'Void payment' });
    if (!reason) return;
    setIsSubmitting(true);
    try {
      await voidReceipt(r, reason);
      if (isQuotation) setDocState((d: any) => ({ ...d, advance_received_total: Math.max(0, (Number(d?.advance_received_total) || 0) - r.amount) }));
      else setDocState((d: any) => ({ ...d, balance_amount: Math.min(grandTotal, remaining + r.amount), payment_status: 'partial' }));
      await load();
      onPaymentUpdated();
    } catch (err: any) {
      console.error('Error voiding receipt', err);
      setError(err?.message || 'Could not void.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const docLabel = RECEIPT_DOC_LABELS[documentType];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-surface w-full max-w-2xl sm:rounded-2xl shadow-neo-raised border border-shadow-darker/10 overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[90vh]">
        <div className="p-6 border-b border-shadow-darker/10 flex justify-between items-center bg-primary-light/10">
          <div>
            <h2 className="text-xl font-bold text-primary-dark">{isQuotation ? 'Advances received' : 'Manage Payments'}</h2>
            <p className="text-sm text-secondary">
              {docLabel} {docState?.number}
              {docState?.customer_name ? ` · ${docState.customer_name}` : ''}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 text-secondary hover:text-error transition-colors rounded-full hover:bg-error/10">
            <X size={24} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-shadow-darker/5 p-3">
              <div className="text-[11px] font-semibold text-secondary">{isQuotation ? 'Quoted' : 'Bill total'}</div>
              <div className="font-bold text-primary-dark font-mono">{inr(grandTotal)}</div>
            </div>
            <div className="rounded-xl bg-primary/10 p-3">
              <div className="text-[11px] font-semibold text-secondary">Received</div>
              <div className="font-bold text-primary font-mono">{inr(received)}</div>
            </div>
            <div className="rounded-xl bg-shadow-darker/5 p-3">
              <div className="text-[11px] font-semibold text-secondary">Balance</div>
              <div className={`font-bold font-mono ${remaining > 0 ? 'text-orange-700' : 'text-primary'}`}>{inr(remaining)}</div>
            </div>
          </div>
          {isQuotation && (
            <p className="text-xs text-secondary -mt-3">
              Advances count as money received on the day they come in. When this quotation becomes an invoice, they move to the invoice automatically, so they are never counted twice.
            </p>
          )}

          {remaining > 0 && (
            <div className="bg-shadow-darker/5 p-5 rounded-xl border border-shadow-darker/10 space-y-4">
              <h3 className="font-semibold text-primary-dark">{isQuotation ? 'Record advance' : 'Record New Payment'}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-secondary" htmlFor="pm-amount">Amount</label>
                  <input id="pm-amount" type="number" inputMode="decimal" className="neo-input w-full text-base" value={amount || ''} onChange={(e) => setAmount(parseFloat(e.target.value) || 0)} max={remaining} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-secondary" htmlFor="pm-method">Method</label>
                  <select id="pm-method" className="neo-input w-full" value={method} onChange={(e) => setMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-secondary" htmlFor="pm-date">Date received</label>
                  <input id="pm-date" type="date" className="neo-input w-full text-base" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-secondary" htmlFor="pm-ref">Reference</label>
                  <input id="pm-ref" type="text" className="neo-input w-full text-base" placeholder="UPI ref, cheque no. (optional)" value={reference} onChange={(e) => setReference(e.target.value)} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-secondary" htmlFor="pm-note">Note</label>
                  <input id="pm-note" type="text" className="neo-input w-full text-base" placeholder={isQuotation ? 'Optional, e.g. "confirmed by phone, design approved"' : 'Optional'} value={note} onChange={(e) => setNote(e.target.value)} />
                  {isQuotation && (docState?.status === 'draft' || docState?.status === 'sent' || !docState?.status) && (
                    <p className="text-[11px] text-secondary">Saving marks this quotation <b>Accepted</b>; the note is kept as its status note.</p>
                  )}
                </div>
              </div>
              {error && <p className="text-sm text-error flex items-center gap-1"><AlertCircle size={14} /> {error}</p>}
              <button
                onClick={handleAdd}
                disabled={isSubmitting || amount <= 0}
                className="neo-btn-primary w-full flex items-center justify-center gap-2 min-h-[48px]"
              >
                {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                {isQuotation ? 'Save advance' : 'Add Payment'}
              </button>
            </div>
          )}

          <div>
            <h3 className="font-semibold text-primary-dark mb-4">{isQuotation ? 'Advance history' : 'Payment History'}</h3>
            {loading ? (
              <div className="flex justify-center py-4"><Loader2 className="animate-spin text-primary" /></div>
            ) : receipts.length === 0 ? (
              <p className="text-secondary text-sm text-center py-4">{isQuotation ? 'No advance recorded yet.' : 'No payments recorded yet.'}</p>
            ) : (
              <div className="space-y-3">
                {receipts.map((r) => (
                  <div key={r.id} className={`p-4 rounded-xl border flex justify-between items-center gap-3 ${r.status === 'voided' ? 'bg-error/5 border-error/20 opacity-75' : 'bg-transparent border-shadow-darker/10'}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-primary-dark">{inr(r.amount)}</span>
                        {r.method && <span className="text-xs bg-shadow-darker/10 px-2 py-0.5 rounded-full text-secondary">{r.method}</span>}
                        {r.kind === 'advance' && !isQuotation && (
                          <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                            <ArrowDownLeft size={12} /> Advance{r.quotationNumber ? ` from ${r.quotationNumber}` : r.proformaNumber && r.proformaId !== document.id ? ` from ${r.proformaNumber}` : ''}
                          </span>
                        )}
                        {r.status === 'voided' && <span className="text-xs bg-error/10 text-error px-2 py-0.5 rounded-full font-bold">VOIDED</span>}
                      </div>
                      <div className="text-xs text-secondary mt-1">
                        {r.dateStr || '—'} {r.reference && `• Ref: ${r.reference}`} {r.note && `• ${r.note}`}
                      </div>
                      {r.status === 'voided' && r.voidReason && (
                        <div className="text-xs text-error mt-1 flex items-center gap-1">
                          <AlertCircle size={12} /> Reason: {r.voidReason}
                        </div>
                      )}
                    </div>
                    {r.status !== 'voided' && (
                      <button
                        onClick={() => handleVoid(r)}
                        disabled={isSubmitting}
                        className="text-xs text-error hover:underline px-2 py-1 flex items-center gap-1 shrink-0"
                      >
                        <Trash2 size={14} /> Void
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="p-4 border-t border-shadow-darker/10 flex justify-end bg-primary-light/5">
          <button onClick={onClose} className="neo-btn">Close</button>
        </div>
      </div>
    </div>
  );
}
