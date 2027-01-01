// DEV only: salary sheet with sample TEST people and attendance. Nothing is saved.
import { useState } from 'react';
import { SalarySheetView } from '../../components/Team/SalarySheetView';
import { buildRows, type MonthData, type SalarySheetDoc } from '../../services/salarySheetService';
import { DEFAULT_SETTINGS, type AttendanceDay } from '../../utils/attendance';
import { emptyPay } from '../../utils/pay';
import { sheetTotals, type SheetRow } from '../../utils/salarySheet';

const ist = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+05:30`);
const days = (uid: string, skip: string[], late: string[] = [], short: string[] = []): AttendanceDay[] =>
  Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
    .filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0 && !skip.includes(d))
    .map((d) => ({ uid, date: d, status: late.includes(d) ? 'late' : 'present', check_in: { at: ist(d, late.includes(d) ? '10:20' : '09:25'), inside: true }, check_out: { at: ist(d, short.includes(d) ? '12:00' : '18:05'), inside: true } }));

const bank = { bank_name: 'TEST Bank', account_number: '123456789012', ifsc: 'SBIN0001234' };
const DATA: MonthData = {
  settings: { ...DEFAULT_SETTINGS, weekly_off: [0], holidays: ['2026-12-25'] },
  people: [
    { uid: 'a', name: 'TEST Aleksandra Wiśniewska-Kowalczyk', role: 'sales', pay: { ...emptyPay('full_time'), ...bank, monthly_fixed: 24000, monthly_variable: 3000, pf: 1800, tds: 200 } },
    { uid: 'b', name: 'TEST Jo', role: 'production', pay: { ...emptyPay('full_time'), ...bank, monthly_fixed: 18000, esi: 135 } },
    { uid: 'c', name: 'TEST Part-time Packer', role: 'production', pay: { ...emptyPay('part_time'), ...bank, rate: 120 } },
    { uid: 'd', name: 'TEST Laser Contractor', role: 'production', pay: { ...emptyPay('contract'), contract_rate: 35, contract_rate_per: 'piece', contract_start: '2026-10-01', contract_end: '2027-03-31' } },
    { uid: 'hr', name: 'TEST HR (me)', role: 'hr', pay: { ...emptyPay('full_time'), ...bank, monthly_fixed: 26000 } },
    { uid: 'e', name: 'TEST New Joiner', role: 'design', pay: null },
  ],
  days: [
    ...days('a', ['2026-12-10', '2026-12-11'], ['2026-12-02', '2026-12-09', '2026-12-16']),
    ...days('b', [], [], ['2026-12-19']),
    ...days('c', []).filter((_, i) => i % 3 === 0).map((d) => ({ ...d, check_out: { at: d.check_in!.at + 4 * 3600e3, inside: true } })),
    ...days('hr', []),
  ],
  leaves: [{ uid: 'a', from: '2026-12-10', to: '2026-12-10', kind: 'casual', status: 'approved' }],
};

export default function SalarySheetPreview() {
  const [month, setMonth] = useState('2026-12');
  const [saved, setSaved] = useState<SalarySheetDoc | null>(null);
  const [live, setLive] = useState<{ rows: SheetRow[]; missing: string[] } | null>(null);
  const [admin, setAdmin] = useState(false);
  const save = (rows: SheetRow[], status: SalarySheetDoc['status']) =>
    setSaved({ month, status, rows, totals: sheetTotals(rows), prepared_by_name: 'TEST HR', approved_by_name: status === 'approved' ? 'TEST HR' : undefined });
  return (
    <div>
      <div className="flex gap-2 px-4 pt-4 text-sm">
        <span className="font-semibold text-ink">Dev preview, sample data</span>
        <button className={`rounded-full px-3 ${!admin ? 'bg-ink text-white' : 'bg-paper'}`} onClick={() => setAdmin(false)}>as HR</button>
        <button className={`rounded-full px-3 ${admin ? 'bg-ink text-white' : 'bg-paper'}`} onClick={() => setAdmin(true)}>as admin</button>
      </div>
      <SalarySheetView
        key={month} month={month} onMonth={setMonth} saved={saved} live={live} loading={false}
        me="hr" isAdmin={admin}
        onRefresh={(inputs) => setLive(buildRows(month, DATA, '2027-01-01', inputs))}
        onSave={async (rows) => { save(rows, 'draft'); setLive(null); }}
        onApprove={async (rows) => { save(rows, 'approved'); setLive(null); }}
        onReopen={async () => setSaved((s) => (s ? { ...s, status: 'draft' } : s))}
      />
    </div>
  );
}
