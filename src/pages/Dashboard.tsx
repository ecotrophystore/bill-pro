import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { collection, onSnapshot } from 'firebase/firestore';
import { Download } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Invoice, CashMemo, ProformaInvoice, Quotation, Lead } from '../types';
import { type DrillDownType } from '../components/Dashboard/ExecutiveSummaryCards';
import { BriefHero, UpNextList } from '../components/Dashboard/NextMoves';
import { ReceivedTile, StatTile } from '../components/Dashboard/Bento';
import { balanceDue, billedIn, buildMoves, buildPulse, inr, leadsIn, leadsPulse, movesForRole, previousBounds, type MoveAction, type TeamFacts, type TeamRole } from '../utils/dashboardMoves';
import { loadTeamFacts } from '../services/teamFactsService';
import { normalizeRole } from '../config/roleAccess';
import { CoreVisualAnalytics } from '../components/Dashboard/CoreVisualAnalytics';
import { ActionableOperationalTables } from '../components/Dashboard/ActionableOperationalTables';
import { DrillDownModal } from '../components/Dashboard/DrillDownModal';
import { AgentWorkspace } from '../components/Dashboard/AgentWorkspace';
import {
  type DashboardDateFilter,
  getDateRangeBounds,
  calculateExecutiveMetrics,
  generateSalesTrends,
  generateMonthlyComparison,
  generateLeadsByPipeline,
  generatePurchaseExpenseTrends,
  getDocAmount,
  defaultGranularityFor
} from '../utils/dashboardMetrics';
import { useAuth } from '../contexts/AuthContext';
import { computeAdvancesHeld, computeCashReceived, moneyInEvents, normalizeReceipt, type Receipt } from '../utils/receipts';
import { subscribeScopedLeads } from '../utils/leadVisibility';

const EMPTY_TEXT: Partial<Record<TeamRole, string>> = {
  design: 'All caught up: no designs waiting on you.',
  production: 'All caught up: every order is on track.',
  hr: 'All caught up: no leave requests and everyone is in.',
  accounts: 'All caught up: nothing to collect or bill right now.',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { dbUser } = useAuth();

  // Firestore real-time data states
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [cashMemos, setCashMemos] = useState<CashMemo[]>([]);
  const [proformaInvoices, setProformaInvoices] = useState<ProformaInvoice[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  // Stage id -> label across every pipeline, so "Not Now" / "Lost" custom
  // stages are recognised as closed when counting Total Leads.
  const [stageLabels, setStageLabels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Global Date Filter states (defaulting to 'all' so all real historical records appear immediately)
  const [dateFilter, setDateFilter] = useState<DashboardDateFilter>('fy');
  const customStart = '';
  const customEnd = '';

  // Drill-down Modal states
  const [drillDownType, setDrillDownType] = useState<DrillDownType | string | null>(null);
  const [isDrillDownOpen, setIsDrillDownOpen] = useState(false);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(collection(db, 'pipelines'), (snap) => {
      const map: Record<string, string> = {};
      snap.docs.forEach(d => {
        const stages = (d.data().stages || []) as { id?: string; label?: string }[];
        stages.forEach(st => { if (st?.id) map[st.id] = st.label || ''; });
      });
      setStageLabels(map);
    }, (err) => console.warn('Pipelines sync notice:', err));
  }, []);

  // 1. Real-time Multi-Collection Firestore Sync
  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    let loadedCount = 0;
    const totalCollections = 7;
    const checkAllLoaded = () => {
      loadedCount++;
      if (loadedCount >= totalCollections) {
        setLoading(false);
      }
    };

    // A. Sync Invoices
    const invUnsub = onSnapshot(
      collection(db, 'invoices'),
      (snap) => {
        setInvoices(snap.docs.map(d => ({ id: d.id, ...d.data() } as Invoice)));
        checkAllLoaded();
      },
      (err) => {
        console.warn("Invoices sync notice:", err);
        checkAllLoaded();
      }
    );

    // B. Sync Cash Memos
    const memoUnsub = onSnapshot(
      collection(db, 'cash_memos'),
      (snap) => {
        setCashMemos(snap.docs.map(d => ({ id: d.id, ...d.data() } as CashMemo)));
        checkAllLoaded();
      },
      (err) => {
        console.warn("Cash memos sync notice:", err);
        checkAllLoaded();
      }
    );

    // C. Sync Proforma Invoices
    const piUnsub = onSnapshot(
      collection(db, 'proforma_invoices'),
      (snap) => {
        setProformaInvoices(snap.docs.map(d => ({ id: d.id, ...d.data() } as ProformaInvoice)));
        checkAllLoaded();
      },
      (err) => {
        console.warn("Proforma invoices sync notice:", err);
        checkAllLoaded();
      }
    );

    // C2. Sync money received (payments rows: advances, bill payments, unallocated)
    const payUnsub = onSnapshot(
      collection(db, 'payments'),
      (snap) => setReceipts(snap.docs.map(d => normalizeReceipt({ id: d.id, ...d.data() }))),
      (err) => console.warn("Payments sync notice:", err)
    );

    // D. Sync Quotations
    const qtnUnsub = onSnapshot(
      collection(db, 'quotations'),
      (snap) => {
        setQuotations(snap.docs.map(d => ({ id: d.id, ...d.data() } as Quotation)));
        checkAllLoaded();
      },
      (err) => {
        console.warn("Quotations sync notice:", err);
        checkAllLoaded();
      }
    );

    // E. Sync Leads & Production Orders (Admin sees all; team members only see leads assigned to them)
    const leadUnsub = subscribeScopedLeads(
      db,
      dbUser,
      (scopedLeads) => {
        setLeads(scopedLeads);
        checkAllLoaded();
      },
      (err) => {
        console.warn("Leads sync notice:", err);
        checkAllLoaded();
      }
    );

    // F. Sync Purchases
    const purchaseUnsub = onSnapshot(
      collection(db, 'purchases'),
      (snap) => {
        setPurchases(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        checkAllLoaded();
      },
      (err) => {
        console.warn("Purchases sync notice:", err);
        checkAllLoaded();
      }
    );

    // G. Sync Expenses
    // Check localStorage fallback first
    let localExpenses: any[] = [];
    try {
      const rawLocal = localStorage.getItem('ecobill_saved_expenses');
      if (rawLocal) {
        const parsed = JSON.parse(rawLocal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          localExpenses = parsed;
          setExpenses(parsed);
        }
      }
    } catch (e) {
      console.warn("Local expenses check error:", e);
    }

    const expenseUnsub = onSnapshot(
      collection(db, 'expenses'),
      (snap) => {
        const remoteExpenses = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (remoteExpenses.length > 0) {
          setExpenses(remoteExpenses);
        } else if (localExpenses.length > 0) {
          setExpenses(localExpenses);
        } else {
          setExpenses([]);
        }
        checkAllLoaded();
      },
      (err) => {
        console.warn("Expenses sync notice:", err);
        if (localExpenses.length > 0) setExpenses(localExpenses);
        checkAllLoaded();
      }
    );

    return () => {
      invUnsub();
      memoUnsub();
      piUnsub();
      payUnsub();
      qtnUnsub();
      leadUnsub();
      purchaseUnsub();
      expenseUnsub();
    };
  }, []);

  // 2. Computed Financial & Operational Metrics (Guaranteed strict financial accuracy)
  const bounds = useMemo(() => {
    return getDateRangeBounds(dateFilter, customStart, customEnd);
  }, [dateFilter, customStart, customEnd]);

  // Cash received = receipts by the day money came in + older bills' paid amounts
  // that have no receipt row (see src/utils/receipts.ts). Advances are counted once.
  const cashReceived = useMemo(
    () => computeCashReceived({ receipts, invoices, cashMemos, proformas: proformaInvoices, bounds }),
    [receipts, invoices, cashMemos, proformaInvoices, bounds]
  );
  const advancesHeld = useMemo(
    () => computeAdvancesHeld(receipts, quotations, proformaInvoices),
    [receipts, quotations, proformaInvoices]
  );

  const metrics = useMemo(() => {
    const base = calculateExecutiveMetrics(leads, invoices, cashMemos, proformaInvoices, bounds, stageLabels);
    return { ...base, paymentsReceived: cashReceived.total };
  }, [leads, invoices, cashMemos, proformaInvoices, bounds, cashReceived, stageLabels]);

  // Every advance and payment, on the day the money came in (for the graphs' "Money received" line).
  const moneyIn = useMemo(
    () => moneyInEvents({ receipts, invoices, cashMemos, proformas: proformaInvoices }),
    [receipts, invoices, cashMemos, proformaInvoices]
  );

  const salesTrends = useMemo(() => {
    return generateSalesTrends(invoices, cashMemos, bounds, moneyIn);
  }, [invoices, cashMemos, bounds, moneyIn]);

  const monthlyComparison = useMemo(() => {
    return generateMonthlyComparison(invoices, cashMemos, proformaInvoices, moneyIn);
  }, [invoices, cashMemos, proformaInvoices, moneyIn]);

  const pipelineDistribution = useMemo(() => {
    return generateLeadsByPipeline(leads);
  }, [leads]);

  // Purchases & Expenses Trends
  const purchaseExpenseResult = useMemo(() => {
    return generatePurchaseExpenseTrends(purchases, expenses, bounds, defaultGranularityFor(bounds));
  }, [purchases, expenses, bounds]);

  // Next moves and money cards (see src/utils/dashboardMoves.ts)
  const role = normalizeRole(dbUser?.role) as TeamRole;
  const seesSpending = role === 'admin' || role === 'accounts';
  const seesMoney = role === 'admin' || role === 'accounts' || role === 'sales';
  const [teamFacts, setTeamFacts] = useState<TeamFacts | null>(null);
  useEffect(() => {
    if (role !== 'admin' && role !== 'hr') return;
    let live = true;
    loadTeamFacts().then((f) => { if (live) setTeamFacts(f); }).catch(() => { /* no access or offline: HR moves stay hidden */ });
    return () => { live = false; };
  }, [role]);
  const baseMoves = useMemo(() => buildMoves({
    invoices, cashMemos, leads, quotations, advancesHeld, activeOrders: metrics.activeOrders, now: new Date(), stageLabels,
  }), [invoices, cashMemos, leads, quotations, advancesHeld, metrics.activeOrders, stageLabels]);
  const moves = useMemo(() => movesForRole(role, { base: baseMoves, leads, now: new Date(), stageLabels, team: teamFacts }),
    [role, baseMoves, leads, stageLabels, teamFacts]);
  const owed = useMemo(() => [...invoices, ...cashMemos].reduce((t, b) => t + balanceDue(b), 0), [invoices, cashMemos]);
  const pulse = useMemo(() => {
    const prev = previousBounds(bounds);
    const waitingQuotes = baseMoves.find((m) => m.id === 'waiting')?.count ?? 0;
    const leadCard = leadsPulse(leadsIn(leads, bounds), prev ? leadsIn(leads, prev).count : null);
    if (role === 'marketing') return [leadCard];
    if (!seesMoney) return [];
    const money = buildPulse({
      sales: billedIn(invoices, cashMemos, bounds),
      salesBefore: prev ? billedIn(invoices, cashMemos, prev) : null,
      received: cashReceived.total,
      receivedBefore: prev ? computeCashReceived({ receipts, invoices, cashMemos, proformas: proformaInvoices, bounds: prev }).total : null,
      spent: seesSpending ? purchaseExpenseResult.totalOutflow : null,
      owed, waitingQuotes,
    });
    return role === 'sales' ? [leadCard, ...money.slice(0, 2)] : money;
  }, [bounds, invoices, cashMemos, cashReceived, receipts, proformaInvoices, seesSpending, seesMoney, purchaseExpenseResult, baseMoves, leads, role, owed]);

  const runAction = (a: MoveAction) => { if (a.kind === 'go') navigate(a.to); else handleDrillDown(a.type); };
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const rawFirst = String(dbUser?.name || '').trim().split(/\s+/)[0];
  const firstName = rawFirst ? rawFirst[0].toUpperCase() + rawFirst.slice(1) : '';
  const PERIODS: { id: DashboardDateFilter; label: string; heading: string }[] = [
    { id: 'today', label: 'Today', heading: 'Today so far' },
    { id: 'month', label: 'Month', heading: 'This month so far' },
    { id: 'fy', label: 'FY', heading: 'This financial year' },
    { id: 'all', label: 'All', heading: 'All time' },
  ];
  const period = PERIODS.find((p) => p.id === dateFilter) ?? PERIODS[1];

  // Handle Card & Chart Drill-downs
  const handleDrillDown = (type: DrillDownType | string) => {
    if (type === 'advances_held') {
      navigate('/payments');
      return;
    }
    setDrillDownType(type);
    setIsDrillDownOpen(true);
  };

  // PDF Executive Report Generator
  const handleGenerateReport = () => {
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(20);
    doc.setTextColor(0, 77, 64);
    doc.text("EcoBill Executive & Operations Report", 14, 20);
    
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated on: ${new Date().toLocaleDateString('en-IN')}`, 14, 28);
    const periodLabel = bounds.isAllTime 
      ? 'All Time (Complete Historical Database)' 
      : `${bounds.start.toLocaleDateString('en-IN')} to ${bounds.end.toLocaleDateString('en-IN')}`;
    doc.text(`Active Period: ${periodLabel}`, 14, 34);

    // Executive Metrics Table
    autoTable(doc, {
      startY: 42,
      head: [['Executive Metric', 'Value', 'Operational Context']],
      body: [
        ['Total Leads Captured', metrics.totalLeads.toString(), 'All acquisition channels'],
        ['Active Production Orders', metrics.activeOrders.toString(), 'Shop floor engraving/printing'],
        ['Total Gross Sales', `Rs. ${metrics.totalSales.toLocaleString('en-IN')}`, 'Invoices, Memos & Proformas'],
        ['Payments Received', `Rs. ${metrics.paymentsReceived.toLocaleString('en-IN')}`, 'Realized cash collections'],
        ['Outstanding Balances', `Rs. ${metrics.outstandingAmounts.toLocaleString('en-IN')}`, 'Pending client accounts'],
        ['Vendor Purchases', `Rs. ${purchaseExpenseResult.totalPurchases.toLocaleString('en-IN')}`, 'Raw materials & inventory'],
        ['Operating Expenses', `Rs. ${purchaseExpenseResult.totalExpenses.toLocaleString('en-IN')}`, 'Staff, utility & shop costs'],
        ['Pending Follow-ups', metrics.pendingFollowups.toString(), 'Urgent priority action items']
      ],
      theme: 'grid',
      headStyles: { fillColor: [0, 77, 64], textColor: 255, fontStyle: 'bold' },
      styles: { fontSize: 10, cellPadding: 4 }
    });

    // Recent Invoices Table
    const recentInvoices = invoices.filter(i => i.status !== 'cancelled').slice(0, 15);
    const invoiceRows = recentInvoices.map(inv => [
      inv.number,
      inv.customer_name || 'Walk-in',
      inv.payment_status.toUpperCase(),
      `Rs. ${getDocAmount(inv).toLocaleString('en-IN')}`,
      `Rs. ${(inv.balance_amount || 0).toLocaleString('en-IN')}`
    ]);

    doc.text("Recent Invoices & Payment Ledger", 14, (doc as any).lastAutoTable.finalY + 12);
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 16,
      head: [['Invoice #', 'Customer', 'Status', 'Grand Total', 'Balance']],
      body: invoiceRows,
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      styles: { fontSize: 9, cellPadding: 3.5 }
    });

    doc.save(`EcoBill_Executive_Summary_${new Date().toISOString().split('T')[0]}.pdf`);
  };


  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-5 pb-24" aria-busy="true" aria-label="Loading dashboard">
        <div className="space-y-2"><div className="h-7 w-56 rounded-input bg-well" /><div className="h-4 w-32 rounded-input bg-well" /></div>
        <div className="space-y-3 rounded-card bg-paper p-5 shadow-card">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-input bg-well" />)}
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-card bg-paper shadow-card" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-24">
      
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-secondary">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink [overflow-wrap:anywhere] sm:text-3xl">{greeting}{firstName ? `, ${firstName}` : ''}</h1>
        </div>
        {seesMoney && <button type="button" onClick={handleGenerateReport}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-btn bg-paper px-3 text-sm font-semibold text-secondary shadow-card transition-colors hover:text-ink sm:px-4">
          <Download size={16} aria-hidden /><span className="hidden sm:inline">Report</span><span className="sr-only sm:hidden">Download report (PDF)</span>
        </button>}
      </header>

      {(() => {
        const card = (id: string) => pulse.find((c) => c.id === id);
        const rest = moves.slice(1);
        const sales = card('sales'); const received = card('received'); const spent = card('spent'); const left = card('left'); const newLeads = card('leads');
        const picker = (
          <div role="radiogroup" aria-label="Period" className="grid grid-cols-4 rounded-btn bg-well p-1">
            {PERIODS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={dateFilter === p.id} onClick={() => setDateFilter(p.id)}
                className={`h-8 whitespace-nowrap rounded-btn px-1 text-xs font-semibold transition-colors ${dateFilter === p.id ? 'bg-paper text-ink shadow-card' : 'text-secondary hover:text-ink'}`}>
                {p.label}
              </button>
            ))}
          </div>
        );
        const num = (n: number) => n.toLocaleString('en-IN');
        if (!seesMoney) {
          return (
            <div className="grid gap-4 lg:grid-cols-12">
              <BriefHero moves={moves} onAction={runAction} emptyText={EMPTY_TEXT[role]} className={rest.length || newLeads ? 'lg:col-span-7' : 'lg:col-span-12'} />
              <div className="grid content-start gap-4 lg:col-span-5">
                {newLeads && <StatTile label={newLeads.label} value={num(newLeads.value)} change={newLeads.change} tone={newLeads.tone} sub={newLeads.note} accent="bg-tertiary" onClick={() => runAction(newLeads.action)} />}
                <UpNextList moves={rest} onAction={runAction} />
              </div>
            </div>
          );
        }
        return (
          <div className="grid grid-flow-dense grid-cols-2 gap-4 lg:grid-cols-12">
            <BriefHero moves={moves} onAction={runAction} emptyText={EMPTY_TEXT[role]} className="col-span-2 order-1 lg:col-span-8" />
            {received && (
              <ReceivedTile className="col-span-2 order-2 lg:col-span-4" heading={period.heading} picker={picker}
                received={received.value} change={received.change} tone={received.tone} owed={owed}
                onReceived={() => handleDrillDown('payments_received')} onOwed={() => navigate('/invoices?pay=due')} />
            )}
            <UpNextList moves={rest} onAction={runAction} className="col-span-2 order-3 lg:col-span-4 lg:row-span-2" />
            <CoreVisualAnalytics
              tileClass={{ sales: 'col-span-2 order-4 lg:col-span-8', monthly: 'col-span-2 order-6 lg:col-span-7', collections: 'col-span-2 order-7 lg:col-span-5', stages: 'col-span-2 order-8 lg:col-span-6 lg:row-span-2', purchases: 'col-span-2 order-10 lg:col-span-6', expenses: 'col-span-2 order-11 lg:col-span-6' }}
              salesTrends={salesTrends}
              monthlyComparison={monthlyComparison}
              pipelineDistribution={pipelineDistribution}
              collectionsReceived={metrics.paymentsReceived}
              outstandingBalance={metrics.outstandingAmounts}
              purchaseExpenseTrends={purchaseExpenseResult.data}
              totalPurchases={purchaseExpenseResult.totalPurchases}
              totalExpenses={purchaseExpenseResult.totalExpenses}
              totalOutflow={purchaseExpenseResult.totalOutflow}
              purchases={purchases}
              expenses={expenses}
              globalBounds={bounds}
              onStageClick={handleDrillDown}
              onCollectionsClick={() => handleDrillDown('payments_received')}
              onOutstandingClick={() => handleDrillDown('outstanding_amounts')}
              onSalesClick={() => handleDrillDown('total_sales')}
              onPurchasesClick={() => handleDrillDown('purchases')}
              onExpensesClick={() => handleDrillDown('expenses')}
            />
            {sales && <StatTile className="order-5 lg:col-span-2" label="Billed" value={inr(sales.value)} change={sales.change} tone={sales.tone} accent="bg-primary" onClick={() => handleDrillDown('total_sales')} />}
            <StatTile className="order-5 lg:col-span-2" label="Advances held" value={inr(advancesHeld.total)} sub={`${advancesHeld.count} not billed`} accent="bg-warning" onClick={() => handleDrillDown('advances_held')} />
            {spent ? <StatTile className="order-5 lg:col-span-2" label="Money spent" value={inr(spent.value)} sub="Purchases + expenses" accent="bg-error" onClick={() => runAction(spent.action)} />
              : <StatTile className="order-5 lg:col-span-2" label="New leads" value={num(newLeads?.value ?? 0)} change={newLeads?.change ?? null} tone={newLeads?.tone} accent="bg-tertiary" onClick={() => navigate('/leads')} />}
            {left ? <StatTile className="order-5 lg:col-span-2" label={left.label} value={inr(left.value)} sub="Received − spent" tone={left.tone} accent={left.tone === 'bad' ? 'bg-error' : 'bg-success'} onClick={() => runAction(left.action)} />
              : <StatTile className="order-5 lg:col-span-2" label="Quotations waiting" value={num(baseMoves.find((m) => m.id === 'waiting')?.count ?? 0)} sub="No reply yet" accent="bg-tertiary" onClick={() => navigate('/quotations?status=sent')} />}
            <StatTile className="order-9 lg:col-span-3" label="Open leads" value={num(metrics.totalLeads)} sub="Not won, lost or paused" accent="bg-tertiary" onClick={() => handleDrillDown('total_leads')} />
            <StatTile className="order-9 lg:col-span-3" label="Active orders" value={num(metrics.activeOrders)} sub="In production now" accent="bg-warning" onClick={() => handleDrillDown('active_orders')} />
            <StatTile className="order-9 lg:col-span-3" label="Follow-ups due" value={num(metrics.pendingFollowups)} sub="Today and overdue" accent="bg-tertiary" onClick={() => handleDrillDown('pending_followups')} />
            {seesSpending
              ? <StatTile className="order-9 lg:col-span-3" label="Vendor purchases" value={inr(purchaseExpenseResult.totalPurchases)} sub="Materials and supplier bills" accent="bg-secondary" onClick={() => handleDrillDown('purchases')} />
              : <StatTile className="order-9 lg:col-span-3" label="Accepted to bill" value={num(baseMoves.find((m) => m.id === 'accepted')?.count ?? 0)} sub="Quotations said yes" accent="bg-primary" onClick={() => navigate('/quotations?status=accepted')} />}
          </div>
        );
      })()}

      {role !== 'hr' && role !== 'marketing' && <section aria-label="Working lists">
        <ActionableOperationalTables leads={leads} invoices={invoices} cashMemos={cashMemos} proformaInvoices={proformaInvoices} />
      </section>}


      {role === 'admin' && <AgentWorkspace />}

      {/* 3. Core Visual Analytics & Charts (Including Purchases & Expenses Graph) */}

      {/* 5. Interactive Drill-Down Modal */}
      <DrillDownModal 
        isOpen={isDrillDownOpen}
        onClose={() => setIsDrillDownOpen(false)}
        type={drillDownType}
        leads={leads}
        stageLabels={stageLabels}
        invoices={invoices}
        cashMemos={cashMemos}
        proformaInvoices={proformaInvoices}
        quotations={quotations}
        purchases={purchases}
        expenses={expenses}
      />

    </div>
  );
}
