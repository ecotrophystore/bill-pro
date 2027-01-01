// Loads the job's BOM and the Product Library (with latest bill prices) for BomCard.
import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { BomCard, type ProductOption } from './BomCard';
import { saveBom, watchBom, type BomDoc } from '../../services/bomService';
import { bomTotals, trophiesFromLead } from '../../utils/bom';
import { latestPurchasePrice } from '../../utils/pricingEngine';

type LeadLike = { id: string; required_quantity?: string | number; value?: number };

export function BomCardLive({ lead }: { lead: LeadLike }) {
  const { dbUser } = useAuth();
  const [saved, setSaved] = useState<BomDoc | null | undefined>(undefined);
  const [products, setProducts] = useState<ProductOption[]>([]);
  useEffect(() => watchBom(lead.id, setSaved), [lead.id]);
  useEffect(() => {
    let live = true;
    void getDocs(collection(db, 'products')).then((s) => {
      if (!live) return;
      setProducts(s.docs
        .map((d) => {
          const p = d.data() as { name?: string; unit?: string; costPrice?: number; priceHistory?: Array<{ date: unknown; price: number }> };
          return { id: d.id, name: String(p.name || 'Product'), unit: p.unit, price: latestPurchasePrice(p) };
        })
        .sort((a, b) => a.name.localeCompare(b.name)));
    }).catch(() => setProducts([]));
    return () => { live = false; };
  }, []);

  const role = dbUser?.role;
  const by = { uid: dbUser?.id || '', name: dbUser?.name || dbUser?.email || 'Team' };
  const priceById = new Map(products.map((p) => [p.id, p.price]));
  return (
    <BomCard
      saved={saved}
      defaultTrophies={trophiesFromLead(lead.required_quantity)}
      orderValue={Number(lead.value) || 0}
      products={products}
      canEdit={role === 'admin' || role === 'production' || role === 'accounts'}
      showCosts={role === 'admin' || role === 'accounts'}
      onSave={(bom, asEstimate) => saveBom(lead.id, bom, by, asEstimate ? bomTotals(bom, (id) => priceById.get(id)) : undefined)}
    />
  );
}
