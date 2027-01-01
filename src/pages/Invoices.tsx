import { useEffect, useMemo, useState } from 'react';
import { Plus, FileText, Download, Loader2, Trash2, Edit, Share2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { collection, query, orderBy, onSnapshot, doc, getDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import type { Invoice, Customer } from '../types';
import { downloadPDF } from '../utils/pdfGenerator';
import PaymentModal from '../components/Billing/PaymentModal';
import WhatsAppShareModal from '../components/Billing/WhatsAppShareModal';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { useSettings } from '../contexts/SettingsContext';
import autoTable from 'jspdf-autotable';
import ExportReportModal from '../components/Shared/ExportReportModal';
import FilterBar from '../components/Shared/filters/FilterBar';
import { BILL_SORT_OPTIONS, getBillDate, norm, useListFilters, type FilterField, type QuickView } from '../components/Shared/filters/listFilters';
import { PAYMENT_FIELD, applyBillFilters, balanceOf, createdAtOf, formatINR, matchesPayment, useCreatedByField, useUserNames } from '../components/Shared/filters/billFilters';
import { notify } from '../lib/notify';
import { askConfirm } from '../lib/askConfirm';

const INVOICE_STATUS_FIELD: FilterField = {
  type: 'select',
  key: 'status',
  label: 'Bill status',
  allLabel: 'Any bill status',
  options: [
    { value: 'finalized', label: 'Finalized' },
    { value: 'draft', label: 'Draft' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'not_cancelled', label: 'Not cancelled' },
  ],
};
const AMOUNT_FIELD: FilterField = { type: 'amount', key: 'amount', label: 'Amount' };
const INVOICE_QUICK_VIEWS: QuickView[] = [
  { id: 'today', label: 'Today', params: { date: 'today' } },
  { id: 'month', label: 'This month', params: { date: 'month' } },
  { id: 'collect', label: 'Money to collect', params: { pay: 'due' } },
  { id: 'collect_month', label: 'To collect · this month', params: { pay: 'due', date: 'month' } },
  { id: 'cancelled', label: 'Cancelled', params: { status: 'cancelled' } },
];

export default function Invoices() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Record<string, Customer>>({});
  const [loading, setLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [shareInvoice, setShareInvoice] = useState<Invoice | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const { settings } = useSettings();

  const userNames = useUserNames();
  const createdByField = useCreatedByField(invoices, userNames);
  const filterFields: FilterField[] = useMemo(() => [PAYMENT_FIELD, INVOICE_STATUS_FIELD, AMOUNT_FIELD, createdByField], [createdByField]);
  const filters = useListFilters({ fields: filterFields, defaultSort: 'date_desc', legacySearchKeys: ['customer'] });
  const { values: filterValues, dateRange } = filters;

  // Newest bill first by default: today's bills on top, yesterday's below.
  const displayInvoices = useMemo(
    () =>
      applyBillFilters(invoices, filterValues, dateRange, {
        date: (inv) => getBillDate(inv),
        created: createdAtOf,
        number: (inv) => inv.number || '',
        amount: (inv) => Number(inv.grand_total) || 0,
        searchText: (inv) => [customers[inv.customer_id]?.name, customers[inv.customer_id]?.phone, (inv as any).customer_name],
        match: (inv, v) => {
          if (!matchesPayment(inv.payment_status, v.pay)) return false;
          if (v.status === 'not_cancelled' ? inv.status === 'cancelled' : v.status && norm(inv.status || 'finalized') !== v.status) return false;
          if (v.by && inv.created_by !== v.by) return false;
          return true;
        },
      }),
    [invoices, customers, filterValues, dateRange],
  );

  const getInvoiceDate = (inv: Invoice): Date => {
    const custom = (inv as any).custom_date || (inv as any).date;
    if (custom) {
      const d = new Date(custom);
      if (!isNaN(d.getTime())) return d;
    }
    return inv.created_at?.toDate ? inv.created_at.toDate() : new Date();
  };

  const formatInvoiceDate = (inv: Invoice): string => {
    const custom = (inv as any).custom_date || (inv as any).date;
    if (custom) {
      const d = new Date(custom);
      if (!isNaN(d.getTime())) return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    return inv.created_at ? inv.created_at.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Syncing...';
  };

  useEffect(() => {
    if (!db) return;
    const q = query(collection(db, 'invoices'), orderBy('number', 'asc'));
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      try {
        const invs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Invoice));
        setInvoices(invs);
        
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
      console.error("Invoices onSnapshot error:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [customers]);

  const openPaymentModal = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setIsPaymentModalOpen(true);
  };

  const openShareModal = (inv: Invoice) => {
    setShareInvoice(inv);
    setIsShareModalOpen(true);
  };

  const deleteInvoice = async (id: string) => {
    if (await askConfirm("Are you sure you want to delete this invoice?")) {
      try {
        const invRef = doc(db, 'invoices', id);
        const invSnap = await getDoc(invRef);
        if (invSnap.exists()) {
          const invData = invSnap.data();
          if (invData.linked_proforma_id) {
            try {
              const pRef = doc(db, 'proforma_invoices', invData.linked_proforma_id);
              const pSnap = await getDoc(pRef);
              if (pSnap.exists()) {
                await updateDoc(pRef, {
                  conversion_status: null,
                  linked_invoice_id: null,
                  status: 'draft'
                });
              }
            } catch (pErr) {
              console.warn("Could not unlink proforma invoice (may be permissions), continuing...", pErr);
            }
          }
        }
        await deleteDoc(invRef);

        try {
          const d = new Date();
          let fyYear = d.getFullYear();
          if (d.getMonth() < 3) fyYear -= 1;
          const { syncSequenceAfterDelete } = await import('../utils/clientBillingCreator');
          await syncSequenceAfterDelete("invoices", `invoice_sequence_${fyYear}`, `ECO/${fyYear}/`);
        } catch (seqError) {
          console.warn("Sequence sync failed after delete, continuing...", seqError);
        }
      } catch (err: any) {
        console.error("Error deleting invoice", err);
        notify.error(`Failed to delete invoice: ${err.message || "Unknown Error"}`);
      }
    }
  };

  const handleVoiceInvoice = (customerName: string | null, items: any[], customerType?: string | null) => {
    navigate('/invoices/new', { state: { voiceData: { customerName, items, customerType } } });
  };

  const handleDownloadReport = (options: { type: 'month' | 'fy' | 'custom', format: 'excel' | 'pdf' | 'bulk_pdf', startDate?: Date, endDate?: Date }) => {
    // Export starts from what the filter bar is showing, then applies the export period.
    let filteredInvoices = displayInvoices;

    const now = new Date();
    filteredInvoices = filteredInvoices.filter(inv => {
      const date = getInvoiceDate(inv);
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
                const blob = await downloadPDF(item, customers[item.customer_id] || 'Unknown Customer', 'Invoice', 'blob', settings);
                if (blob) {
                  const customerName = customers[item.customer_id]?.name || 'Unknown';
                  const filename = `Invoice_${item.number}_${customerName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
                  zip.file(filename, blob);
                }
              }
              const content = await zip.generateAsync({ type: 'blob' });
              FileSaver.saveAs(content, 'Invoices_Bulk.zip');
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
        'Invoice Number': inv.number,
        'Customer': customers[inv.customer_id]?.name || 'Unknown Customer',
        'Date': formatInvoiceDate(inv),
        'Subtotal (₹)': inv.subtotal || 0,
        'Tax Amount (₹)': inv.tax_total || 0,
        'Grand Total (₹)': inv.grand_total || 0,
        'Payment Status': (inv.payment_status || 'unpaid').toUpperCase()
      }));

      const ws = XLSX.utils.json_to_sheet(reportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Invoices");
      XLSX.writeFile(wb, "Invoices_Report.xlsx");
    } else {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text("Invoices Report", 14, 22);
      doc.setFontSize(11);
      doc.setTextColor(100);
      doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')}`, 14, 30);

      autoTable(doc, {
        startY: 40,
        head: [['Invoice #', 'Customer', 'Date', 'Grand Total', 'Status']],
        body: filteredInvoices.map(inv => [
          inv.number,
          customers[inv.customer_id]?.name || 'Unknown Customer',
          formatInvoiceDate(inv),
          `Rs. ${inv.grand_total?.toLocaleString() || '0'}`,
          (inv.payment_status || 'unpaid').toUpperCase()
        ]),
        theme: 'striped',
      });
      doc.save("Invoices_Report.pdf");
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
          <h1 className="text-3xl font-semibold tracking-tight text-primary-dark">Invoices</h1>
          <p className="text-secondary mt-1">Manage official tax invoices, tracked by FY sequence.</p>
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
          <button onClick={() => navigate('/invoices/new')} className="neo-btn-primary flex items-center gap-2">
            <Plus size={18} /> New Invoice
          </button>
        </div>
      </div>

      <FilterBar
        pageKey="invoices"
        filters={filters}
        fields={filterFields}
        sortOptions={BILL_SORT_OPTIONS}
        defaultSort="date_desc"
        searchPlaceholder="Search invoice no., customer or phone…"
        quickViews={INVOICE_QUICK_VIEWS}
        summary={
          loading ? null : (
            <>
              Showing {displayInvoices.length} of {invoices.length} · {formatINR(displayTotals.total)}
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
                <th className="p-4 font-semibold text-primary-dark">Invoice Number</th>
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
                  <Loader2 className="animate-spin mx-auto mb-2" /> Loading invoices...
                </td></tr>
              ) : displayInvoices.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary">No invoices found.</td></tr>
              ) : displayInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-shadow-darker/5 transition-colors">
                  <td className="p-4 font-medium text-primary-dark">{inv.number}</td>
                  <td className="p-4 text-secondary">{customers[inv.customer_id]?.name || 'Loading...'}</td>
                  <td className="p-4 text-secondary">{formatInvoiceDate(inv)}</td>
                  <td className="p-4 text-right font-medium text-primary-dark">
                    <div>₹ {inv.grand_total ? inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}</div>
                    {inv.payment_status !== 'paid' && inv.balance_amount !== undefined && (
                      <div className="text-xs text-orange-600 font-semibold mt-0.5">
                        Bal: ₹ {inv.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <button 
                      onClick={() => openPaymentModal(inv)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      inv.payment_status === 'paid' ? 'bg-green-100 text-green-700 hover:bg-green-200' : inv.payment_status === 'partial' ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200' : 'bg-red-100 text-red-700 hover:bg-red-200'
                    }`}>
                      {inv.payment_status?.toUpperCase() || 'UNPAID'}
                    </button>
                  </td>
                  <td className="p-4 text-center">
                    <div className="flex justify-center gap-2">
                      <button onClick={() => navigate(`/invoices/edit/${inv.id}`)} className="p-2 text-secondary hover:text-primary transition-colors" title="Edit Invoice"><Edit size={18} /></button>
                      <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Invoice', 'view', settings)} className="p-2 text-secondary hover:text-primary-dark transition-colors" title="View PDF"><FileText size={18} /></button>
                      <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Invoice', 'download', settings)} className="p-2 text-secondary hover:text-primary-dark transition-colors" title="Download"><Download size={18} /></button>
                      <button onClick={() => openShareModal(inv)} className="p-2 text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={18} /></button>
                      <button onClick={() => deleteInvoice(inv.id)} className="p-2 text-secondary hover:text-red-600 transition-colors" title="Delete Invoice"><Trash2 size={18} /></button>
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
                <Loader2 className="animate-spin mx-auto mb-2" /> Loading invoices...
              </div>
            ) : displayInvoices.length === 0 ? (
              <div className="p-8 text-center text-secondary">No invoices found.</div>
            ) : displayInvoices.map((inv) => (
              <div key={inv.id} className="p-4 space-y-3 bg-transparent hover:bg-shadow-darker/5 transition-colors">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-primary-dark text-lg leading-tight">{inv.number}</h3>
                    <p className="text-secondary font-medium mt-0.5">{customers[inv.customer_id]?.name || 'Loading...'}</p>
                    <p className="text-xs text-secondary/70 mt-1">
                      {formatInvoiceDate(inv)}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="font-black text-lg text-primary-dark tracking-tight">
                      ₹ {inv.grand_total ? inv.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                    </div>
                    <button 
                      onClick={() => openPaymentModal(inv)}
                      className={`mt-1 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                      inv.payment_status === 'paid' ? 'bg-green-100 text-green-700' : inv.payment_status === 'partial' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                    }`}>
                      {inv.payment_status?.toUpperCase() || 'UNPAID'}
                    </button>
                    {inv.payment_status !== 'paid' && inv.balance_amount !== undefined && (
                      <div className="text-xs text-orange-600 font-bold mt-1">
                        Bal: ₹ {inv.balance_amount.toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="flex items-center gap-1 pt-2 border-t border-shadow-darker/5">
                  <button onClick={() => navigate(`/invoices/edit/${inv.id}`)} className="flex-1 flex justify-center py-2 text-secondary hover:text-primary transition-colors" title="Edit Invoice"><Edit size={18} /></button>
                  <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Invoice', 'view', settings)} className="flex-1 flex justify-center py-2 text-secondary hover:text-primary-dark transition-colors" title="View PDF"><FileText size={18} /></button>
                  <button onClick={() => downloadPDF(inv, customers[inv.customer_id] || 'Unknown Customer', 'Invoice', 'download', settings)} className="flex-1 flex justify-center py-2 text-secondary hover:text-primary-dark transition-colors" title="Download"><Download size={18} /></button>
                  <button onClick={() => openShareModal(inv)} className="flex-1 flex justify-center py-2 text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={18} /></button>
                  <button onClick={() => deleteInvoice(inv.id)} className="flex-1 flex justify-center py-2 text-secondary hover:text-red-600 transition-colors" title="Delete Invoice"><Trash2 size={18} /></button>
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
          documentType="invoice"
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
          documentType="Invoice"
          customer={customers[shareInvoice.customer_id]}
          settings={settings}
        />
      )}
    </div>
  );
}

