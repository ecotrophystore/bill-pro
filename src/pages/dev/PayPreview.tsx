// DEV only: the Work & pay dialog with sample data. Saves stay in memory.
import { useState } from 'react';
import { PayDialog } from '../../components/Team/PayDialog';
import type { PayHistoryEntry } from '../../services/payService';
import { emptyPay, payChanges, payLine, type PayRecord } from '../../utils/pay';

const SAMPLE: PayRecord = { ...emptyPay('full_time'), monthly_fixed: 22000, monthly_variable: 3000, pf: 1800, tds: 200, bank_name: 'TEST Bank', account_name: 'TEST Person', account_number: '123456789012', ifsc: 'SBIN0001234' };

export default function PayPreview() {
  const [rec, setRec] = useState<PayRecord | null>(SAMPLE);
  const [history, setHistory] = useState<PayHistoryEntry[]>([]);
  const [open, setOpen] = useState(true);
  return (
    <div className="space-y-3 p-6">
      <h1 className="text-xl font-bold text-ink">Work &amp; pay preview (dev only, sample data)</h1>
      <div className="flex gap-2">
        <button className="rounded-btn bg-ink px-3 py-1.5 text-sm text-white" onClick={() => setOpen(true)}>Open dialog</button>
        <button className="rounded-btn bg-paper px-3 py-1.5 text-sm" onClick={() => { setRec(null); setHistory([]); setOpen(true); }}>New person (no record)</button>
      </div>
      <p className="text-sm text-secondary" data-testid="line">{rec ? payLine(rec) : 'No record'}</p>
      {open && (
        <PayDialog
          person={{ id: 'test', name: 'TEST Aleksandra Wiśniewska-Kowalczyk' }}
          current={rec} history={history} onClose={() => setOpen(false)}
          onSave={async (next, reason) => {
            setHistory((h) => [{ id: String(h.length + 1), changes: payChanges(rec, next), reason, by_name: 'TEST HR' }, ...h]);
            setRec(next);
          }}
        />
      )}
    </div>
  );
}
