// Pricing: the sales calculator, the admin rate card, and price approvals.
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { collection, getDocs } from 'firebase/firestore';
import { Calculator, ClipboardList, ShieldCheck } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { PricingCalculator } from '../components/Pricing/PricingCalculator';
import { RateCardEditor } from '../components/Pricing/RateCardEditor';
import { PriceApprovals } from '../components/Pricing/PriceApprovals';
import {
  checkQuote, decideApproval, saveCosts, saveRateCard, watchApprovals, watchCosts, watchRateCard,
  type CostsDoc, type PriceApproval,
} from '../services/pricingService';
import type { QuoteResult, RateCard } from '../utils/pricingEngine';
import { quotationPrefill } from '../utils/pricingQuotation';

type Tab = 'calculator' | 'rate_card' | 'approvals';
type ProductLite = { id: string; name: string; retail_price?: number; tax_percentage?: number; hsn_code?: string; unit?: string; size?: string; category?: string; costPrice?: number; priceHistory?: Array<{ date: unknown; price: number }> };

export default function Pricing() {
  const { dbUser, user } = useAuth();
  const uid = user?.uid ?? '';
  const isAdmin = dbUser?.role === 'admin';
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab') as Tab | null;
  const tab: Tab = isAdmin && (tabParam === 'rate_card' || tabParam === 'approvals') ? tabParam : 'calculator';

  const [card, setCard] = useState<RateCard | null>(null);
  const [costs, setCosts] = useState<CostsDoc | null>(null);
  const [products, setProducts] = useState<ProductLite[]>([]);
  const [team, setTeam] = useState<Array<{ uid: string; name: string }>>([]);
  const [approvals, setApprovals] = useState<PriceApproval[]>([]);

  useEffect(() => watchRateCard(setCard), []);
  useEffect(() => (isAdmin ? watchCosts(setCosts) : undefined), [isAdmin]);
  useEffect(() => (uid ? watchApprovals({ uid, isAdmin }, setApprovals) : undefined), [uid, isAdmin]);
  useEffect(() => {
    if (!isAdmin) return;
    getDocs(collection(db, 'products')).then((s) => setProducts(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductLite, 'id'>) })))).catch(() => setProducts([]));
    getDocs(collection(db, 'users')).then((s) => setTeam(s.docs
      .filter((d) => d.get('is_active') === true && d.get('role') !== 'admin')
      .map((d) => ({ uid: d.id, name: String(d.get('name') || d.get('email') || d.id) }))
      .sort((a, b) => a.name.localeCompare(b.name)))).catch(() => setTeam([]));
  }, [isAdmin]);

  const mine = useMemo(() => approvals.filter((a) => a.requested_by === uid), [approvals, uid]);
  const pendingCount = isAdmin ? approvals.filter((a) => a.status === 'pending').length : 0;

  function makeQuotation(result: QuoteResult, customerName: string) {
    navigate('/quotations/new', { state: { prefillData: quotationPrefill(result, customerName) } });
  }

  const tabs: Array<{ id: Tab; label: string; icon: typeof Calculator; badge?: number }> = [
    { id: 'calculator', label: 'Calculator', icon: Calculator },
    ...(isAdmin ? [
      { id: 'rate_card' as Tab, label: 'Rate card', icon: ClipboardList },
      { id: 'approvals' as Tab, label: 'Approvals', icon: ShieldCheck, badge: pendingCount },
    ] : []),
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Pricing</h1>
          <p className="text-sm text-secondary">Work out the price, check it, and fill the quotation in one click.</p>
        </div>
        {tabs.length > 1 && (
          <div className="flex gap-1 rounded-btn bg-paper p-1 shadow-card" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} type="button"
                onClick={() => setParams(t.id === 'calculator' ? {} : { tab: t.id })}
                className={`inline-flex h-8 items-center gap-1.5 rounded-btn px-3 text-xs font-semibold transition-colors ${tab === t.id ? 'bg-ink text-white' : 'text-secondary hover:text-ink'}`}>
                <t.icon size={14} /> {t.label}
                {!!t.badge && <span className="rounded-full bg-[#F6E7C8] px-1.5 text-[10px] font-bold tabular-nums text-[#8A5300]">{t.badge}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {!card ? (
        <p className="p-6 text-center text-sm text-secondary">Loading…</p>
      ) : tab === 'calculator' ? (
        <PricingCalculator
          card={card} uid={uid} isAdmin={isAdmin}
          {...(isAdmin && costs ? { costs, products } : {})}
          myApprovals={mine} check={checkQuote} onMakeQuotation={makeQuotation}
        />
      ) : tab === 'rate_card' ? (
        costs ? (
          <RateCardEditor
            card={card} costs={costs} products={products} team={team}
            onSave={async (c, k) => { await saveRateCard(c, uid); await saveCosts(k, uid); }}
          />
        ) : <p className="p-6 text-center text-sm text-secondary">Loading…</p>
      ) : (
        costs && <PriceApprovals list={approvals} card={card} costs={costs} products={products}
          onDecide={(a, approve, note) => decideApproval(a, approve, { uid, name: dbUser?.name || 'Admin' }, note)} />
      )}
    </div>
  );
}
