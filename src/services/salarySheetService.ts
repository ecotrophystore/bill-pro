// Monthly salary sheet: loads attendance, leave and pay for a month, and saves
// the sheet at salary_sheets/{YYYY-MM}. HR and admin only (see firestore.rules).
import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DEFAULT_SETTINGS, type AttendanceDay, type AttendanceSettings, type LeaveRequest } from '../utils/attendance';
import { normalizePay, type PayRecord } from '../utils/pay';
import { buildRow, countDays, type SheetInputs, type SheetRow } from '../utils/salarySheet';

export type SheetStatus = 'draft' | 'approved';
export type SalarySheetDoc = {
  month: string;
  status: SheetStatus;
  rows: SheetRow[];
  totals: { gross: number; deductions: number; net: number };
  prepared_by_name?: string;
  approved_by_name?: string;
  approved_at?: { toMillis?: () => number };
};

export type MonthData = {
  people: Array<{ uid: string; name: string; role: string; pay: PayRecord | null }>;
  days: AttendanceDay[];
  leaves: LeaveRequest[];
  settings: AttendanceSettings;
};

/** Everyone on the sheet is an active non-admin team member (HR can't read admin pay). */
export async function loadMonthData(month: string): Promise<MonthData> {
  const [usersSnap, daysSnap, leavesSnap, settingsSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('is_active', '==', true))),
    getDocs(query(collection(db, 'attendance'), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`))),
    getDocs(query(collection(db, 'leave_requests'), where('status', '==', 'approved'))),
    getDoc(doc(db, 'attendance_settings', 'main')),
  ]);
  const staff = usersSnap.docs.filter((u) => u.get('role') !== 'admin');
  const pays = await Promise.all(staff.map((u) => getDoc(doc(db, 'salaries', u.id)).catch(() => null)));
  return {
    people: staff.map((u, i) => ({
      uid: u.id,
      name: String(u.get('name') || u.get('email') || 'Team member'),
      role: String(u.get('role') || ''),
      pay: pays[i]?.exists() ? normalizePay(pays[i]!.data() as Partial<PayRecord>) : null,
    })),
    days: daysSnap.docs.map((d) => d.data() as AttendanceDay),
    leaves: leavesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as LeaveRequest) })).filter((l) => l.from <= `${month}-31` && l.to >= `${month}-01`),
    settings: settingsSnap.exists() ? { ...DEFAULT_SETTINGS, ...(settingsSnap.data() as Partial<AttendanceSettings>) } : DEFAULT_SETTINGS,
  };
}

export function watchSheet(month: string, cb: (s: SalarySheetDoc | null) => void) {
  return onSnapshot(doc(db, 'salary_sheets', month), (s) => cb(s.exists() ? (s.data() as SalarySheetDoc) : null), () => cb(null));
}

export async function saveSheet(month: string, rows: SheetRow[], totals: SalarySheetDoc['totals'], by: { uid: string; name: string }) {
  await setDoc(doc(db, 'salary_sheets', month), {
    month, status: 'draft', rows, totals,
    prepared_by: by.uid, prepared_by_name: by.name, updated_at: serverTimestamp(),
  });
}

export async function approveSheet(month: string, rows: SheetRow[], totals: SalarySheetDoc['totals'], by: { uid: string; name: string }) {
  await setDoc(doc(db, 'salary_sheets', month), {
    month, status: 'approved', rows, totals,
    approved_by: by.uid, approved_by_name: by.name, approved_at: serverTimestamp(), updated_at: serverTimestamp(),
  }, { merge: true });
}

/** Admin only: unlock an approved sheet to correct it. */
export async function reopenSheet(month: string) {
  await updateDoc(doc(db, 'salary_sheets', month), { status: 'draft', approved_by: null, approved_by_name: null, approved_at: null, updated_at: serverTimestamp() });
}

/** Works out every row for the month; keeps what HR already typed (by person). */
export function buildRows(month: string, data: MonthData, today: string, inputsByUid: Record<string, SheetInputs>): { rows: SheetRow[]; missing: string[] } {
  const rows: SheetRow[] = [];
  const missing: string[] = [];
  for (const p of data.people) {
    if (!p.pay) { missing.push(p.name); continue; }
    const pay = p.pay;
    const counts = countDays({ month, pay, days: data.days.filter((d) => d.uid === p.uid), leaves: data.leaves.filter((l) => l.uid === p.uid), settings: data.settings, today });
    rows.push(buildRow({ uid: p.uid, name: p.name, month, pay, counts, inputs: inputsByUid[p.uid] }));
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { rows, missing };
}
