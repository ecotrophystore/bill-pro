// Attendance rules in one place: is a check-in inside the office or factory,
// is it late, how many hours, and the month sheet HR exports for salary.
// Dates are India time (IST), the way the team reads them.

export type Place = { id: string; name: string; lat: number; lng: number; radius_m: number };
export type AttendanceSettings = { places: Place[]; start_time: string; grace_min: number; half_day_hours: number; holidays: string[]; weekly_off: number[] };
export type Punch = { at: number; lat?: number; lng?: number; accuracy?: number; place_id?: string | null; place_name?: string | null; distance_m?: number | null; inside: boolean; selfie_path?: string };
export type AttendanceStatus = 'present' | 'late' | 'outside_pending' | 'outside_approved' | 'outside_rejected';
export type AttendanceDay = { id?: string; uid: string; name?: string; date: string; check_in?: Punch; check_out?: Punch; status: AttendanceStatus; late_minutes?: number };
export type LeaveRequest = { id?: string; uid: string; name?: string; from: string; to: string; kind: 'casual' | 'sick' | 'paid' | 'unpaid'; half_day?: boolean; reason?: string; status: 'pending' | 'approved' | 'rejected' };

export const DEFAULT_SETTINGS: AttendanceSettings = { places: [], start_time: '09:30', grace_min: 15, half_day_hours: 4, holidays: [], weekly_off: [0] };

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** yyyy-mm-dd in India time. */
export function istDate(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes after midnight in India time. */
export function istMinutes(ms: number): number {
  const d = new Date(ms + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function istTime(ms?: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Nearest place and whether the phone is inside it. GPS accuracy gives a little benefit of the doubt, capped at 100 m. */
export function matchPlace(lat: number, lng: number, accuracy: number, places: Place[]): { place: Place | null; distance: number | null; inside: boolean } {
  if (places.length === 0) return { place: null, distance: null, inside: false };
  let best: Place | null = null;
  let bestD = Infinity;
  for (const p of places) {
    const d = distanceMeters(lat, lng, p.lat, p.lng);
    if (d < bestD) { best = p; bestD = d; }
  }
  const slack = Math.min(Math.max(accuracy || 0, 0), 100);
  return { place: best, distance: bestD, inside: !!best && bestD <= best.radius_m + slack };
}

export function parseHHMM(v: string): number {
  const [h, m] = v.split(':').map((x) => parseInt(x, 10));
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 30);
}

export function lateMinutes(checkInMs: number, s: Pick<AttendanceSettings, 'start_time' | 'grace_min'>): number {
  const late = istMinutes(checkInMs) - parseHHMM(s.start_time);
  return late > s.grace_min ? late : 0;
}

export function statusForCheckIn(inside: boolean, late: number): AttendanceStatus {
  if (!inside) return 'outside_pending';
  return late > 0 ? 'late' : 'present';
}

export function hoursWorked(day: Pick<AttendanceDay, 'check_in' | 'check_out'>): number {
  if (!day.check_in?.at || !day.check_out?.at) return 0;
  return Math.max(0, Math.round(((day.check_out.at - day.check_in.at) / 3_600_000) * 10) / 10);
}

export function datesInMonth(yyyyMm: string): string[] {
  const [y, m] = yyyyMm.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${yyyyMm}-${String(i + 1).padStart(2, '0')}`);
}

export function leaveCovers(l: LeaveRequest, date: string) {
  return l.status === 'approved' && l.from <= date && date <= l.to;
}

export type DayMark = 'P' | 'L' | 'H' | 'A' | 'LV' | 'OFF' | 'HOL' | 'OUT' | '';

/** One letter per day for the month sheet. `today` stops future days showing as absent. */
export function dayMark(date: string, day: AttendanceDay | undefined, leaves: LeaveRequest[], s: AttendanceSettings, today: string): DayMark {
  if (day?.check_in) {
    if (day.status === 'outside_pending' || day.status === 'outside_rejected') return 'OUT';
    if (day.check_out && hoursWorked(day) < s.half_day_hours) return 'H';
    return day.status === 'late' ? 'L' : 'P';
  }
  const lv = leaves.find((l) => leaveCovers(l, date));
  if (lv) return 'LV';
  if (s.holidays.includes(date)) return 'HOL';
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (s.weekly_off.includes(weekday)) return 'OFF';
  return date < today ? 'A' : '';
}

export type MonthTotals = { present: number; late: number; half: number; absent: number; leave: number; outside: number };

export function monthTotals(marks: DayMark[]): MonthTotals {
  const t: MonthTotals = { present: 0, late: 0, half: 0, absent: 0, leave: 0, outside: 0 };
  for (const m of marks) {
    if (m === 'P') t.present++;
    else if (m === 'L') { t.present++; t.late++; }
    else if (m === 'H') t.half++;
    else if (m === 'A') t.absent++;
    else if (m === 'LV') t.leave++;
    else if (m === 'OUT') t.outside++;
  }
  return t;
}
