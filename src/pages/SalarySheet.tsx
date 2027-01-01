// Monthly salary sheet (HR and admin). Builds from attendance, leave and pay;
// HR saves, checks and approves it, then downloads the bank file.
import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { SalarySheetView } from '../components/Team/SalarySheetView';
import { approveSheet, buildRows, loadMonthData, reopenSheet, saveSheet, watchSheet, type SalarySheetDoc } from '../services/salarySheetService';
import { istDate } from '../utils/attendance';
import { sheetTotals, type SheetInputs, type SheetRow } from '../utils/salarySheet';

function lastMonth(today: string) {
  const [y, m] = today.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}

export default function SalarySheet() {
  const { dbUser } = useAuth();
  const [today] = useState(() => istDate(Date.now()));
  const [month, setMonth] = useState(() => lastMonth(today));
  const [saved, setSaved] = useState<SalarySheetDoc | null | undefined>(undefined);
  const [live, setLive] = useState<{ rows: SheetRow[]; missing: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchSheet(month, setSaved), [month]);

  const by = { uid: dbUser?.id || '', name: dbUser?.name || dbUser?.email || 'HR' };

  async function refresh(inputs: Record<string, SheetInputs>) {
    setLoading(true); setError(null);
    try { setLive(buildRows(month, await loadMonthData(month), today, inputs)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load attendance'); }
    finally { setLoading(false); }
  }

  return (
    <>
      {error && <p className="mx-auto max-w-7xl px-4 pt-4 text-sm text-error">{error}</p>}
      <SalarySheetView
        key={month}
        month={month}
        onMonth={(m) => { setLive(null); setSaved(undefined); setMonth(m); }}
        saved={saved}
        live={live}
        loading={loading}
        me={dbUser?.id || ''}
        isAdmin={dbUser?.role === 'admin'}
        onRefresh={refresh}
        onSave={async (rows) => { await saveSheet(month, rows, sheetTotals(rows), by); setLive(null); }}
        onApprove={async (rows) => { await approveSheet(month, rows, sheetTotals(rows), by); setLive(null); }}
        onReopen={() => reopenSheet(month)}
      />
    </>
  );
}
