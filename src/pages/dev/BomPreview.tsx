// DEV only: Materials & cost card with sample TEST materials. Saves stay in memory.
import { useState } from 'react';
import { BomCard, type ProductOption } from '../../components/Production/BomCard';
import type { BomDoc } from '../../services/bomService';
import { bomTotals, emptyBom, newItemLine, newSheetLine } from '../../utils/bom';

const PRODUCTS: ProductOption[] = [
  { id: 'acr5', name: 'TEST Acrylic 5 mm clear 8×4', unit: 'sheet', price: 3200 },
  { id: 'mdf12', name: 'TEST MDF 12 mm 8×4', unit: 'sheet', price: 1900 },
  { id: 'glue', name: 'TEST Fevicol 1 kg', unit: 'kg', price: 420 },
  { id: 'box', name: 'TEST Gift box', unit: 'pc' },
];
const SAMPLE: BomDoc = {
  ...emptyBom(120), lead_id: 'test', assemblyMinutes: 8, labourPerHour: 120,
  lines: [
    { ...newSheetLine('Acrylic top'), productId: 'acr5', pieceW: 8.2, pieceH: 10, perTrophy: 1 },
    { ...newSheetLine('Wooden base'), productId: 'mdf12', pieceW: 6, pieceH: 3, perTrophy: 2, scrapPct: 8 },
    { ...newItemLine('Vinyl print (outside shop)'), perTrophy: 1, typedPrice: 22 },
    { ...newItemLine('Glue'), productId: 'glue', perTrophy: 0.02, unit: 'kg' },
    { ...newItemLine('Gift box'), productId: 'box', perTrophy: 1 },
  ],
};

export default function BomPreview() {
  const [saved, setSaved] = useState<BomDoc | null>(SAMPLE);
  const [role, setRole] = useState<'admin' | 'production' | 'sales'>('admin');
  const price = (id: string) => PRODUCTS.find((p) => p.id === id)?.price;
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-ink">Dev preview, sample data, as</span>
        {(['admin', 'production', 'sales'] as const).map((r) => <button key={r} className={`rounded-full px-3 py-1 ${role === r ? 'bg-ink text-white' : 'bg-paper'}`} onClick={() => setRole(r)}>{r}</button>)}
        <button className="rounded-full bg-paper px-3 py-1" onClick={() => setSaved(null)}>empty job</button>
      </div>
      <BomCard
        key={role + String(!!saved)}
        saved={saved} defaultTrophies={50} orderValue={54000} products={PRODUCTS}
        canEdit={role !== 'sales'} showCosts={role === 'admin'}
        onSave={async (bom, asEstimate) => {
          const t = bomTotals(bom, price);
          setSaved((s) => ({ ...(s ?? { lead_id: 'test' }), ...bom, lead_id: 'test', updated_by_name: 'TEST', estimate: asEstimate ? { total: t.total, materials: t.materials, labour: t.labour, trophies: bom.trophies, by_name: 'TEST' } : s?.estimate ?? null }));
        }}
      />
    </div>
  );
}
