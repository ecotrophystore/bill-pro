import { useEffect, useMemo, useState } from 'react';
import { Plus, Loader2, Sparkles, FileText, Download, Trash2, Edit, Share2, Wallet } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { db, functions, auth } from '../lib/firebase';
import { collection, query, orderBy, onSnapshot, doc, getDoc, updateDoc, deleteDoc, arrayUnion, Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import type { Quotation, Customer } from '../types';
import { downloadPDF } from '../utils/pdfGenerator';
import WhatsAppShareModal from '../components/Billing/WhatsAppShareModal';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { useSettings } from '../contexts/SettingsContext';
import autoTable from 'jspdf-autotable';
import ExportReportModal from '../components/Shared/ExportReportModal';
import ConvertDocumentModal, { type ConvertSourceDoc } from '../components/Billing/ConvertDocumentModal';
import PaymentModal from '../components/Billing/PaymentModal';
import FilterBar from '../components/Shared/filters/FilterBar';
import { BILL_SORT_OPTIONS, useListFilters, type FilterField, type QuickView } from '../components/Shared/filters/listFilters';
import { applyBillFilters, createdAtOf, formatINR, useCreatedByField, useUserNames } from '../components/Shared/filters/billFilters';
import { notify } from '../lib/notify';
import { askConfirm, askText } from '../lib/askConfirm';

const QUOTE_STATUS_FIELD: FilterField = {
  type: 'select',
  key: 'status',
  label: 'Status',
  allLabel: 'All statuses',
  inline: true,
  options: [
    { value: 'open', label: 'Open (draft, sent, accepted)' },
    { value: 'draft', label: 'Draft' },
    { value: 'sent', label: 'Sent' },
    { value: 'accepted', label: 'Accepted' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'expired', label: 'Expired' },
    { value: 'convert_requested', label: 'Convert requested' },
    { value: 'converted', label: 'Converted' },
  ],
};
const AMOUNT_FIELD: FilterField = { type: 'amount', key: 'amount', label: 'Amount' };
const ADVANCE_FIELD: FilterField = {
  type: 'select',
  key: 'adv',
  label: 'Advance',
  allLabel: 'Any advance',
  options: [
    { value: 'yes', label: 'Advance received' },
    { value: 'no', label: 'No advance yet' },
  ],
};
/** Advance recorded as real receipts (counted in money received). */
const advanceReceived = (q: Quotation) => Number(q.advance_received_total) || 0;
/** Older quotations: advance typed into the form only (not a receipt). */
const typedOnlyAdvance = (q: Quotation) => (advanceReceived(q) > 0 ? 0 : Number(q.advance_amount) || 0);
const QUOTE_QUICK_VIEWS: QuickView[] = [
  { id: 'month', label: 'This month', params: { date: 'month' } },
  { id: 'sent', label: 'Sent, waiting for reply', params: { status: 'sent' } },
  { id: 'accepted', label: 'Accepted, not converted', params: { status: 'accepted' } },
  { id: 'open', label: 'All open', params: { status: 'open' } },
  { id: 'advance', label: 'Advance received', params: { adv: 'yes' } },
];
const isQuoteConverted = (q: Quotation) => q.status === 'converted' || (q as any).conversion_status === 'converted';
const quoteStatusOf = (q: Quotation) => (isQuoteConverted(q) ? 'converted' : q.status || 'draft');

export default function Quotations() {
  const navigate = useNavigate();
  const [sendParams, setSendParams] = useSearchParams();
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [customers, setCustomers] = useState<Record<string, Customer>>({});
  const [loading, setLoading] = useState(true);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [shareQuotation, setShareQuotation] = useState<Quotation | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [convertModalDoc, setConvertModalDoc] = useState<ConvertSourceDoc | null>(null);
  const [advanceQuote, setAdvanceQuote] = useState<Quotation | null>(null);
  const { settings } = useSettings();

  const userNames = useUserNames();
  const createdByField = useCreatedByField(quotations, userNames);
  const filterFields: FilterField[] = useMemo(() => [QUOTE_STATUS_FIELD, ADVANCE_FIELD, AMOUNT_FIELD, createdByField], [createdByField]);
  const filters = useListFilters({ fields: filterFields, defaultSort: 'date_desc', legacySearchKeys: ['customer'] });
  const { values: filterValues, dateRange } = filters;

  // Newest first by default (the list shows the created date, so that is what we sort and filter on).
  const displayQuotations = useMemo(
    () =>
      applyBillFilters(quotations, filterValues, dateRange, {
        date: createdAtOf,
        created: createdAtOf,
        number: (q) => q.number || '',
        amount: (q) => Number(q.grand_total) || 0,
        searchText: (q) => [customers[q.customer_id]?.name, customers[q.customer_id]?.phone, (q as any).customer_name],
        match: (q, v) => {
          const st = quoteStatusOf(q);
          if (v.status === 'open' && !['draft', 'sent', 'accepted'].includes(st)) return false;
          if (v.status && v.status !== 'open' && st !== v.status) return false;
          if (v.by && q.created_by !== v.by) return false;
          if (v.adv === 'yes' && !(advanceReceived(q) > 0)) return false;
          if (v.adv === 'no' && advanceReceived(q) > 0) return false;
          return true;
        },
      }),
    [quotations, customers, filterValues, dateRange],
  );
 
  useEffect(() => {
    if (!db) return;
    const q = query(collection(db, 'quotations'), orderBy('number', 'asc'));
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      try {
        const qts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Quotation));
        setQuotations(qts);
        
        // Fetch missing customer objects
        const newCustomerIds = qts
          .map(q => q.customer_id)
          .filter(id => id && !customers[id]);
        
        if (newCustomerIds.length > 0 && db) {
          const loaded = { ...customers };
          for (const id of newCustomerIds) {
            try {
              const cDoc = await getDoc(doc(db, 'customers', id));
              if (cDoc.exists()) {
                loaded[id] = { id, ...cDoc.data() } as Customer;
              }
            } catch (err) {
              console.error("Error fetching customer", id, err);
            }
          }
          setCustomers(loaded);
        }
      } catch (err) {
        console.error("Firestore Mapping Error:", err);
      } finally {
        setLoading(false);
      }
    }, (error) => {
      console.error("Quotations onSnapshot error:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [customers]);

  const handleOpenConvertModal = (quotation: Quotation) => {
    if (!quotation.items || quotation.items.length === 0) {
      notify.error("Unable to convert: This quotation contains no line items.");
      return;
    }
    setConvertModalDoc({
      id: quotation.id,
      number: quotation.number,
      customer_id: quotation.customer_id,
      customer_name: customers[quotation.customer_id]?.name || quotation.customer_name,
      customer_type: quotation.customer_type,
      grand_total: quotation.grand_total,
      advance_amount: Number(quotation.advance_amount) || 0,
      advance_is_receipt: advanceReceived(quotation) > 0,
    });
  };

  const handleConvertedSuccess = (targetType: 'invoice' | 'proforma' | 'memo', docNumber: string) => {
    const label = targetType === 'invoice' ? 'Tax Invoice' : (targetType === 'proforma' ? 'Proforma Invoice' : 'Cash Memo');
    const path = targetType === 'invoice' ? '/invoices' : (targetType === 'proforma' ? '/proforma-invoices' : '/cash-memos');
    notify.success(`${label} ${docNumber} created successfully!`);
    navigate(path);
  };

  const handleViewOrConvert = async (quotation: Quotation) => {
    const linkedInvoiceId = quotation.linked_invoice_id || (quotation as any).invoiceId;
    const linkedProformaId = quotation.linked_proforma_id || (quotation as any).proformaInvoiceId;
    const linkedMemoId = quotation.linked_memo_id;

    if (linkedInvoiceId) {
      navigate('/invoices');
      return;
    }
    if (linkedProformaId) {
      navigate('/proforma-invoices');
      return;
    }
    if (linkedMemoId) {
      navigate('/cash-memos');
      return;
    }

    handleOpenConvertModal(quotation);
  };

  const openShareModal = (q: Quotation) => {
    setShareQuotation(q);
    setIsShareModalOpen(true);
  };

  // "?send=<id>" (right after saving a quotation) opens the WhatsApp send step for it.
  const sendId = sendParams.get('send');
  useEffect(() => {
    if (!sendId) return;
    const q = quotations.find(x => x.id === sendId);
    if (!q) return;
    openShareModal(q);
    const next = new URLSearchParams(sendParams);
    next.delete('send');
    next.delete('lead');
    setSendParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendId, quotations]);

  const updateStatus = async (q: Quotation, newStatus: string) => {
    // Accepted / Rejected can carry a short note (e.g. "advance ₹5,000 by GPay", "price too high").
    let note = '';
    if (newStatus === 'accepted' || newStatus === 'rejected') {
      const answer = await askText(newStatus === 'accepted'
        ? { title: 'Mark as accepted?', placeholder: 'Note (optional), e.g. advance received by GPay', confirmLabel: 'Mark accepted' }
        : { title: 'Mark as rejected?', placeholder: 'Reason (optional), e.g. price too high', confirmLabel: 'Mark rejected', danger: true });
      if (answer === null) return;
      note = answer.trim();
    }
    try {
      await updateDoc(doc(db, 'quotations', q.id), {
        status: newStatus,
        ...(note ? { status_note: note } : {}),
        status_history: arrayUnion({
          status: newStatus,
          note,
          at: Timestamp.now(),
          by: auth?.currentUser?.displayName || auth?.currentUser?.email || '',
        }),
      });
    } catch (err) {
      console.error("Error updating status:", err);
      notify.error("Failed to update status.");
    }
  };

  const deleteQuotation = async (q: Quotation) => {
    if (await askConfirm(`Are you sure you want to delete quotation "${q.number}"?`)) {
      try {
        if (db) {
          const qRef = doc(db, 'quotations', q.id);
          const qSnap = await getDoc(qRef);
          if (qSnap.exists()) {
            const qData = qSnap.data();
            const linkedInvoiceId = qData.linked_invoice_id || qData.invoiceId;
            if (linkedInvoiceId) {
              try {
                const invRef = doc(db, 'invoices', linkedInvoiceId);
                const invSnap = await getDoc(invRef);
                if (invSnap.exists()) {
                  await updateDoc(invRef, {
                    linked_quotation_id: null,
                    sourceQuotationId: null,
                    sourceQuotationNumber: null
                  });
                }
              } catch (unlinkInvErr) {
                console.warn("Could not unlink invoice:", unlinkInvErr);
              }
            }

            const linkedPiId = qData.linked_proforma_id || qData.proformaInvoiceId;
            if (linkedPiId) {
              try {
                const piRef = doc(db, 'proforma_invoices', linkedPiId);
                const piSnap = await getDoc(piRef);
                if (piSnap.exists()) {
                  await updateDoc(piRef, {
                    linked_quotation_id: null,
                    sourceQuotationId: null,
                    sourceQuotationNumber: null
                  });
                }
              } catch (unlinkErr) {
                console.warn("Could not unlink proforma invoice:", unlinkErr);
              }
            }

            const linkedMemoId = qData.linked_memo_id;
            if (linkedMemoId) {
              try {
                const memoRef = doc(db, 'cash_memos', linkedMemoId);
                const memoSnap = await getDoc(memoRef);
                if (memoSnap.exists()) {
                  await updateDoc(memoRef, {
                    linked_quotation_id: null,
                    sourceQuotationId: null,
                    sourceQuotationNumber: null
                  });
                }
              } catch (unlinkMemoErr) {
                console.warn("Could not unlink cash memo:", unlinkMemoErr);
              }
            }
          }
          await deleteDoc(doc(db, 'quotations', q.id));

          try {
            const { syncSequenceAfterDelete } = await import('../utils/clientBillingCreator');
            await syncSequenceAfterDelete("quotations", "quotation_sequence", "QTN-");
          } catch (seqError) {
            console.warn("Sequence sync failed after delete:", seqError);
          }
        }
      } catch (err: any) {
        console.error("Error deleting quotation", err);
        notify.error("Failed to delete quotation: " + (err?.message || "Unknown error"));
      }
    }
  };

  const getStatusBadge = (q: Quotation) => {
    const status = q.status;
    if (status === 'converted' || (q as any).conversion_status === 'converted') {
      return (
        <div className="flex flex-col items-center gap-0.5">
          <span className="neo-badge text-success bg-transparent shadow-neo-surface">Converted</span>
          {((q as any).proformaInvoiceNumber || (q as any).proforma_number) && (
            <span 
              onClick={() => navigate('/proforma-invoices')}
              className="text-[11px] font-semibold text-primary cursor-pointer hover:underline"
              title="Click to view Proforma Invoices"
            >
              {(q as any).proformaInvoiceNumber || (q as any).proforma_number}
            </span>
          )}
        </div>
      );
    }
    
    const statusNote = (q as { status_note?: string }).status_note;
    return (
      <div className="flex flex-col gap-0.5">
      <select 
        value={status} 
        onChange={(e) => updateStatus(q, e.target.value)}
        className="neo-input py-1 px-2 text-xs bg-transparent cursor-pointer min-w-[100px]"
        title={statusNote || undefined}
      >
        <option value="draft">Draft</option>
        <option value="sent">Sent</option>
        <option value="accepted">Accepted</option>
        <option value="rejected">Rejected</option>
        <option value="expired">Expired</option>
        <option value="convert_requested">Convert Requested</option>
      </select>
      {statusNote && (status === 'accepted' || status === 'rejected') && (
        <span className="text-[10px] text-secondary leading-tight max-w-[160px] truncate" title={statusNote}>{statusNote}</span>
      )}
      </div>
    );
  };

  const handleVoiceQuotation = (customerName: string | null, items: any[], customerType?: string | null) => {
    navigate('/quotations/new', { state: { voiceData: { customerName, items, customerType } } });
  };

  const handleDownloadReport = (options: { type: 'month' | 'fy' | 'custom', format: 'excel' | 'pdf' | 'bulk_pdf', startDate?: Date, endDate?: Date }) => {
    // Export starts from what the filter bar is showing, then applies the export period.
    let filteredQuotations = displayQuotations;

    const now = new Date();
    filteredQuotations = filteredQuotations.filter(q => {
      const date = q.created_at ? q.created_at.toDate() : new Date();
      if (options.type === 'month') {
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      } else if (options.type === 'fy') {
        const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        const fyStart = new Date(startYear, 3, 1);
        const fyEnd = new Date(startYear + 1, 2, 31, 23, 59, 59);
        return date >= fyStart && date <= fyEnd;
      } else if (options.type === 'custom' && options.startDate && options.endDate) {
        const endOfDay = new Date(options.endDate);
        endOfDay.setHours(23, 59, 59, 999);
        return date >= options.startDate && date <= endOfDay;
      }
      return true;
    });

    if (filteredQuotations.length === 0) {
      notify.error("No data found for the selected period.");
      return;
    }

    const format = options.format;

    if (format === 'bulk_pdf') {
      import('react-hot-toast').then(({ toast }) => {
        const toastId = toast.loading('Generating bulk PDFs... This may take a while.');
        import('jszip').then(async (JSZipModule) => {
          const JSZip = JSZipModule.default;
          import('file-saver').then(async (FileSaver) => {
            try {
              const zip = new JSZip();
              const { downloadPDF } = await import('../utils/pdfGenerator');
              for (const item of filteredQuotations) {
                const blob = await downloadPDF(item, customers[item.customer_id] || 'Unknown Customer', 'Quotation', 'blob', settings);
                if (blob) {
                  const customerName = customers[item.customer_id]?.name || 'Unknown';
                  const filename = `Quotation_${item.number}_${customerName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
                  zip.file(filename, blob);
                }
              }
              const content = await zip.generateAsync({ type: 'blob' });
              FileSaver.saveAs(content, 'Quotations_Bulk.zip');
              toast.success('Bulk download complete!', { id: toastId });
            } catch (err) {
              console.error(err);
              toast.error('Failed to generate bulk PDFs', { id: toastId });
            }
          });
        });
      });
      return;
    }

    if (format === 'excel') {
      const reportData = filteredQuotations.map(q => ({
        'Quotation Number': q.number,
        'Customer': customers[q.customer_id]?.name || 'Unknown Customer',
        'Date': q.created_at ? q.created_at.toDate().toLocaleDateString('en-IN') : 'Syncing...',
        'Subtotal (₹)': q.subtotal || 0,
        'Tax Amount (₹)': q.tax_total || 0,
        'Grand Total (₹)': q.grand_total || 0,
        'Status': q.status.toUpperCase()
      }));

      const ws = XLSX.utils.json_to_sheet(reportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Quotations");
      XLSX.writeFile(wb, "Quotations_Report.xlsx");
    } else {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text("Quotations Report", 14, 22);
      doc.setFontSize(11);
      doc.setTextColor(100);
      doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')}`, 14, 30);

      autoTable(doc, {
        startY: 40,
        head: [['Quotation #', 'Customer', 'Date', 'Grand Total', 'Status']],
        body: filteredQuotations.map(q => [
          q.number,
          customers[q.customer_id]?.name || 'Unknown Customer',
          q.created_at ? q.created_at.toDate().toLocaleDateString('en-IN') : 'Syncing...',
          `Rs. ${q.grand_total?.toLocaleString() || '0'}`,
          q.status.toUpperCase()
        ]),
        theme: 'striped',
      });
      doc.save("Quotations_Report.pdf");
    }
  };

  const displayTotal = useMemo(() => displayQuotations.reduce((sum, q) => sum + (Number(q.grand_total) || 0), 0), [displayQuotations]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary-dark">Quotations</h1>
          <p className="text-secondary mt-1">Manage standard quotes and conversion requests.</p>
        </div>
        <div className="flex gap-4 items-center">
          <button 
            onClick={() => setIsExportModalOpen(true)} 
            className="neo-btn flex items-center gap-2"
          >
            <Download size={18} /> Export Report
          </button>
          <ExportReportModal 
            isOpen={isExportModalOpen} 
            onClose={() => setIsExportModalOpen(false)} 
            onExport={handleDownloadReport} 
          />
          <button 
            onClick={() => navigate('/quotations/new')}
            className="neo-btn-primary flex items-center gap-2"
          >
            <Plus size={18} />
            <span>New Quotation</span>
          </button>
        </div>
      </div>

      <FilterBar
        pageKey="quotations"
        filters={filters}
        fields={filterFields}
        sortOptions={BILL_SORT_OPTIONS}
        defaultSort="date_desc"
        searchPlaceholder="Search quotation no., customer or phone…"
        quickViews={QUOTE_QUICK_VIEWS}
        summary={loading ? null : <>Showing {displayQuotations.length} of {quotations.length} · {formatINR(displayTotal)}</>}
      />

      <div className="neo-card">
        <div className="overflow-x-auto">
          {/* Desktop Table View */}
          <table className="w-full text-left border-collapse hidden md:table">
            <thead>
              <tr className="border-b border-shadow-darker/20 text-sm font-semibold text-secondary">
                <th className="pb-3 px-4 pl-0 w-32">Quotation ID</th>
                <th className="pb-3 px-4">Customer</th>
                <th className="pb-3 px-4 w-32">Date</th>
                <th className="pb-3 px-4 w-32 text-right">Amount (₹)</th>
                <th className="pb-3 px-4 w-40 text-center">Status</th>
                <th className="pb-3 px-4 pr-0 w-16"></th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {loading ? (
                <tr><td colSpan={6} className="py-8 text-center text-secondary">
                  <Loader2 className="animate-spin mx-auto mb-2" /> Loading quotations...
                </td></tr>
              ) : displayQuotations.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-secondary">No quotations found.</td></tr>
              ) : displayQuotations.map((q) => (
                <tr key={q.id} className="border-b border-shadow-darker/10 hover:bg-shadow-darker/5 transition-colors group">
                  <td className="py-4 px-4 pl-0 font-medium text-primary-dark">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>{q.number}</span>
                      <span className="neo-badge text-primary bg-primary/10 border border-primary/20 text-[10px] px-1.5 py-0.5 font-bold" title={`Active version: v${q.version || 1}`}>
                        v{q.version || 1}
                      </span>
                    </div>
                    {q.versions && q.versions.length > 1 && (
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        <span className="text-[10px] text-secondary">Revs:</span>
                        {q.versions.map(v => (
                          <button
                            key={v.versionNumber}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/quotations/edit/${q.id}?version=${v.versionNumber}`);
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold transition-all ${
                              v.versionNumber === (q.version || 1)
                                ? 'bg-emerald-600 text-white font-bold'
                                : 'bg-shadow-darker/10 text-secondary hover:bg-shadow-darker/20 hover:text-primary-dark'
                            }`}
                            title={`Click to edit Version ${v.versionNumber}`}
                          >
                            v{v.versionNumber}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-4 px-4 font-semibold text-secondary">{customers[q.customer_id]?.name || 'Loading...'}</td>
                  <td className="py-4 px-4 text-secondary">{q.created_at ? q.created_at.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Syncing...'}</td>
                  <td className="py-4 px-4 font-bold text-primary-dark text-right">
                    {q.grand_total ? q.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                    <AdvanceBadge q={q} onClick={() => setAdvanceQuote(q)} />
                  </td>
                  <td className="py-4 px-4 text-center">{getStatusBadge(q)}</td>
                  <td className="py-4 px-4 pr-0 text-right">
                    <div className="flex items-center justify-end gap-2">
                        {q.status !== 'converted' && (q as any).conversion_status !== 'converted' ? (
                          <button 
                            onClick={() => handleOpenConvertModal(q)}
                            className="neo-btn !p-2 !px-2.5 text-primary-dark hover:text-white hover:bg-primary-dark transition-all flex items-center gap-1 text-xs font-bold whitespace-nowrap"
                            title="Convert to Tax Invoice, Proforma, or Cash Memo"
                          >
                            <Sparkles size={14} />
                            <span>Convert</span>
                          </button>
                        ) : (
                          <button 
                            onClick={() => handleViewOrConvert(q)}
                            className="neo-btn !p-2 !px-2.5 text-xs text-primary font-semibold hover:text-primary-dark transition-all flex items-center gap-1 whitespace-nowrap"
                            title="View converted document"
                          >
                            <span>View {q.linked_invoice_id || (q as any).invoiceId ? 'Invoice' : (q.linked_memo_id ? 'Memo' : 'PI')}</span>
                            <span>→</span>
                          </button>
                        )}
                        {!isQuoteConverted(q) && (
                          <button onClick={() => setAdvanceQuote(q)} className="p-2 text-secondary hover:text-primary transition-colors" title="Record advance received" aria-label={`Record advance for ${q.number}`}><Wallet size={18} /></button>
                        )}
                        <button onClick={() => navigate(`/quotations/edit/${q.id}`)} className="p-2 text-secondary hover:text-primary transition-colors" title="Edit Quotation"><Edit size={18} /></button>
                        <button onClick={() => downloadPDF(q, customers[q.customer_id] || 'Unknown Customer', 'Quotation', 'view', settings)} className="p-2 neo-btn !px-3 !py-2 text-secondary hover:text-primary-dark" title="View PDF"><FileText size={18} /></button>
                        <button onClick={() => downloadPDF(q, customers[q.customer_id] || 'Unknown Customer', 'Quotation', 'download', settings)} className="p-2 neo-btn !px-3 !py-2 text-secondary hover:text-primary-dark" title="Download PDF"><Download size={18} /></button>
                        <button onClick={() => openShareModal(q)} className="p-2 neo-btn !px-3 !py-2 text-secondary hover:text-emerald-700" title="Share via WhatsApp"><Share2 size={18} /></button>
                        <button onClick={() => deleteQuotation(q)} className="p-2 text-secondary hover:text-red-600 transition-colors" title="Delete Quotation"><Trash2 size={18} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-shadow-darker/10">
            {loading ? (
              <div className="p-8 text-center text-secondary">
                <Loader2 className="animate-spin mx-auto mb-2" /> Loading quotations...
              </div>
            ) : displayQuotations.length === 0 ? (
              <div className="p-8 text-center text-secondary">No quotations found.</div>
            ) : displayQuotations.map((q) => (
              <div key={q.id} className="p-4 space-y-3 bg-transparent hover:bg-shadow-darker/5 transition-colors">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-primary-dark text-lg leading-tight">{q.number}</h3>
                      <span className="neo-badge text-primary bg-primary/10 border border-primary/20 text-[10px] px-1.5 py-0.5 font-bold">
                        v{q.version || 1}
                      </span>
                    </div>
                    {q.versions && q.versions.length > 1 && (
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        <span className="text-[10px] text-secondary">Revs:</span>
                        {q.versions.map(v => (
                          <button
                            key={v.versionNumber}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/quotations/edit/${q.id}?version=${v.versionNumber}`);
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold transition-all ${
                              v.versionNumber === (q.version || 1)
                                ? 'bg-emerald-600 text-white font-bold'
                                : 'bg-shadow-darker/10 text-secondary'
                            }`}
                          >
                            v{v.versionNumber}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-secondary font-medium mt-0.5">{customers[q.customer_id]?.name || 'Loading...'}</p>
                    <p className="text-xs text-secondary/70 mt-1">
                      {q.created_at ? q.created_at.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Syncing...'}
                    </p>
                  </div>
                  <div className="text-right flex flex-col items-end gap-1">
                    <div className="font-black text-lg text-primary-dark tracking-tight">
                      ₹ {q.grand_total ? q.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                    </div>
                    <AdvanceBadge q={q} onClick={() => setAdvanceQuote(q)} />
                    <div className="mt-1">{getStatusBadge(q)}</div>
                  </div>
                </div>
                
                <div className="flex flex-col gap-2 pt-2 border-t border-shadow-darker/5">
                  <div className="flex justify-between items-center w-full">
                    {q.status !== 'converted' && (q as any).conversion_status !== 'converted' ? (
                      <button 
                        onClick={() => handleOpenConvertModal(q)}
                        className="neo-btn !p-2 text-primary-dark hover:text-white hover:bg-primary-dark transition-all flex items-center justify-center gap-1 text-xs font-bold w-full mr-2"
                        title="Convert to Tax Invoice, Proforma, or Cash Memo"
                      >
                        <Sparkles size={14} />
                        <span>Convert</span>
                      </button>
                    ) : (
                      <button 
                        onClick={() => handleViewOrConvert(q)}
                        className="neo-btn !p-2 text-xs text-primary font-semibold hover:text-primary-dark transition-all flex items-center justify-center gap-1 w-full mr-2"
                      >
                        <span>View {q.linked_invoice_id || (q as any).invoiceId ? 'Invoice' : (q.linked_memo_id ? 'Memo' : 'PI')}</span>
                        <span>→</span>
                      </button>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-1 w-full mt-1">
                    {!isQuoteConverted(q) && (
                      <button onClick={() => setAdvanceQuote(q)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary transition-colors" title="Record advance received" aria-label={`Record advance for ${q.number}`}><Wallet size={16} /></button>
                    )}
                    <button onClick={() => navigate(`/quotations/edit/${q.id}`)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary transition-colors"><Edit size={16} /></button>
                    <button onClick={() => downloadPDF(q, customers[q.customer_id] || 'Unknown Customer', 'Quotation', 'view', settings)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary-dark transition-colors"><FileText size={16} /></button>
                    <button onClick={() => downloadPDF(q, customers[q.customer_id] || 'Unknown Customer', 'Quotation', 'download', settings)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary-dark transition-colors"><Download size={16} /></button>
                    <button onClick={() => openShareModal(q)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={16} /></button>
                    <button onClick={() => deleteQuotation(q)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-red-600 transition-colors"><Trash2 size={16} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {shareQuotation && (
        <WhatsAppShareModal
          isOpen={isShareModalOpen}
          onClose={() => {
            setIsShareModalOpen(false);
            setShareQuotation(null);
          }}
          document={shareQuotation}
          documentType="Quotation"
          customer={customers[shareQuotation.customer_id]}
          settings={settings}
        />
      )}

      {advanceQuote && (
        <PaymentModal
          isOpen={!!advanceQuote}
          onClose={() => setAdvanceQuote(null)}
          document={{ ...advanceQuote, customer_name: customers[advanceQuote.customer_id]?.name || advanceQuote.customer_name }}
          documentType="quotation"
          onPaymentUpdated={() => { /* list re-syncs through onSnapshot */ }}
        />
      )}

      {convertModalDoc && (
        <ConvertDocumentModal
          isOpen={!!convertModalDoc}
          onClose={() => setConvertModalDoc(null)}
          sourceDoc={convertModalDoc}
          sourceType="quotation"
          onConverted={handleConvertedSuccess}
        />
      )}
    </div>
  );
}

function AdvanceBadge({ q, onClick }: { q: Quotation; onClick: () => void }) {
  const received = advanceReceived(q);
  const typed = typedOnlyAdvance(q);
  if (received > 0) {
    return (
      <button type="button" onClick={onClick} className="block ml-auto mt-1 text-[11px] font-semibold text-primary bg-primary/10 rounded-full px-2 py-0.5 hover:bg-primary/20" title="Advances received (counted in money received)">
        Advance {formatINR(received)}
      </button>
    );
  }
  if (typed > 0) {
    return (
      <button type="button" onClick={onClick} className="block ml-auto mt-1 text-[11px] font-semibold text-secondary bg-shadow-darker/10 rounded-full px-2 py-0.5 hover:bg-shadow-darker/20" title="Advance typed on the quotation only. Record it to count it in money received.">
        Advance {formatINR(typed)} · not recorded
      </button>
    );
  }
  return null;
}
