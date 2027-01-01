import { useEffect, useMemo, useState } from 'react';
import { Plus, FileText, Download, Loader2, User, Trash2, Edit, Share2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { collection, query, orderBy, onSnapshot, doc, getDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import type { CashMemo, Customer } from '../types';
import { downloadPDF } from '../utils/pdfGenerator';
import PaymentModal from '../components/Billing/PaymentModal';
import WhatsAppShareModal from '../components/Billing/WhatsAppShareModal';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { useSettings } from '../contexts/SettingsContext';
import autoTable from 'jspdf-autotable';
import ExportReportModal from '../components/Shared/ExportReportModal';
import FilterBar from '../components/Shared/filters/FilterBar';
import { BILL_SORT_OPTIONS, getBillDate, useListFilters, type FilterField, type QuickView } from '../components/Shared/filters/listFilters';
import { PAYMENT_FIELD, applyBillFilters, balanceOf, createdAtOf, formatINR, matchesPayment, useCreatedByField, useUserNames } from '../components/Shared/filters/billFilters';
import { notify } from '../lib/notify';
import { askConfirm } from '../lib/askConfirm';

const CUSTOMER_KIND_FIELD: FilterField = {
  type: 'select',
  key: 'kind',
  label: 'Customer',
  allLabel: 'All customers',
  options: [
    { value: 'walk_in', label: 'Walk-in' },
    { value: 'named', label: 'Saved customer' },
  ],
};
const AMOUNT_FIELD: FilterField = { type: 'amount', key: 'amount', label: 'Amount' };
const MEMO_QUICK_VIEWS: QuickView[] = [
  { id: 'today', label: 'Today', params: { date: 'today' } },
  { id: 'month', label: 'This month', params: { date: 'month' } },
  { id: 'collect', label: 'Money to collect', params: { pay: 'due' } },
  { id: 'walk_in', label: 'Walk-in', params: { kind: 'walk_in' } },
];
// Changing the status from the list keeps a recorded advance for "partial";
// only "unpaid" clears it and "paid" fills it to the total.
const memoStatusMoney = (memo: CashMemo, status: string) => {
  const total = Number(memo.grand_total) || 0;
  if (status === 'paid') return { advance_amount: total, balance_amount: 0 };
  if (status === 'unpaid') return { advance_amount: 0, balance_amount: total };
  const advance = Math.min(total, Math.max(0, Number((memo as any).advance_amount) || 0));
  return { advance_amount: advance, balance_amount: Math.max(0, total - advance) };
};

const isWalkIn = (m: CashMemo) => m.customer_id === 'walk_in' || !!(m as any).walk_in_customer;

export default function CashMemos() {
  const navigate = useNavigate();
  const [memos, setMemos] = useState<CashMemo[]>([]);
  const [customers, setCustomers] = useState<Record<string, Customer>>({});
  const [loading, setLoading] = useState(true);
  const [selectedMemo, setSelectedMemo] = useState<CashMemo | null>(null);
  const [shareMemo, setShareMemo] = useState<CashMemo | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const { settings } = useSettings();

  const userNames = useUserNames();
  const createdByField = useCreatedByField(memos, userNames);
  const filterFields: FilterField[] = useMemo(() => [PAYMENT_FIELD, CUSTOMER_KIND_FIELD, AMOUNT_FIELD, createdByField], [createdByField]);
  const filters = useListFilters({ fields: filterFields, defaultSort: 'date_desc', legacySearchKeys: ['customer'] });
  const { values: filterValues, dateRange } = filters;

  // Newest memo first by default: today's memos on top, yesterday's below.
  const displayMemos = useMemo(
    () =>
      applyBillFilters(memos, filterValues, dateRange, {
        date: (m) => getBillDate(m),
        created: createdAtOf,
        number: (m) => m.number || '',
        amount: (m) => Number(m.grand_total) || 0,
        searchText: (m) => [customers[m.customer_id]?.name, customers[m.customer_id]?.phone, m.customer_name, (m as any).customer_phone],
        match: (m, v) => {
          if (!matchesPayment(m.payment_status, v.pay)) return false;
          if (v.kind === 'walk_in' && !isWalkIn(m)) return false;
          if (v.kind === 'named' && isWalkIn(m)) return false;
          if (v.by && m.created_by !== v.by) return false;
          return true;
        },
      }),
    [memos, customers, filterValues, dateRange],
  );

  const getMemoDate = (memo: CashMemo): Date => {
    const custom = (memo as any).custom_date || (memo as any).date;
    if (custom) {
      const d = new Date(custom);
      if (!isNaN(d.getTime())) return d;
    }
    return memo.created_at?.toDate ? memo.created_at.toDate() : new Date();
  };

  const formatMemoDate = (memo: CashMemo): string => {
    const custom = (memo as any).custom_date || (memo as any).date;
    if (custom) {
      const d = new Date(custom);
      if (!isNaN(d.getTime())) return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    return memo.created_at?.toDate ? memo.created_at.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Syncing...';
  };

  useEffect(() => {
    if (!db) return;
    // Listening to the new dedicated cash_memos collection (Choice 2b)
    const q = query(collection(db, 'cash_memos'), orderBy('number', 'asc'));
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      try {
        const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CashMemo));
        setMemos(docs);
        
        // Fetch missing customer objects (skipping walk-in customers)
        const newCustomerIds = docs
          .map(m => m.customer_id)
          .filter(id => id && id !== 'walk_in' && !customers[id]);
        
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
        console.error("Cash Memos Fetch Error:", err);
      } finally {
        setLoading(false);
      }
    }, (error) => {
      console.error("Cash Memos onSnapshot error:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [customers]);

  const deleteCashMemo = async (id: string) => {
    if (await askConfirm("Are you sure you want to delete this cash memo?")) {
      try {
        const memoRef = doc(db, 'cash_memos', id);
        const memoSnap = await getDoc(memoRef);
        if (memoSnap.exists()) {
          const memoData = memoSnap.data();
          const linkedQId = memoData.linked_quotation_id || memoData.sourceQuotationId;
          if (linkedQId) {
            try {
              const qRef = doc(db, 'quotations', linkedQId);
              const qSnap = await getDoc(qRef);
              if (qSnap.exists()) {
                await updateDoc(qRef, {
                  conversion_status: null,
                  convertedToCashMemo: null,
                  linked_memo_id: null,
                  status: 'draft'
                });
              }
            } catch (unlinkErr) {
              console.warn("Could not unlink quotation from cash memo:", unlinkErr);
            }
          }
        }
        await deleteDoc(memoRef);

        try {
          const d = new Date();
          let fyYear = d.getFullYear();
          if (d.getMonth() < 3) fyYear -= 1;
          const { syncSequenceAfterDelete } = await import('../utils/clientBillingCreator');
          await syncSequenceAfterDelete("cash_memos", `memo_sequence_${fyYear}`, `MEMO/${fyYear}/`);
        } catch (seqErr) {
          console.warn("Sequence sync failed after delete:", seqErr);
        }
      } catch (err: any) {
        console.error("Error deleting cash memo", err);
        notify.error(`Failed to delete cash memo: ${err?.message || "Unknown error"}`);
      }
    }
  };

  const openPaymentModal = (memo: CashMemo) => {
    setSelectedMemo(memo);
    setIsPaymentModalOpen(true);
  };

  const openShareModal = (memo: CashMemo) => {
    setShareMemo(memo);
    setIsShareModalOpen(true);
  };

  const handleVoiceCashMemo = (customerName: string | null, items: any[], customerType?: string | null) => {
    navigate('/cash-memos/new', { state: { voiceData: { customerName, items, customerType } } });
  };

  const handleDownloadReport = (options: { type: 'month' | 'fy' | 'custom', format: 'excel' | 'pdf' | 'bulk_pdf', startDate?: Date, endDate?: Date }) => {
    // Export starts from what the filter bar is showing, then applies the export period.
    let filteredMemos = displayMemos;

    const now = new Date();
    filteredMemos = filteredMemos.filter(memo => {
      const date = getMemoDate(memo);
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

    if (filteredMemos.length === 0) {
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
              for (const item of filteredMemos) {
                const blob = await downloadPDF(item, customers[item.customer_id] || 'Unknown Customer', 'Cash Memo', 'blob', settings);
                if (blob) {
                  const customerName = customers[item.customer_id]?.name || item.customer_name || 'Unknown';
                  const filename = `CashMemo_${item.number}_${customerName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
                  zip.file(filename, blob);
                }
              }
              const content = await zip.generateAsync({ type: 'blob' });
              FileSaver.saveAs(content, 'CashMemos_Bulk.zip');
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
      const reportData = filteredMemos.map(memo => ({
        'Memo Number': memo.number,
        'Customer': memo.walk_in_customer ? (memo.customer_name || 'Walk-in Customer') : (customers[memo.customer_id]?.name || 'Unknown Customer'),
        'Date': formatMemoDate(memo),
        'Subtotal (₹)': memo.subtotal || 0,
        'Grand Total (₹)': memo.grand_total || 0,
        'Payment Status': (memo.payment_status || 'unpaid').toUpperCase()
      }));

      const ws = XLSX.utils.json_to_sheet(reportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Cash Memos");
      XLSX.writeFile(wb, "Cash_Memos_Report.xlsx");
    } else {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text("Cash Memos Report", 14, 22);
      doc.setFontSize(11);
      doc.setTextColor(100);
      doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')}`, 14, 30);

      autoTable(doc, {
        startY: 40,
        head: [['Memo #', 'Customer', 'Date', 'Grand Total', 'Status']],
        body: filteredMemos.map(memo => [
          memo.number,
          memo.walk_in_customer ? (memo.customer_name || 'Walk-in Customer') : (customers[memo.customer_id]?.name || 'Unknown Customer'),
          formatMemoDate(memo),
          `Rs. ${memo.grand_total?.toLocaleString() || '0'}`,
          (memo.payment_status || 'unpaid').toUpperCase()
        ]),
        theme: 'striped',
      });
      doc.save("Cash_Memos_Report.pdf");
    }
  };

  const displayTotals = useMemo(
    () => displayMemos.reduce((acc, m) => ({ total: acc.total + (Number(m.grand_total) || 0), due: acc.due + balanceOf(m) }), { total: 0, due: 0 }),
    [displayMemos],
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary-dark">Cash Memos</h1>
          <p className="text-secondary mt-1">Non-GST quick billing with separate sequential numbering.</p>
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
          <button onClick={() => navigate('/cash-memos/new')} className="neo-btn-primary flex items-center gap-2">
            <Plus size={18} /> New Cash Memo
          </button>
        </div>
      </div>

      <FilterBar
        pageKey="cash-memos"
        filters={filters}
        fields={filterFields}
        sortOptions={BILL_SORT_OPTIONS}
        defaultSort="date_desc"
        searchPlaceholder="Search memo no., customer or phone…"
        quickViews={MEMO_QUICK_VIEWS}
        summary={
          loading ? null : (
            <>
              Showing {displayMemos.length} of {memos.length} · {formatINR(displayTotals.total)}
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
                <th className="p-4 font-semibold text-primary-dark">Cash Memo Number</th>
                <th className="p-4 font-semibold text-primary-dark">Customer / Type</th>
                <th className="p-4 font-semibold text-primary-dark">Date</th>
                <th className="p-4 font-semibold text-primary-dark text-right">Amount</th>
                <th className="p-4 font-semibold text-primary-dark text-center">Status</th>
                <th className="p-4 font-semibold text-primary-dark text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-shadow-darker/5">
              {loading ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary">
                  <Loader2 className="animate-spin mx-auto mb-2" /> Indexing memos...
                </td></tr>
              ) : displayMemos.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-secondary">No cash memos found.</td></tr>
              ) : displayMemos.map((memo) => (
                <tr key={memo.id} className="hover:bg-shadow-darker/5 transition-colors">
                  <td className="p-4 font-medium text-primary-dark">{memo.number}</td>
                  <td className="p-4 text-secondary">
                    {memo.customer_id === 'walk_in' ? (
                      <span className="flex items-center gap-2 italic text-secondary/70">
                        <User size={14} /> {memo.customer_name || 'Walk-in Customer'}
                      </span>
                    ) : (
                      customers[memo.customer_id]?.name || 'Loading Profile...'
                    )}
                  </td>
                  <td className="p-4 text-secondary">{formatMemoDate(memo)}</td>
                  <td className="p-4 text-right font-medium text-primary-dark">
                    ₹ {memo.grand_total ? memo.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                  </td>
                  <td className="p-4 text-center">
                    <select 
                      value={memo.payment_status || 'unpaid'}
                      onChange={async (e) => {
                        const newStatus = e.target.value;
                        const isPaid = newStatus === 'paid';
                        try {
                          await updateDoc(doc(db, 'cash_memos', memo.id), {
                            payment_status: newStatus,
                            payment_date: isPaid ? new Date().toISOString().split('T')[0] : null,
                            ...memoStatusMoney(memo, newStatus),
                          });
                        } catch (err) {
                          console.error("Failed to update status:", err);
                          notify.error("Failed to update payment status.");
                        }
                      }}
                      className={`px-2 py-1 rounded-full text-xs font-semibold cursor-pointer border-none focus:ring-2 focus:ring-primary bg-transparent ${
                        memo.payment_status === 'paid' ? 'bg-green-100 text-green-700' : memo.payment_status === 'partial' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                      }`}
                    >
                      <option value="unpaid">UNPAID</option>
                      <option value="paid">PAID</option>
                      <option value="partial">PARTIAL</option>
                    </select>
                  </td>
                  <td className="p-4 text-center">
                    <div className="flex justify-center items-center gap-2">
                      <button onClick={() => navigate(`/cash-memos/edit/${memo.id}`)} className="p-2 text-secondary hover:text-primary transition-colors" title="Edit Cash Memo"><Edit size={18} /></button>
                      <button onClick={() => downloadPDF(memo, customers[memo.customer_id] || memo.customer_name || 'Walk-in Customer', 'Cash Memo', 'view', settings)} className="p-2 text-secondary hover:text-primary-dark transition-colors" title="View PDF"><FileText size={18} /></button>
                      <button onClick={() => downloadPDF(memo, customers[memo.customer_id] || memo.customer_name || 'Walk-in Customer', 'Cash Memo', 'download', settings)} className="p-2 text-secondary hover:text-primary-dark transition-colors" title="Download"><Download size={18} /></button>
                      <button onClick={() => openShareModal(memo)} className="p-2 text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={18} /></button>
                      <button onClick={() => deleteCashMemo(memo.id)} className="p-2 text-secondary hover:text-red-600 transition-colors" title="Delete Cash Memo"><Trash2 size={18} /></button>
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
                <Loader2 className="animate-spin mx-auto mb-2" /> Indexing memos...
              </div>
            ) : displayMemos.length === 0 ? (
              <div className="p-8 text-center text-secondary">No cash memos found.</div>
            ) : displayMemos.map((memo) => (
              <div key={memo.id} className="p-4 space-y-3 bg-transparent hover:bg-shadow-darker/5 transition-colors">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-primary-dark text-lg leading-tight">{memo.number}</h3>
                    <p className="text-secondary font-medium mt-0.5">
                      {memo.customer_id === 'walk_in' ? (
                        <span className="flex items-center gap-1 italic"><User size={12} /> {memo.customer_name || 'Walk-in Customer'}</span>
                      ) : (
                        customers[memo.customer_id]?.name || 'Loading Profile...'
                      )}
                    </p>
                    <p className="text-xs text-secondary/70 mt-1">
                      {formatMemoDate(memo)}
                    </p>
                  </div>
                  <div className="text-right flex flex-col items-end gap-1">
                    <div className="font-black text-lg text-primary-dark tracking-tight">
                      ₹ {memo.grand_total ? memo.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                    </div>
                    <select 
                      value={memo.payment_status || 'unpaid'}
                      onChange={async (e) => {
                        const newStatus = e.target.value;
                        const isPaid = newStatus === 'paid';
                        try {
                          await updateDoc(doc(db, 'cash_memos', memo.id), {
                            payment_status: newStatus,
                            payment_date: isPaid ? new Date().toISOString().split('T')[0] : null,
                            ...memoStatusMoney(memo, newStatus),
                          });
                        } catch (err) {
                          notify.error("Failed to update payment status.");
                        }
                      }}
                      className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none bg-transparent ${
                        memo.payment_status === 'paid' ? 'bg-green-100 text-green-700' : memo.payment_status === 'partial' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                      }`}
                    >
                      <option value="unpaid">UNPAID</option>
                      <option value="paid">PAID</option>
                      <option value="partial">PARTIAL</option>
                    </select>
                  </div>
                </div>
                
                <div className="flex items-center gap-1 pt-2 border-t border-shadow-darker/5">
                  <button onClick={() => navigate(`/cash-memos/edit/${memo.id}`)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary transition-colors" title="Edit"><Edit size={16} /></button>
                  <button onClick={() => downloadPDF(memo, customers[memo.customer_id] || memo.customer_name || 'Walk-in Customer', 'Cash Memo', 'view', settings)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary-dark transition-colors" title="View PDF"><FileText size={16} /></button>
                  <button onClick={() => downloadPDF(memo, customers[memo.customer_id] || memo.customer_name || 'Walk-in Customer', 'Cash Memo', 'download', settings)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-primary-dark transition-colors" title="Download"><Download size={16} /></button>
                  <button onClick={() => openShareModal(memo)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-emerald-700 transition-colors" title="Share via WhatsApp"><Share2 size={16} /></button>
                  <button onClick={() => deleteCashMemo(memo.id)} className="flex-1 flex justify-center py-2 bg-shadow-darker/5 rounded-lg text-secondary hover:text-red-600 transition-colors" title="Delete"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {selectedMemo && (
        <PaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => {
            setIsPaymentModalOpen(false);
            setSelectedMemo(null);
          }}
          document={selectedMemo}
          documentType="cash_memo"
          onPaymentUpdated={() => {}}
        />
      )}

      {shareMemo && (
        <WhatsAppShareModal
          isOpen={isShareModalOpen}
          onClose={() => {
            setIsShareModalOpen(false);
            setShareMemo(null);
          }}
          document={shareMemo}
          documentType="Cash Memo"
          customer={customers[shareMemo.customer_id] || shareMemo.customer_name}
          settings={settings}
        />
      )}
    </div>
  );
}

