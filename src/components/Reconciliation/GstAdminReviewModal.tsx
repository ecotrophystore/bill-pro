import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  Send,
  Loader2,
  FileCheck2,
  FileText,
  AlertCircle,
  Building,
  CheckCircle2,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Receipt,
  Mail,
  Clock,
  Filter
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  type GstReconciliationPackage,
  type GstInvoiceItem
} from '../../utils/reconciliationEngine';
import { approveAndForwardGstToAuditor, dispatchGstAdminReviewEmail } from '../../services/reconciliationService';

interface GstAdminReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  pkg: GstReconciliationPackage | null;
  reviewRecord?: any;
  defaultAdminEmail?: string;
  defaultAuditorEmail?: string;
  companyName?: string;
  onApproved?: () => void;
}

export function GstAdminReviewModal({
  isOpen,
  onClose,
  pkg,
  reviewRecord,
  defaultAdminEmail = '',
  defaultAuditorEmail = '',
  companyName = 'EcoTrophy Innovations',
  onApproved
}: GstAdminReviewModalProps) {
  const [activeTab, setActiveTab] = useState<'sales' | 'purchases'>('sales');
  const [auditorEmail, setAuditorEmail] = useState(defaultAuditorEmail);
  const [adminNotes, setAdminNotes] = useState('');
  const [isApproving, setIsApproving] = useState(false);
  const [isResendingReview, setIsResendingReview] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  useEffect(() => {
    if (defaultAuditorEmail) {
      setAuditorEmail(defaultAuditorEmail);
    }
  }, [defaultAuditorEmail]);

  if (!isOpen || !pkg) return null;

  const isAlreadyForwarded = reviewRecord?.status === 'forwarded_to_auditor';
  const fmt = (n: number) =>
    `₹${(Number(n) || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;

  const filterItems = (items: GstInvoiceItem[]) => {
    if (!searchFilter.trim()) return items;
    const q = searchFilter.toLowerCase();
    return items.filter(
      (item) =>
        item.invoiceNumber.toLowerCase().includes(q) ||
        item.partyName.toLowerCase().includes(q) ||
        item.partyGstin.toLowerCase().includes(q)
    );
  };

  const visibleSales = filterItems(pkg.salesGstInvoices);
  const visiblePurchases = filterItems(pkg.purchaseGstInvoices);

  const handleApproveAndForward = async () => {
    if (!auditorEmail.trim() || !auditorEmail.includes('@')) {
      toast.error('Please enter a valid Auditor / CA email address.');
      return;
    }

    if (
      !window.confirm(
        `Confirm approval: Forward ${pkg.salesSummary.count} GST sales invoices and ${pkg.purchaseSummary.count} GST purchase invoices for ${pkg.monthLabel} to auditor (${auditorEmail})?`
      )
    ) {
      return;
    }

    setIsApproving(true);
    try {
      const res = await approveAndForwardGstToAuditor({
        pkg,
        auditorEmail: auditorEmail.trim(),
        approvedBy: defaultAdminEmail || 'Admin',
        notes: adminNotes.trim(),
        companyName
      });

      if (res.success) {
        toast.success(res.message);
        onApproved?.();
        onClose();
      } else {
        toast.error(res.message);
      }
    } catch (err: any) {
      toast.error(err.message || 'Approval and forwarding failed');
    } finally {
      setIsApproving(false);
    }
  };

  const handleResendAdminReview = async () => {
    if (!defaultAdminEmail) {
      toast.error('No admin email configured.');
      return;
    }
    setIsResendingReview(true);
    try {
      const res = await dispatchGstAdminReviewEmail({
        pkg,
        adminEmail: defaultAdminEmail,
        companyName,
        forceManual: true
      });
      if (res.status === 'sent') {
        toast.success(`Review email re-sent to admin (${defaultAdminEmail}).`);
      } else {
        toast(res.message);
      }
    } finally {
      setIsResendingReview(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-surface border border-shadow-darker/20 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-neo-raised overflow-hidden">
        
        {/* Header */}
        <div className="p-6 border-b border-shadow-darker/10 bg-shadow-darker/5 flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-primary/10 text-primary-dark">
                <FileCheck2 size={22} />
              </span>
              <div>
                <h2 className="text-xl font-black text-primary-dark tracking-tight">
                  GST Invoices Review & Auditor Dispatch
                </h2>
                <p className="text-xs text-secondary mt-0.5">
                  Statement Period: <strong className="text-primary-dark">{pkg.monthLabel}</strong> • Separated & Filtered for GST Filing
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isAlreadyForwarded ? (
              <span className="px-3 py-1.5 rounded-full text-xs font-bold bg-success/15 text-success border border-success/30 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Approved & Forwarded to Auditor
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-full text-xs font-bold bg-warning/15 text-warning border border-warning/30 flex items-center gap-1.5">
                <Clock size={14} /> Pending Admin Approval
              </span>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-secondary hover:text-primary-dark hover:bg-shadow-darker/10 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Status Callout */}
        <div className="px-6 py-3 bg-primary/5 border-b border-shadow-darker/10 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-primary-dark">
            <AlertCircle size={15} className="text-primary shrink-0" />
            <span>
              {isAlreadyForwarded ? (
                <>This GST invoice package was officially approved and forwarded to the auditor on <strong>{reviewRecord?.approvedAt ? new Date(reviewRecord.approvedAt?.seconds ? reviewRecord.approvedAt.seconds * 1000 : reviewRecord.approvedAt).toLocaleDateString('en-IN') : 'N/A'}</strong>.</>
              ) : (
                <>Only invoices that include GST are separated here. <strong>Auditor forwarding is held until you approve below.</strong> Non-GST cash memos ({pkg.nonGstSalesCount}) and exempt bills ({pkg.nonGstPurchaseCount}) are excluded.</>
              )}
            </span>
          </div>
          {!isAlreadyForwarded && defaultAdminEmail && (
            <button
              type="button"
              disabled={isResendingReview}
              onClick={handleResendAdminReview}
              className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 shrink-0 ml-4"
            >
              {isResendingReview ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} />}
              Re-send Admin Email
            </button>
          )}
        </div>

        {/* KPI Cards */}
        <div className="p-6 border-b border-shadow-darker/10 grid grid-cols-1 md:grid-cols-3 gap-4 bg-shadow-darker/5">
          <div className="neo-card !p-4 border-l-4 border-primary">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-secondary">
              <span>GST Sales (Outward Tax)</span>
              <span className="neo-badge-primary text-[10px]">{pkg.salesSummary.count} Invoices</span>
            </div>
            <div className="text-2xl font-black text-primary-dark mt-2">
              {fmt(pkg.salesSummary.grandTotal)}
            </div>
            <div className="text-xs text-secondary mt-1 flex justify-between">
              <span>Taxable: {fmt(pkg.salesSummary.taxableAmount)}</span>
              <span className="font-bold text-primary">Output GST: {fmt(pkg.salesSummary.taxTotal)}</span>
            </div>
          </div>

          <div className="neo-card !p-4 border-l-4 border-amber-600">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-secondary">
              <span>GST Purchases (Inward ITC)</span>
              <span className="neo-badge-warning text-[10px]">{pkg.purchaseSummary.count} Bills</span>
            </div>
            <div className="text-2xl font-black text-primary-dark mt-2">
              {fmt(pkg.purchaseSummary.grandTotal)}
            </div>
            <div className="text-xs text-secondary mt-1 flex justify-between">
              <span>Taxable: {fmt(pkg.purchaseSummary.taxableAmount)}</span>
              <span className="font-bold text-amber-700">Input Tax Credit: {fmt(pkg.purchaseSummary.taxTotal)}</span>
            </div>
          </div>

          <div className="neo-card !p-4 border-l-4 border-emerald-600">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-secondary">
              <span>Net GST Liability</span>
              <span className="text-[10px] font-bold text-secondary">Output - Input</span>
            </div>
            <div className="text-2xl font-black text-primary-dark mt-2">
              {fmt(pkg.netGstLiability)}
            </div>
            <div className="text-xs text-secondary mt-1">
              {pkg.netGstLiability >= 0
                ? 'Payable to Govt for this month'
                : 'Excess Input Tax Credit carried forward'}
            </div>
          </div>
        </div>

        {/* Tab Selector & Search */}
        <div className="px-6 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-shadow-darker/10">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('sales')}
              className={`px-4 py-2 rounded-t-xl text-xs font-bold transition-all border-b-2 flex items-center gap-2 ${
                activeTab === 'sales'
                  ? 'border-primary text-primary-dark bg-primary/10'
                  : 'border-transparent text-secondary hover:text-primary-dark'
              }`}
            >
              <Receipt size={14} />
              <span>1. GST Sales Invoices ({pkg.salesGstInvoices.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('purchases')}
              className={`px-4 py-2 rounded-t-xl text-xs font-bold transition-all border-b-2 flex items-center gap-2 ${
                activeTab === 'purchases'
                  ? 'border-primary text-primary-dark bg-primary/10'
                  : 'border-transparent text-secondary hover:text-primary-dark'
              }`}
            >
              <Building size={14} />
              <span>2. GST Purchase Invoices ({pkg.purchaseGstInvoices.length})</span>
            </button>
          </div>

          <div className="relative mb-2 sm:mb-0">
            <Filter size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary" />
            <input
              type="text"
              placeholder="Search invoice, customer, GSTIN..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="neo-input !py-1 text-xs pl-8 pr-3 w-64 bg-transparent border-shadow-darker/20"
            />
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-y-auto p-6 min-h-[260px]">
          {activeTab === 'sales' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-shadow-darker/20 text-secondary uppercase tracking-wider text-[10px] font-black">
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Customer GSTIN</th>
                    <th className="py-2.5 px-3 text-right">Taxable (₹)</th>
                    <th className="py-2.5 px-3 text-right">CGST (₹)</th>
                    <th className="py-2.5 px-3 text-right">SGST (₹)</th>
                    <th className="py-2.5 px-3 text-right">Grand Total (₹)</th>
                    <th className="py-2.5 px-3 text-center">Payment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-shadow-darker/10">
                  {visibleSales.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-secondary">
                        No GST sales invoices found.
                      </td>
                    </tr>
                  ) : (
                    visibleSales.map((inv) => (
                      <tr key={inv.id} className="hover:bg-shadow-darker/5 transition-colors">
                        <td className="py-2.5 px-3 font-bold text-primary-dark">{inv.invoiceNumber}</td>
                        <td className="py-2.5 px-3 text-secondary">{inv.dateStr}</td>
                        <td className="py-2.5 px-3 font-semibold text-primary-dark">{inv.partyName}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-secondary">
                          {inv.partyGstin ? (
                            <span className="px-1.5 py-0.5 rounded bg-shadow-darker/10 font-bold text-primary-dark">
                              {inv.partyGstin}
                            </span>
                          ) : (
                            <span className="italic text-secondary/70">B2C Unregistered</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium">{fmt(inv.taxableAmount)}</td>
                        <td className="py-2.5 px-3 text-right text-primary font-medium">{fmt(inv.cgst)}</td>
                        <td className="py-2.5 px-3 text-right text-primary font-medium">{fmt(inv.sgst)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-primary-dark">{fmt(inv.grandTotal)}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              inv.paymentStatus === 'Paid'
                                ? 'bg-success/15 text-success'
                                : inv.paymentStatus === 'Partial'
                                ? 'bg-warning/15 text-warning'
                                : 'bg-danger/15 text-danger'
                            }`}
                          >
                            {inv.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-shadow-darker/20 text-secondary uppercase tracking-wider text-[10px] font-black">
                    <th className="py-2.5 px-3">Bill / Ref #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Vendor GSTIN</th>
                    <th className="py-2.5 px-3 text-right">Taxable (₹)</th>
                    <th className="py-2.5 px-3 text-right">Tax Paid / ITC (₹)</th>
                    <th className="py-2.5 px-3 text-right">Grand Total (₹)</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-shadow-darker/10">
                  {visiblePurchases.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-secondary">
                        No GST purchase invoices found.
                      </td>
                    </tr>
                  ) : (
                    visiblePurchases.map((pur) => (
                      <tr key={pur.id} className="hover:bg-shadow-darker/5 transition-colors">
                        <td className="py-2.5 px-3 font-bold text-primary-dark">{pur.invoiceNumber}</td>
                        <td className="py-2.5 px-3 text-secondary">{pur.dateStr}</td>
                        <td className="py-2.5 px-3 font-semibold text-primary-dark">{pur.partyName}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-secondary">
                          {pur.partyGstin ? (
                            <span className="px-1.5 py-0.5 rounded bg-shadow-darker/10 font-bold text-primary-dark">
                              {pur.partyGstin}
                            </span>
                          ) : (
                            <span className="italic text-secondary/70">N/A</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium">{fmt(pur.taxableAmount)}</td>
                        <td className="py-2.5 px-3 text-right text-amber-700 font-bold">{fmt(pur.taxTotal)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-primary-dark">{fmt(pur.grandTotal)}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              pur.paymentStatus === 'Paid'
                                ? 'bg-success/15 text-success'
                                : pur.paymentStatus === 'Partial'
                                ? 'bg-warning/15 text-warning'
                                : 'bg-secondary/15 text-secondary'
                            }`}
                          >
                            {pur.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Auditor Forwarding & Approval Action Footer */}
        <div className="p-6 border-t border-shadow-darker/15 bg-shadow-darker/5 space-y-4">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            
            <div className="flex-1 w-full space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-primary" />
                <span className="text-xs font-black uppercase tracking-wider text-primary-dark">
                  Auditor Forwarding Dispatch
                </span>
                <span className="text-[11px] text-secondary">
                  (Dispatched only after your approval)
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary" />
                  <input
                    type="email"
                    value={auditorEmail}
                    onChange={(e) => setAuditorEmail(e.target.value)}
                    placeholder="Auditor / CA Email Address (e.g. auditor@taxfirm.com)"
                    className="neo-input pl-8 text-xs w-full bg-surface"
                  />
                </div>
                <input
                  type="text"
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Optional note to auditor (e.g. Bank reconciled. OK for GSTR-1/3B)"
                  className="neo-input text-xs flex-1 bg-surface"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 w-full md:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                className="neo-btn !py-2.5 !px-4 text-xs font-bold text-secondary hover:text-primary-dark"
              >
                Close
              </button>

              <button
                type="button"
                disabled={isApproving}
                onClick={handleApproveAndForward}
                className="neo-btn-primary !py-2.5 !px-5 text-xs font-black tracking-wide flex items-center justify-center gap-2 shadow-neo-raised"
              >
                {isApproving ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={16} />
                )}
                {isAlreadyForwarded ? 'Re-Approve & Forward to Auditor' : 'Approve & Forward to Auditor'}
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
