import { useEffect, useMemo, useState } from 'react';
import { Plus, FileText, Download, Loader2, Trash2, Edit, Sparkles, Share2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db, functions } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, query, orderBy, onSnapshot, doc, getDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import type { ProformaInvoice, Customer } from '../types';
import { downloadPDF } from '../utils/pdfGenerator';
import PaymentModal from '../components/Billing/PaymentModal';
import WhatsAppShareModal from '../components/Billing/WhatsAppShareModal';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { useSettings } from '../contexts/SettingsContext';
import autoTable from 'jspdf-autotable';
import ExportReportModal from '../components/Shared/ExportReportModal';
import ConvertDocumentModal, { type ConvertSourceDoc } from '../components/Billing/ConvertDocumentModal';
import FilterBar from '../components/Shared/filters/FilterBar';
import { BILL_SORT_OPTIONS, useListFilters, type FilterField, type QuickView } from '../components/Shared/filters/listFilters';
import { PAYMENT_FIELD, applyBillFilters, balanceOf, createdAtOf, formatINR, matchesPayment, useCreatedByField, useUserNames } from '../components/Shared/filters/billFilters';
import { notify } from '../lib/notify';
import { askConfirm } from '../lib/askConfirm';

const CONVERSION_FIELD: FilterField = {
  type: 'select',
  key: 'conv',
  label: 'Invoice',
  allLabel: 'Converted or not',
  inline: true,
  options: [
    { value: 'open', label: 'Not converted yet' },
    { value: 'converted', label: 'Converted to invoice' },
  ],
};
const AMOUNT_FIELD: FilterField = { type: 'amount', key: 'amount', label: 'Amount' };
const PROFORMA_QUICK_VIEWS: QuickView[] = [
  { id: 'month', label: 'This month', params: { date: 'month' } },
  { id: 'open', label: 'Not converted yet', params: { conv: 'open' } },
  { id: 'collect', label: 'Money to collect', params: { pay: 'due' } },
];
const isConverted = (p: ProformaInvoice) => p.status === 'converted' || (p as any).conversion_status === 'converted';

export default function ProformaInvoices() {
  const navigate = useNavigate();
  const [proformaInvoices, setProformaInvoices] = useState<ProformaInvoice[]>([]);
  const [customers, setCustomers] = useState<Record<string, Customer>>({});
  const [loading, setLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<ProformaInvoice | null>(null);
  const [shareInvoice, setShareInvoice] = useState<ProformaInvoice | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [convertModalDoc, setConvertModalDoc] = useState<ConvertSourceDoc | null>(null);
  const { settings } = useSettings();

  const userNames = useUserNames();
  const createdByField = useCreatedByField(proformaInvoices, userNames);
  const filterFields: FilterField[] = useMemo(() => [PAYMENT_FIELD, CONVERSION_FIELD, AMOUNT_FIELD, createdByField], [createdByField]);
  const filters = useListFilters({ fields: filterFields, defaultSort: 'date_desc', legacySearchKeys: ['customer'] });
  const { values: filterValues, dateRange } = filters;

  // Newest first by default (the list shows the created date, so that is what we sort and filter on).
  const displayInvoices = useMemo(
    () =>
      applyBillFilters(proformaInvoices, filterValues, dateRange, {
        date: createdAtOf,
        created: createdAtOf,
        number: (inv) => inv.number || '',
        amount: (inv) => Number(inv.grand_total) || 0,
        searchText: (inv) => [customers[inv.customer_id]?.name, customers[inv.customer_id]?.phone, (inv as any).customer_name],
        match: (inv, v) => {
          if (!matchesPayment(inv.payment_status, v.pay)) return false;
          if (v.conv === 'open' && isConverted(inv)) return false;
          if (v.conv === 'converted' && !isConverted(inv)) return false;
          if (v.by && inv.created_by !== v.by) return false;
          return true;
        },
      }),
    [proformaInvoices, customers, filterValues, dateRange],
  );

  useEffect(() => {
    if (!db) return;
    const q = query(collection(db, 'proforma_invoices'));
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      try {
        const invs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ProformaInvoice));
        invs.sort((a, b) => (b.number || '').localeCompare(a.number || ''));
        setProformaInvoices(invs);
        
        // Fetch missing customer objects
        const newCustomerIds = invs
          .map(i => i.customer_id)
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
      console.error("Proforma Invoices onSnapshot error:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [customers]);

  const openPaymentModal = (inv: ProformaInvoice) => {
    setSelectedInvoice(inv);
    setIsPaymentModalOpen(true);
  };

  const openShareModal = (inv: ProformaInvoice) => {
    setShareInvoice(inv);
    setIsShareModalOpen(true);
  };

  const deleteInvoice = async (id: string) => {
    if (await askConfirm("Are you sure you want to delete this proforma invoice?")) {
      try {
        const piRef = doc(db, 'proforma_invoices', id);
        const piSnap = await getDoc(piRef);
        if (piSnap.exists()) {
          const piData = piSnap.data();
          const linkedQId = piData.linked_quotation_id || piData.sourceQuotationId;
          if (linkedQId) {
            try {
              const qRef = doc(db, 'quotations', linkedQId);
              const qSnap = await getDoc(qRef);
              if (qSnap.exists()) {
                await updateDoc(qRef, {
                  conversion_status: null,
                  convertedToProforma: null,
                  linked_proforma_id: null,
                  proformaInvoiceId: null,
                  proformaInvoiceNumber: null,
                  status: 'draft'
                });
              }
            } catch (unlinkQErr) {
              console.warn("Could not unlink quotation from proforma invoice:", unlinkQErr);
            }
          }

          const linkedInvId = piData.linked_invoice_id || piData.invoiceId || piData.tax_invoice_id;
          if (linkedInvId) {
            try {
              const invRef = doc(db, 'invoices', linkedInvId);
              const invSnap = await getDoc(invRef);
              if (invSnap.exists()) {
                await updateDoc(invRef, {
                  linked_proforma_id: null,
                  sourceProformaId: null,
                  sourceProformaNumber: null
                });
              }
            } catch (unlinkInvErr) {
              console.warn("Could not unlink tax invoice from proforma invoice:", unlinkInvErr);
            }
          }
        }
        await deleteDoc(piRef);

        try {
          const d = new Date();
          let fyYear = d.getFullYear();
          if (d.getMonth() < 3) fyYear -= 1;
          const { syncSequenceAfterDelete } = await import('../utils/clientBillingCreator');
          await syncSequenceAfterDelete("proforma_invoices", `proforma_sequence_${fyYear}`, `PI/${fyYear}/`);
        } catch (seqError) {
          console.warn("Sequence sync failed after delete:", seqError);
        }
      } catch (err: any) {
        console.error("Error deleting proforma invoice", err);
        notify.error(`Failed to delete proforma invoice: ${err?.message || "Unknown error"}`);
      }
    }
  };

  const handleOpenConvertModal = async (inv: ProformaInvoice) => {
    if (inv.payment_status !== 'paid') {
      const proceed = await askConfirm("Proforma Invoice is not marked as fully paid. Do you still want to proceed with conversion?");
      if (!proceed) return;
    }
    setConvertModalDoc({
      id: inv.id,
      number: inv.number,
      customer_id: inv.customer_id,
      customer_name: customers[inv.customer_id]?.name,
      customer_type: 'gst',
      grand_total: inv.grand_total,
      payment_status: inv.payment_status,
      // Money already received on the proforma carries to the invoice (no longer forced to "paid").
      advance_amount: Math.max(0, (Number(inv.grand_total) || 0) - balanceOf(inv)),
      advance_is_receipt: false,
    });
  };

  const handleConvertedSuccess = (_targetType: 'invoice' | 'proforma' | 'memo', docNumber: string) => {
    notify.success(`Tax Invoice ${docNumber} created successfully!`);
    navigate('/invoices');
  };

  const handleDownloadReport = (options: { type: 'month' | 'fy' | 'custom', format: 'excel' | 'pdf' | 'bulk_pdf', startDate?: Date, endDate?: Date }) => {
    // Export starts from what the filter bar is showing, then applies the export period.
    let filteredInvoices = displayInvoices;

    const now = new Date();
    filteredInvoices = filteredInvoices.filter(inv => {
      const date = inv.created_at ? inv.created_at.toDate() : new Date();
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

    if (filteredInvoices.length === 0) {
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
              for (const item of filteredInvoices) {
                const blob = await downloadPDF(item, customers[item.customer_id] || 'Unknown Customer', 'Proforma Invoice', 'blob', settings);
                if (blob) {
                  const customerName = customers[item.customer_id]?.name || 'Unknown';
                  const filename = `ProformaInvoice_${item.number}_${customerName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
                  zip.file(filename, blob);
                }
              }
              const content = await zip.generateAsync({ type: 'blob' });
              FileSaver.saveAs(content, 'ProformaInvoices_Bulk.zip');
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
      const reportData = filteredInvoices.map(inv => ({
        'Proforma Invoice Number': inv.number,
        'Customer': customers[inv.customer_id]?.name || 'Unknown Customer',
        'Date': inv.created_at ? inv.created_at.toDate().toLocaleDateString('en-IN') : 'Syncing...',
        'Subtotal (₹)': inv.subtotal || 0,
        'Tax Amount (₹)': inv.tax_total || 0,
        'Grand Total (₹)': inv.grand_total || 0,
        'Payment Status': (inv.payment_status || 'unpaid').toUpperCase()
      }));

      const ws = XLSX.utils.json_to_sheet(reportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Proforma Invoices");
      XLSX.writeFile(wb, "Proforma_Invoices_Report.xlsx");
    } else {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text("Proforma Invoices Report", 14, 22);
      doc.setFontSize(11);
      doc.setTextColor(100);
      doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')}`, 14, 30);

      autoTable(doc, {
        startY: 40,
        head: [['Proforma Number', 'Customer', 'Date', 'Grand Total', 'Status']],
        body: filteredInvoices.map(inv => [
          inv.number,
          customers[inv.customer_id]?.name || 'Unknown Customer',
          inv.created_at ? inv.created_at.toDate().toLocaleDateString('en-IN') : 'Syncing...',
          `Rs. ${inv.grand_total?.toLocaleString() || '0'}`,
          (inv.payment_status || 'unpaid').toUpperCase()
        ]),
        theme: 'striped',
      });
      doc.save("Proforma_Invoices_Report.pdf");
    }
  };

  const displayTotals = useMemo(
    () => displayInvoices.reduce((acc, inv) => ({ total: acc.total + (Number(inv.grand_total) || 0), due: acc.due + balanceOf(inv) }), { total: 0, due: 0 }),
    [displayInvoices],
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary-dark">Proforma Invoices</h1>
          <p className="text-secondary mt-1">Manage proforma invoices, tracked by separate sequence.</p>
        </div>
        <div className="flex gap-4 items-center w-full sm:w-auto">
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
          <button onClick={() => navigate('/proforma-invoices/new')} className="neo-btn-primary flex items-center gap-2">
            <Plus size={18} /> New Proforma Invoice
          </button>
        </div>
      </div>

      <FilterBar
        pageKey="proforma-invoices"
        filters={filters}
        fields={filterFields}
        sortOptions={BILL_SORT_OPTIONS}
        defaultSort="date_desc"
        searchPlaceholder="Search proforma no., customer or phone…"
        quickViews={PROFORMA_QUICK_VIEWS}
        summary={
          loading ? null : (
            <>
              Showing {displayInvoices.length} of {proformaInvoices.length} · {formatINR(displayTotals.total)}
              {displayTotals.due > 0 && <span className="text-orange-600"> · To collect {formatINR(displayTotals.due)}</span>}
            </>
          )
        }
      />

      <div className="neo-card overflow-hidden !p-0">
        <div className="overflow-x-auto">
          {/* Desktop Table View */}
          <table className="w-full text-left border-collapse hidden md:table">
            <thead>
              <tr className="bg-transparent border-b border-shadow-darker/10">
                <th className="p-4 font-semibold text-primary-dark">Proforma Number</th>
                <th className="p-4 font-semibold text-primary-dark">Customer</th>
                <th className="p-4 font-semibold text-primary-dark">Date</th>
                <th className="p-4 font-semibold text-primary-dark text-right">Total</th>
                <th className="p-4 font-semibold text-primary-dark text-center">Status</th>
                <th className="p-4 font-semibold text-primary-dark text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-shadow-darker/5">
              {loading ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary">
                  <Loader2 className="animate-spin mx-auto mb-2" /> Loading proforma invoices...
                </td></tr>
              ) : displayInvoices.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary">No proforma invoices found.</td></tr>
              ) : displayInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-shadow-darker/5 transition-colors">
                  <td className="p-4 font-medium text-primary-dark">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>{inv.number}</span>
                      <span className="neo-badge text-primary bg-primary/10 border border-primary/20 text-[10px] px-1.5 py-0.5 font-bold" title={`Active version: v${inv.version || 1}`}>
                        v{inv.version || 1}
                      </span>
                    </div>
                    {inv.versions && inv.versions.length > 1 && (
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        <span className="text-[10px] text-secondary">Revs:</span>
                        {inv.versions.map(v => (
                          <button
                            key={v.versionNumber}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/proforma-invoices/edit/${inv.id}?version=${v.versionNumber}`);
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold transition-all ${
                              v.versionNumber === (inv.version || 1)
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
                  <td className="p-4 text-secondary">{customers[inv.customer_id]?.name || (inv as any).customer_name || 'Loading...'}</td>
                  <td className="p-4 text-secondary">{inv.created_at ? inv.created_at.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Syncing...'}</td>
                  <td className="p-4 text-right font-medium text-primary-dark">
                    <div>₹ {inv.grand_total ? inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}</div>
                    {inv.payment_status !== 'paid' && inv.balance_amount !== undefined && (
                      <div className="text-xs text-orange-600 font-semibold mt-0.5">
                        Bal: ₹ {inv.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    {(inv as any).conversion_status === 'converted' ? (
                      <span className="neo-badge text-success bg-transparent shadow-neo-surface">Converted</span>
                    ) : (
                      <button 
                        onClick={() => openPaymentModal(inv)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        inv.payment_status === 'paid' ? 'bg-green-100 text-green-700 hover:bg-green-200' : inv.payment_status === 'partial' ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200' : 'bg-red-100 text-red-700 hover:bg-red-200'
                      }`}>
                        {inv.payment_status?.toUpperCase() || 'UNPAID'}
                      </button>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <div className="flex justify-center gap-2">
                      {(inv as any).conversion_status !== 'converted' && (
                        <button onClick={() => handleOpenConvertModal(inv)} className="neo-btn !p-2 !px-3 text-primary-dark hover:text-white hover:bg-primary-dark transition-all flex items-center gap-1 text-xs font-bold" title="Convert to Tax Invoice">
                          <Sparkles size={14} /> Convert
                        </button>
                      )}
                      <button onClick={() => navigate(`/proforma-invoices/edit/${inv.id}`)} className="p-2 text-secondary hover:text-primary transition-colors" title="Edit Proforma Invoice"><Edit size={18} /></button>
                      <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Proforma Invoice', 'view', settings)} className="p-2 text-secondary hover:text-primary-dark transition-colors" title="View PDF"><FileText size={18} /></button>
                      <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Proforma Invoice', 'download', settings)} className="p-2 text-secondary hover:text-primary-dark transition-colors" title="Download"><Download size={18} /></button>
                      <button onClick={() => openShareModal(inv)} className="p-2 text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={18} /></button>
                      <button onClick={() => deleteInvoice(inv.id)} className="p-2 text-secondary hover:text-red-600 transition-colors" title="Delete Proforma Invoice"><Trash2 size={18} /></button>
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
                <Loader2 className="animate-spin mx-auto mb-2" /> Loading proforma invoices...
              </div>
            ) : displayInvoices.length === 0 ? (
              <div className="p-8 text-center text-secondary">No proforma invoices found.</div>
            ) : displayInvoices.map((inv) => (
              <div key={inv.id} className="p-4 space-y-3 bg-transparent hover:bg-shadow-darker/5 transition-colors">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-primary-dark text-lg leading-tight">{inv.number}</h3>
                      <span className="neo-badge text-primary bg-primary/10 border border-primary/20 text-[10px] px-1.5 py-0.5 font-bold">
                        v{inv.version || 1}
                      </span>
                    </div>
                    {inv.versions && inv.versions.length > 1 && (
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        <span className="text-[10px] text-secondary">Revs:</span>
                        {inv.versions.map(v => (
                          <button
                            key={v.versionNumber}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/proforma-invoices/edit/${inv.id}?version=${v.versionNumber}`);
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold transition-all ${
                              v.versionNumber === (inv.version || 1)
                                ? 'bg-emerald-600 text-white font-bold'
                                : 'bg-shadow-darker/10 text-secondary'
                            }`}
                          >
                            v{v.versionNumber}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-secondary font-medium mt-0.5">{customers[inv.customer_id]?.name || (inv as any).customer_name || 'Loading...'}</p>
                    <p className="text-xs text-secondary/70 mt-1">
                      {inv.created_at ? inv.created_at.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Syncing...'}
                    </p>
                  </div>
                  <div className="text-right flex flex-col items-end">
                    <div className="font-black text-lg text-primary-dark tracking-tight">
                      ₹ {inv.grand_total ? inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                    </div>
                    <div className="mt-1">
                      {(inv as any).conversion_status === 'converted' ? (
                        <span className="neo-badge text-success bg-transparent shadow-neo-surface">Converted</span>
                      ) : (
                        <button 
                          onClick={() => openPaymentModal(inv)}
                          className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                          inv.payment_status === 'paid' ? 'bg-green-100 text-green-700' : inv.payment_status === 'partial' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                        }`}>
                          {inv.payment_status?.toUpperCase() || 'UNPAID'}
                        </button>
                      )}
                    </div>
                    {inv.payment_status !== 'paid' && inv.balance_amount !== undefined && (
                      <div className="text-xs text-orange-600 font-bold mt-1">
                        Bal: ₹ {inv.balance_amount.toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="flex flex-col gap-2 pt-2 border-t border-shadow-darker/5">
                  {(inv as any).conversion_status !== 'converted' && (
                    <button onClick={() => handleOpenConvertModal(inv)} className="neo-btn !p-2 w-full text-primary-dark hover:text-white hover:bg-primary-dark transition-all flex justify-center items-center gap-1 text-xs font-bold mb-1">
                      <Sparkles size={14} /><span>Convert to Tax Invoice</span>
                    </button>
                  )}
                  <div className="flex items-center gap-1">
                    <button onClick={() => navigate(`/proforma-invoices/edit/${inv.id}`)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary transition-colors"><Edit size={16} /></button>
                    <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Proforma Invoice', 'view', settings)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary-dark transition-colors"><FileText size={16} /></button>
                    <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Proforma Invoice', 'download', settings)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary-dark transition-colors"><Download size={16} /></button>
                    <button onClick={() => openShareModal(inv)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={16} /></button>
                    <button onClick={() => deleteInvoice(inv.id)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-red-600 transition-colors"><Trash2 size={16} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {selectedInvoice && (
        <PaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => {
            setIsPaymentModalOpen(false);
            setSelectedInvoice(null);
          }}
          document={selectedInvoice}
          documentType="proforma_invoice"
          onPaymentUpdated={() => {}}
        />
      )}

      {shareInvoice && (
        <WhatsAppShareModal
          isOpen={isShareModalOpen}
          onClose={() => {
            setIsShareModalOpen(false);
            setShareInvoice(null);
          }}
          document={shareInvoice}
          documentType="Proforma Invoice"
          customer={customers[shareInvoice.customer_id]}
          settings={settings}
        />
      )}

      {convertModalDoc && (
        <ConvertDocumentModal
          isOpen={!!convertModalDoc}
          onClose={() => setConvertModalDoc(null)}
          sourceDoc={convertModalDoc}
          sourceType="proforma"
          onConverted={handleConvertedSuccess}
        />
      )}
    </div>
  );
}
