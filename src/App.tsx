import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AccessProvider } from './contexts/AccessContext';
import { SettingsProvider } from './contexts/SettingsContext';
import { ReminderAlarmProvider } from './contexts/ReminderAlarmContext';
import { AiProvider } from './contexts/AiContext';
import { AppLayout } from './components/Layout/AppLayout';
import { VoiceAssistantButton } from './components/AI/VoiceAssistantButton';
import { VoiceAssistantPanel } from './components/AI/VoiceAssistantPanel';
import { getDefaultRouteForRole } from './config/roleAccess';
import { Toaster } from 'react-hot-toast';
import { ConfirmHost } from './components/ui/ConfirmHost';
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));

// Lazy loaded routes
const AddLead = lazy(() => import('./pages/AddLead'));
const Leads = lazy(() => import('./pages/Leads'));
const LeadDetail = lazy(() => import('./pages/LeadDetail'));
// Dev-only preview; not part of the production build.
const LeadLayoutPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/LeadLayoutPreview')) : null;
const TeamPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/TeamPreview')) : null;
const PricingPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/PricingPreview')) : null;
const PayPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/PayPreview')) : null;
const SalarySheetPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/SalarySheetPreview')) : null;
const AccessPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/AccessPreview')) : null;
const AlarmPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/AlarmPreview')) : null;
const PopupPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/PopupPreview')) : null;
const BomPreview = import.meta.env.DEV ? lazy(() => import('./pages/dev/BomPreview')) : null;
const PipelineBoard = lazy(() => import('./pages/PipelineBoard'));
const LeadIntake = lazy(() => import('./pages/LeadIntake'));
const LeadReview = lazy(() => import('./pages/LeadReview'));
const Quotations = lazy(() => import('./pages/Quotations'));
const CreateQuotation = lazy(() => import('./pages/CreateQuotation'));
const Invoices = lazy(() => import('./pages/Invoices'));
const CreateInvoice = lazy(() => import('./pages/CreateInvoice'));
const CashMemos = lazy(() => import('./pages/CashMemos'));
const CreateCashMemo = lazy(() => import('./pages/CreateCashMemo'));
const ProductLibrary = lazy(() => import('./pages/ProductLibrary'));
const CustomerLibrary = lazy(() => import('./pages/CustomerLibrary'));
const Purchases = lazy(() => import('./pages/Purchases'));
const CreatePurchase = lazy(() => import('./pages/CreatePurchase'));
const Settings = lazy(() => import('./pages/Settings'));
const StageAutomation = lazy(() => import('./pages/StageAutomation'));
const Reconciliation = lazy(() => import('./pages/Reconciliation'));
const AuditorPage = lazy(() => import('./pages/AuditorPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ProformaInvoices = lazy(() => import('./pages/ProformaInvoices'));
const CreateProformaInvoice = lazy(() => import('./pages/CreateProformaInvoice'));
const ExpensePage = lazy(() => import('./pages/Expense'));
const PaymentsReceived = lazy(() => import('./pages/PaymentsReceived'));
const CRMDashboard = lazy(() => import('./pages/CRMDashboard'));
const AuditLogs = lazy(() => import('./pages/AuditLogs'));
const WhatsAppAutomation = lazy(() => import('./pages/WhatsAppAutomation'));
const PurchaseAnalytics = lazy(() => import('./pages/PurchaseAnalytics'));
const CompanyIntelligence = lazy(() => import('./pages/CompanyIntelligence'));
const TrophyCreator = lazy(() => import('./pages/TrophyCreator'));
const MyAccount = lazy(() => import('./pages/MyAccount'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Vendors = lazy(() => import('./pages/Vendors'));
const Agents = lazy(() => import('./pages/Agents'));
const AgentDesk = lazy(() => import('./pages/AgentDesk'));
const Pricing = lazy(() => import('./pages/Pricing'));
const SalarySheet = lazy(() => import('./pages/SalarySheet'));
const VendorForm = lazy(() => import('./pages/VendorForm'));
const Privacy = lazy(() => import('./pages/Privacy'));
const AccessRequestScreen = lazy(() => import('./components/Auth/AccessRequestScreen'));

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, dbUser, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) return <div className="min-h-screen bg-transparent flex items-center justify-center font-semibold text-primary">Loading...</div>;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  // Signed up but not approved yet (or turned down): only the request screen.
  if (dbUser && dbUser.role === 'user') {
    return <Suspense fallback={null}><AccessRequestScreen /></Suspense>;
  }

  if (dbUser && dbUser.is_active === false) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="neo-card max-w-md w-full text-center space-y-4">
          <h2 className="text-xl font-bold text-primary-dark">Account Access Suspended</h2>
          <p className="text-xs text-secondary leading-relaxed">
            Your account ({dbUser.email}) is currently inactive. Please contact your Administrator or HR team to reactivate access.
          </p>
          <button onClick={logout} className="neo-btn-primary text-xs w-full">
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function RoleHomeRedirect() {
  const { dbUser } = useAuth();
  return <Navigate to={getDefaultRouteForRole(dbUser?.role)} replace />;
}

function RouteFallback() {
  return (
    <div className="h-full min-h-[calc(100vh-64px)] w-full flex items-center justify-center text-secondary font-semibold">
      <div className="flex flex-col items-center gap-3 animate-fade-in">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
        <span>Loading...</span>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AccessProvider>
      <SettingsProvider>
        <ReminderAlarmProvider>
          <BrowserRouter>
            <AiProvider>
              <Toaster position="top-center" toastOptions={{ style: { maxWidth: 420 } }} />
              <ConfirmHost />
              <Suspense fallback={<RouteFallback />}>
              <Routes>
              <Route path="/login" element={<Login />} />
              {/* Public: vendors fill this from a one-time link, no login */}
              <Route path="/vendor-form/:id" element={<VendorForm />} />
              <Route path="/privacy" element={<Privacy />} />
              {LeadLayoutPreview && <Route path="/dev/lead-layout" element={<LeadLayoutPreview />} />}
              {TeamPreview && <Route path="/dev/team" element={<TeamPreview />} />}
              {AccessPreview && <Route path="/dev/access" element={<AccessPreview />} />}
              {AlarmPreview && <Route path="/dev/alarm" element={<AlarmPreview />} />}
              {PopupPreview && <Route path="/dev/popups" element={<PopupPreview />} />}
              {PricingPreview && <Route path="/dev/pricing" element={<PricingPreview />} />}
              {PayPreview && <Route path="/dev/pay" element={<PayPreview />} />}
              {SalarySheetPreview && <Route path="/dev/salary-sheet" element={<SalarySheetPreview />} />}
              {BomPreview && <Route path="/dev/bom" element={<BomPreview />} />}

              <Route
                path="/"
                element={
                  <RequireAuth>
                    <AppLayout />
                  </RequireAuth>
                }
              >
                <Route index element={<RoleHomeRedirect />} />
                <Route path="dashboard" element={<Dashboard />} />
                <Route path="me" element={<MyAccount />} />
                <Route path="attendance" element={<Attendance />} />
                <Route path="vendors" element={<Vendors />} />
                <Route path="agents" element={<Agents />} />
                <Route path="agent-desk" element={<AgentDesk />} />
                <Route path="pricing" element={<Pricing />} />
                <Route path="salary-sheet" element={<SalarySheet />} />
                <Route path="hr" element={<Navigate to="/settings?tab=hr_team" replace />} />
                <Route path="leads" element={<Leads />} />
                <Route path="leads/new" element={<AddLead />} />
                <Route path="leads/:id" element={<LeadDetail />} />
                <Route path="pipeline" element={<PipelineBoard />} />
                <Route path="lead-intake" element={<LeadIntake />} />
                <Route path="lead-review" element={<LeadReview />} />
                <Route path="whatsapp-automation" element={<WhatsAppAutomation />} />
                <Route path="crm-dashboard" element={<CRMDashboard />} />
                <Route path="company-intelligence" element={<CompanyIntelligence />} />
                <Route path="trophy-creator" element={<TrophyCreator />} />
                <Route path="stage-automation" element={<StageAutomation />} />
                <Route path="audit-logs" element={<AuditLogs />} />

                <Route path="quotations" element={<Quotations />} />
                <Route path="quotations/new" element={<CreateQuotation />} />
                <Route path="quotations/edit/:id" element={<CreateQuotation />} />

                <Route path="invoices" element={<Invoices />} />
                <Route path="invoices/new" element={<CreateInvoice />} />
                <Route path="invoices/edit/:id" element={<CreateInvoice />} />

                <Route path="proforma-invoices" element={<ProformaInvoices />} />
                <Route path="proforma-invoices/new" element={<CreateProformaInvoice />} />
                <Route path="proforma-invoices/edit/:id" element={<CreateProformaInvoice />} />

                <Route path="cash-memos" element={<CashMemos />} />
                <Route path="cash-memos/new" element={<CreateCashMemo />} />
                <Route path="cash-memos/edit/:id" element={<CreateCashMemo />} />

                <Route path="library/products" element={<ProductLibrary />} />
                <Route path="library/customers" element={<CustomerLibrary />} />

                <Route path="purchases" element={<Purchases />} />
                <Route path="purchases/new" element={<CreatePurchase />} />
                <Route path="purchase-analytics" element={<PurchaseAnalytics />} />
                <Route path="reconciliation" element={<Reconciliation />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="auditor" element={<AuditorPage />} />
                <Route path="expense" element={<ExpensePage />} />
                <Route path="payments" element={<PaymentsReceived />} />
                <Route path="settings" element={<Settings />} />
              </Route>

              <Route path="*" element={<RoleHomeRedirect />} />
            </Routes>
          </Suspense>
          <VoiceAssistantButton />
          <VoiceAssistantPanel />
          </AiProvider>
        </BrowserRouter>
        </ReminderAlarmProvider>
      </SettingsProvider>
      </AccessProvider>
    </AuthProvider>
  );
}

