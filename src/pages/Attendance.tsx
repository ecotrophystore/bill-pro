// Attendance: everyone checks in and out here (selfie + location) and asks
// for leave. Managers approve their team's leave and outside check-ins; HR
// sees everyone, exports the month to Excel and sets office places and times.
import { askText } from '../lib/askConfirm';
import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, where, limit } from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import toast from 'react-hot-toast';
import { LogIn, LogOut, MapPin, CalendarPlus, Download, Check, X, Plus, Trash2, Image as ImageIcon } from 'lucide-react';
import { db, storage } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useAccess } from '../contexts/AccessContext';
import { Card, PrimaryButton, QuietButton } from '../components/CRM/LeadWorkTabs';
import { SelfieCamera } from '../components/Attendance/SelfieCamera';
import {
  checkIn, checkOut, decide, getPosition, loadSettings, requestLeave, saveSettings,
} from '../services/attendanceService';
import {
  DEFAULT_SETTINGS, datesInMonth, dayMark, hoursWorked, istDate, istTime, monthTotals,
  type AttendanceDay, type AttendanceSettings, type LeaveRequest, type Place,
} from '../utils/attendance';
import type { User } from '../types';

const STATUS_TEXT: Record<string, string> = {
  present: 'On time', late: 'Late', outside_pending: 'Outside office · waiting for approval',
  outside_approved: 'Outside office · approved', outside_rejected: 'Outside office · not approved',
};
const MARK_STYLE: Record<string, string> = {
  P: 'bg-primary/10 text-primary-dark', L: 'bg-[#F6E7C8] text-[#8A5300]', H: 'bg-[#F6E7C8] text-[#8A5300]', A: 'bg-error/10 text-error',
  LV: 'bg-[#E8EEF0] text-[#2F4F5A]', OFF: 'text-secondary/60', HOL: 'text-secondary/60', OUT: 'bg-error/10 text-error', '': 'text-secondary/40',
};
const monthNow = () => istDate(Date.now()).slice(0, 7);

const SelfieLink: React.FC<{ path?: string }> = ({ path }) => {
  const [url, setUrl] = useState<string | null>(null);
  if (!path) return null;
  return url ? (
    <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Check-in selfie" className="h-10 w-10 rounded-full object-cover" /></a>
  ) : (
    <button type="button" onClick={() => void getDownloadURL(ref(storage, path)).then(setUrl).catch(() => toast.error('Selfie not available (older than 90 days?)'))} className="grid h-10 w-10 place-items-center rounded-full bg-well text-secondary hover:text-ink" aria-label="Show selfie"><ImageIcon size={16} /></button>
  );
};

/* ---------------- Me: check in / out, my month, leave ---------------- */

function MyAttendance({ me, settings }: { me: User & { id: string }; settings: AttendanceSettings }) {
  const today = istDate(Date.now());
  const month = monthNow();
  const [todayDoc, setTodayDoc] = useState<AttendanceDay | null>(null);
  const [days, setDays] = useState<AttendanceDay[]>([]);
  const [leaves, setLeaves] = useState<(LeaveRequest & { id: string })[]>([]);
  const [camera, setCamera] = useState<null | 'in' | 'out'>(null);
  const [busy, setBusy] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [lf, setLf] = useState({ from: today, to: today, kind: 'casual' as LeaveRequest['kind'], reason: '' });

  useEffect(() => onSnapshot(doc(db, 'attendance', `${me.id}_${today}`), (s) => setTodayDoc(s.exists() ? (s.data() as AttendanceDay) : null)), [me.id, today]);
  useEffect(() => onSnapshot(query(collection(db, 'attendance'), where('uid', '==', me.id), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`)), (s) => setDays(s.docs.map((d) => d.data() as AttendanceDay))), [me.id, month]);
  useEffect(() => onSnapshot(query(collection(db, 'leave_requests'), where('uid', '==', me.id), orderBy('from', 'desc'), limit(20)), (s) => setLeaves(s.docs.map((d) => ({ id: d.id, ...(d.data() as LeaveRequest) })))), [me.id]);

  const onPhoto = async (photo: Blob) => {
    setBusy(true);
    try {
      const pos = await getPosition();
      if (camera === 'in') {
        const r = await checkIn(me.id, me.name || me.email, photo, pos, settings);
        toast.success(!r.punch.inside ? `Checked in outside ${r.punch.place_name || 'office'} (${r.punch.distance_m ?? '?'} m away). Your manager will approve.` : r.late ? `Checked in, ${r.late} min late` : 'Checked in. Have a good day!');
      } else {
        await checkOut(me.id, today, photo, pos, settings);
        toast.success('Checked out. See you tomorrow!');
      }
      setCamera(null);
    } catch (err: any) {
      toast.error(err?.message || 'Could not save');
    } finally { setBusy(false); }
  };

  const sendLeave = async () => {
    if (lf.to < lf.from) { toast.error('"To" date is before "From"'); return; }
    await requestLeave({ uid: me.id, name: me.name || me.email, from: lf.from, to: lf.to, kind: lf.kind, reason: lf.reason.trim() }, me.manager_id);
    toast.success('Leave request sent');
    setLeaveOpen(false);
  };

  const byDate = new Map(days.map((d) => [d.date, d]));
  const marks = datesInMonth(month).map((d) => dayMark(d, byDate.get(d), leaves, settings, today));
  const totals = monthTotals(marks);
  const noPlaces = settings.places.length === 0;

  return (
    <div className="space-y-4">
      {camera && <SelfieCamera title={camera === 'in' ? 'Check in: take a selfie' : 'Check out: take a selfie'} busy={busy} onCapture={onPhoto} onCancel={() => !busy && setCamera(null)} />}

      <Card title="Today" subtitle={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}>
        {!todayDoc ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <button type="button" onClick={() => setCamera('in')} className="grid h-28 w-28 place-items-center rounded-full bg-primary text-white shadow-card transition-transform active:scale-95 hover:bg-primary-dark">
              <span className="flex flex-col items-center gap-1 text-sm font-bold"><LogIn size={26} aria-hidden /> Check in</span>
            </button>
            <p className="max-w-xs text-xs text-secondary">Takes a selfie and your location once. Office starts {settings.start_time}.</p>
            {noPlaces && <p className="max-w-xs text-xs text-[#8A5300]">HR hasn't set the office location yet, so every check-in needs approval for now.</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <SelfieLink path={todayDoc.check_in?.selfie_path} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">In at {istTime(todayDoc.check_in?.at)}{todayDoc.check_out ? ` · Out at ${istTime(todayDoc.check_out.at)} · ${hoursWorked(todayDoc)} h` : ''}</p>
                <p className={`text-xs ${todayDoc.status.startsWith('outside') || todayDoc.status === 'late' ? 'text-[#8A5300]' : 'text-secondary'}`}>
                  {STATUS_TEXT[todayDoc.status]}{todayDoc.late_minutes ? ` (${todayDoc.late_minutes} min)` : ''}
                  {todayDoc.check_in?.place_name ? <> · <MapPin size={11} className="inline" aria-hidden /> {todayDoc.check_in.place_name}</> : null}
                </p>
              </div>
            </div>
            {!todayDoc.check_out && <PrimaryButton onClick={() => setCamera('out')}><LogOut size={14} aria-hidden /> Check out</PrimaryButton>}
          </div>
        )}
      </Card>

      <Card title="This month" subtitle={`${totals.present} present · ${totals.late} late · ${totals.half} half days · ${totals.leave} leave · ${totals.absent} absent`}>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px]">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d} className="text-secondary">{d}</span>)}
          {Array.from({ length: new Date(`${month}-01T00:00:00Z`).getUTCDay() }).map((_, i) => <span key={`b${i}`} />)}
          {datesInMonth(month).map((d, i) => (
            <span key={d} title={`${d}: ${marks[i] || 'upcoming'}`} className={`rounded-input py-1.5 font-semibold tabular-nums ${MARK_STYLE[marks[i]]} ${d === today ? 'ring-2 ring-primary' : ''}`}>
              {Number(d.slice(8))}<span className="block text-[9px] font-bold">{marks[i]}</span>
            </span>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-secondary">P present · L late · H half day · LV leave · A absent · OUT outside office · OFF weekly off · HOL holiday</p>
      </Card>

      <Card title="Leave" action={<PrimaryButton onClick={() => setLeaveOpen((v) => !v)}><CalendarPlus size={14} aria-hidden /> Ask for leave</PrimaryButton>}>
        {leaveOpen && (
          <form className="mb-4 grid gap-2 rounded-input bg-surface p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void sendLeave(); }}>
            <label className="text-xs text-secondary">From<input type="date" required value={lf.from} onChange={(e) => setLf({ ...lf, from: e.target.value })} className="mt-1 h-10 w-full rounded-input bg-paper px-3 text-sm text-ink" /></label>
            <label className="text-xs text-secondary">To<input type="date" required value={lf.to} onChange={(e) => setLf({ ...lf, to: e.target.value })} className="mt-1 h-10 w-full rounded-input bg-paper px-3 text-sm text-ink" /></label>
            <label className="text-xs text-secondary">Type
              <select value={lf.kind} onChange={(e) => setLf({ ...lf, kind: e.target.value as LeaveRequest['kind'] })} className="mt-1 h-10 w-full rounded-input bg-paper px-3 text-sm text-ink">
                <option value="casual">Casual</option><option value="sick">Sick</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option>
              </select>
            </label>
            <label className="text-xs text-secondary">Reason<input value={lf.reason} onChange={(e) => setLf({ ...lf, reason: e.target.value })} placeholder="Optional" className="mt-1 h-10 w-full rounded-input bg-paper px-3 text-sm text-ink" /></label>
            <div className="flex justify-end gap-2 sm:col-span-2"><QuietButton onClick={() => setLeaveOpen(false)}>Cancel</QuietButton><PrimaryButton type="submit">Send request</PrimaryButton></div>
          </form>
        )}
        {leaves.length === 0 ? <p className="text-xs text-secondary">No leave requests yet.</p> : (
          <ul className="divide-y divide-black/[0.06]">
            {leaves.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 text-ink">{l.from === l.to ? l.from : `${l.from} → ${l.to}`} · <span className="capitalize">{l.kind}</span>{l.reason ? <span className="text-secondary"> · {l.reason}</span> : null}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold capitalize ${l.status === 'approved' ? 'bg-primary/10 text-primary-dark' : l.status === 'rejected' ? 'bg-error/10 text-error' : 'bg-well text-secondary'}`}>{l.status === 'rejected' ? 'not approved' : l.status}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ---------------- Team: approvals, today, month sheet ---------------- */

function TeamAttendance({ me, isHR, settings }: { me: User & { id: string }; isHR: boolean; settings: AttendanceSettings }) {
  const [people, setPeople] = useState<User[]>([]);
  const [month, setMonth] = useState(monthNow());
  const [days, setDays] = useState<(AttendanceDay & { id: string })[]>([]);
  const [leaves, setLeaves] = useState<(LeaveRequest & { id: string })[]>([]);
  const today = istDate(Date.now());

  useEffect(() => onSnapshot(collection(db, 'users'), (s) => setPeople(s.docs.map((d) => ({ ...(d.data() as User), id: d.id })).filter((u) => u.is_active !== false))), []);
  const team = useMemo(() => (isHR ? people : people.filter((p) => p.manager_id === me.id)), [people, isHR, me.id]);
  const teamIds = useMemo(() => new Set(team.map((t) => t.id)), [team]);

  // HR and admin read everyone at once. A manager may only read their own
  // reports (security rules), so they load one person at a time.
  const seesAll = me.role === 'admin' || me.role === 'hr';
  const reportKey = seesAll ? 'all' : team.map((t) => t.id).filter((id) => id !== me.id).sort().join(',');
  useEffect(() => {
    if (seesAll) {
      const a = onSnapshot(query(collection(db, 'attendance'), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`)), (s) => setDays(s.docs.map((d) => ({ id: d.id, ...(d.data() as AttendanceDay) }))));
      const l = onSnapshot(query(collection(db, 'leave_requests'), orderBy('from', 'desc'), limit(200)), (s) => setLeaves(s.docs.map((d) => ({ id: d.id, ...(d.data() as LeaveRequest) }))));
      return () => { a(); l(); };
    }
    const ids = reportKey ? reportKey.split(',') : [];
    const dayMap = new Map<string, (AttendanceDay & { id: string })[]>();
    const leaveMap = new Map<string, (LeaveRequest & { id: string })[]>();
    setDays([]); setLeaves([]);
    const offs = ids.flatMap((uid) => [
      onSnapshot(query(collection(db, 'attendance'), where('uid', '==', uid), where('date', '>=', `${month}-01`), where('date', '<=', `${month}-31`)), (s) => {
        dayMap.set(uid, s.docs.map((d) => ({ id: d.id, ...(d.data() as AttendanceDay) })));
        setDays([...dayMap.values()].flat());
      }, () => undefined),
      onSnapshot(query(collection(db, 'leave_requests'), where('uid', '==', uid), orderBy('from', 'desc'), limit(30)), (s) => {
        leaveMap.set(uid, s.docs.map((d) => ({ id: d.id, ...(d.data() as LeaveRequest) })));
        setLeaves([...leaveMap.values()].flat());
      }, () => undefined),
    ]);
    return () => offs.forEach((off) => off());
  }, [seesAll, reportKey, month]);

  const mine = (uid: string) => teamIds.has(uid) && uid !== me.id;
  const pendingOutside = days.filter((d) => d.status === 'outside_pending' && mine(d.uid));
  const pendingLeave = leaves.filter((l) => l.status === 'pending' && mine(l.uid));
  const todays = days.filter((d) => d.date === today && teamIds.has(d.uid));
  const by = me.name || me.email || 'Manager';

  const act = async (fn: () => Promise<void>) => { try { await fn(); toast.success('Done'); } catch (e: any) { toast.error(e?.message || 'Could not save'); } };

  const exportMonth = async () => {
    const XLSX = await import('xlsx');
    const dates = datesInMonth(month);
    const rows = team.map((p) => {
      const pd = new Map(days.filter((d) => d.uid === p.id).map((d) => [d.date, d]));
      const pl = leaves.filter((l) => l.uid === p.id);
      const marks = dates.map((d) => dayMark(d, pd.get(d), pl, settings, today));
      const t = monthTotals(marks);
      const row: Record<string, string | number> = { Name: p.name || p.email, Department: p.department || '' };
      dates.forEach((d, i) => { row[d.slice(8)] = marks[i]; });
      return { ...row, Present: t.present, Late: t.late, 'Half day': t.half, Leave: t.leave, Absent: t.absent, Outside: t.outside };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, month);
    XLSX.writeFile(wb, `Attendance-${month}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <Card title="Waiting for you" subtitle={pendingOutside.length + pendingLeave.length === 0 ? 'Nothing to approve' : undefined}>
        {pendingOutside.length + pendingLeave.length > 0 && (
          <ul className="divide-y divide-black/[0.06]">
            {pendingOutside.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <SelfieLink path={d.check_in?.selfie_path} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{d.name} · checked in outside office</p>
                  <p className="text-xs text-secondary">{d.date} at {istTime(d.check_in?.at)} · {d.check_in?.distance_m != null ? `${d.check_in.distance_m} m from ${d.check_in.place_name}` : 'no office set'}
                    {d.check_in?.lat != null && <> · <a className="text-primary underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${d.check_in.lat},${d.check_in.lng}`}>map</a></>}</p>
                </div>
                <QuietButton onClick={() => void act(() => decide({ kind: 'attendance', id: d.id, uid: d.uid, label: `Check-in on ${d.date}` }, false, by))}><X size={14} aria-hidden /> No</QuietButton>
                <PrimaryButton onClick={() => void act(() => decide({ kind: 'attendance', id: d.id, uid: d.uid, label: `Check-in on ${d.date}` }, true, by))}><Check size={14} aria-hidden /> Approve</PrimaryButton>
              </li>
            ))}
            {pendingLeave.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{l.name} · <span className="capitalize">{l.kind}</span> leave</p>
                  <p className="text-xs text-secondary">{l.from === l.to ? l.from : `${l.from} → ${l.to}`}{l.reason ? ` · ${l.reason}` : ''}</p>
                </div>
                <QuietButton onClick={async () => { const r = await askText({ title: `Say no to ${l.name}'s leave?`, placeholder: 'Reason (optional)', danger: true, confirmLabel: 'Say no' }); if (r !== null) void act(() => decide({ kind: 'leave', id: l.id, uid: l.uid, label: 'Leave request' }, false, by, r.trim() || undefined)); }}><X size={14} aria-hidden /> No</QuietButton>
                <PrimaryButton onClick={() => void act(() => decide({ kind: 'leave', id: l.id, uid: l.uid, label: 'Leave request' }, true, by))}><Check size={14} aria-hidden /> Approve</PrimaryButton>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Today" subtitle={`${todays.length} of ${team.length} checked in`}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {team.map((p) => {
            const d = todays.find((t) => t.uid === p.id);
            const onLeave = leaves.some((l) => l.uid === p.id && l.status === 'approved' && l.from <= today && today <= l.to);
            return (
              <li key={p.id} className="flex items-center gap-3 rounded-input bg-surface px-3 py-2">
                <SelfieLink path={d?.check_in?.selfie_path} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{p.name || p.email}</span>
                  <span className="block text-xs text-secondary">{d ? `In ${istTime(d.check_in?.at)}${d.check_out ? ` · Out ${istTime(d.check_out.at)}` : ''} · ${STATUS_TEXT[d.status]}` : onLeave ? 'On leave' : 'Not checked in'}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card
        title="Month sheet"
        action={<>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-input bg-surface px-2 text-xs text-ink" aria-label="Month" />
          <PrimaryButton onClick={() => void exportMonth()}><Download size={14} aria-hidden /> Excel</PrimaryButton>
        </>}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead><tr className="text-left text-secondary"><th className="py-1.5 pr-3">Name</th><th>Present</th><th>Late</th><th>Half</th><th>Leave</th><th>Absent</th><th>Outside</th></tr></thead>
            <tbody>
              {team.map((p) => {
                const pd = new Map(days.filter((d) => d.uid === p.id).map((d) => [d.date, d]));
                const t = monthTotals(datesInMonth(month).map((d) => dayMark(d, pd.get(d), leaves.filter((l) => l.uid === p.id), settings, today)));
                return (
                  <tr key={p.id} className="border-t border-black/[0.06] tabular-nums text-ink">
                    <td className="py-2 pr-3 font-medium">{p.name || p.email}</td><td>{t.present}</td><td>{t.late}</td><td>{t.half}</td><td>{t.leave}</td>
                    <td className={t.absent ? 'font-bold text-error' : ''}>{t.absent}</td><td>{t.outside}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------- Settings (HR) ---------------- */

function AttendanceSettingsPanel({ settings, by, onSaved }: { settings: AttendanceSettings; by: string; onSaved: (s: AttendanceSettings) => void }) {
  const [s, setS] = useState(settings);
  const [holiday, setHoliday] = useState('');
  const addHere = async () => {
    try {
      const pos = await getPosition();
      const name = await askText({ title: 'Name this place', placeholder: 'e.g. Office or Factory', required: true });
      if (!name?.trim()) return;
      const place: Place = { id: `p${Date.now()}`, name: name.trim(), lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6, radius_m: 150 };
      setS({ ...s, places: [...s.places, place] });
    } catch (e: any) { toast.error(e?.message || 'No location'); }
  };
  const save = async () => { await saveSettings(s, by); onSaved(s); toast.success('Attendance settings saved'); };
  const field = 'h-9 rounded-input bg-surface px-3 text-sm text-ink';
  return (
    <Card title="Attendance settings" subtitle="Where people may check in, and office timings." action={<PrimaryButton onClick={() => void save()}>Save settings</PrimaryButton>}>
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-xs font-semibold text-ink">Office and factory locations</p>
          {s.places.length === 0 && <p className="mb-2 text-xs text-secondary">None yet. Stand inside the office with your phone and tap "Add where I am".</p>}
          <ul className="space-y-2">
            {s.places.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-input bg-surface px-3 py-2 text-sm">
                <MapPin size={14} className="text-primary" aria-hidden />
                <input value={p.name} onChange={(e) => setS({ ...s, places: s.places.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)) })} className="h-8 min-w-0 flex-1 rounded-input bg-paper px-2" aria-label="Place name" />
                <label className="flex items-center gap-1 text-xs text-secondary">within
                  <input type="number" min={30} max={2000} value={p.radius_m} onChange={(e) => setS({ ...s, places: s.places.map((x) => (x.id === p.id ? { ...x, radius_m: Number(e.target.value) || 150 } : x)) })} className="h-8 w-20 rounded-input bg-paper px-2 text-ink" /> m</label>
                <a href={`https://maps.google.com/?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="text-xs text-primary underline">map</a>
                <button type="button" onClick={() => setS({ ...s, places: s.places.filter((x) => x.id !== p.id) })} className="p-1 text-secondary hover:text-error" aria-label={`Remove ${p.name}`}><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
          <QuietButton className="mt-2" onClick={() => void addHere()}><Plus size={14} aria-hidden /> Add where I am</QuietButton>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-secondary">Office starts<input type="time" value={s.start_time} onChange={(e) => setS({ ...s, start_time: e.target.value })} className={`mt-1 w-full ${field}`} /></label>
          <label className="text-xs text-secondary">Grace minutes<input type="number" min={0} max={120} value={s.grace_min} onChange={(e) => setS({ ...s, grace_min: Number(e.target.value) || 0 })} className={`mt-1 w-full ${field}`} /></label>
          <label className="text-xs text-secondary">Half day if under (hours)<input type="number" min={1} max={12} step={0.5} value={s.half_day_hours} onChange={(e) => setS({ ...s, half_day_hours: Number(e.target.value) || 4 })} className={`mt-1 w-full ${field}`} /></label>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-ink">Weekly off</p>
          <div className="flex flex-wrap gap-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
              <label key={d} className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs text-ink">
                <input type="checkbox" checked={s.weekly_off.includes(i)} onChange={() => setS({ ...s, weekly_off: s.weekly_off.includes(i) ? s.weekly_off.filter((x) => x !== i) : [...s.weekly_off, i] })} className="accent-[#006766]" /> {d}
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-ink">Holidays</p>
          <div className="flex flex-wrap gap-2">
            {[...s.holidays].sort().map((h) => (
              <span key={h} className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs text-ink">{h}
                <button type="button" onClick={() => setS({ ...s, holidays: s.holidays.filter((x) => x !== h) })} aria-label={`Remove ${h}`} className="text-secondary hover:text-error"><X size={12} /></button></span>
            ))}
          </div>
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (holiday && !s.holidays.includes(holiday)) setS({ ...s, holidays: [...s.holidays, holiday] }); setHoliday(''); }}>
            <input type="date" value={holiday} onChange={(e) => setHoliday(e.target.value)} className={field} aria-label="Holiday date" />
            <QuietButton type="submit"><Plus size={14} aria-hidden /> Add holiday</QuietButton>
          </form>
        </div>
      </div>
    </Card>
  );
}

export default function Attendance() {
  const { dbUser, user } = useAuth();
  const { can } = useAccess();
  const [settings, setSettings] = useState<AttendanceSettings>(DEFAULT_SETTINGS);
  const [tab, setTab] = useState<'me' | 'team' | 'settings'>('me');
  const [hasReports, setHasReports] = useState(false);
  const isHR = can('attendance', 'approve');

  useEffect(() => { void loadSettings().then(setSettings); }, []);
  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db, 'users'), where('manager_id', '==', user.uid), limit(1)), (s) => setHasReports(!s.empty));
  }, [user]);

  if (!user || !dbUser) return null;
  const me = { ...dbUser, id: user.uid };
  const tabs: [typeof tab, string][] = [['me', 'My attendance'], ...((isHR || hasReports) ? [['team', isHR ? 'Everyone' : 'My team'] as [typeof tab, string]] : []), ...(isHR ? [['settings', 'Settings'] as [typeof tab, string]] : [])];

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-secondary">Attendance</p>
          <h1 className="text-2xl font-bold text-ink">{tab === 'me' ? `Hi, ${(dbUser.name || '').split(' ')[0] || 'there'}` : tab === 'team' ? 'Team attendance' : 'Attendance settings'}</h1>
        </div>
        {tabs.length > 1 && (
          <nav className="flex gap-1 rounded-full bg-well p-1" aria-label="Attendance sections">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tab === id ? 'bg-paper text-ink shadow-card' : 'text-secondary hover:text-ink'}`}>{label}</button>
            ))}
          </nav>
        )}
      </header>
      {tab === 'me' && <MyAttendance me={me} settings={settings} />}
      {tab === 'team' && <TeamAttendance me={me} isHR={isHR} settings={settings} />}
      {tab === 'settings' && isHR && <AttendanceSettingsPanel settings={settings} by={dbUser.name || dbUser.email} onSaved={setSettings} />}
    </div>
  );
}
