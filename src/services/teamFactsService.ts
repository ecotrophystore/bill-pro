// One read of today's HR facts for the dashboard: leave requests waiting for
// an answer and active people who have not checked in. HR and admin only
// (the security rules refuse everyone else).
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { istDate, istMinutes } from '../utils/attendance';
import { loadSettings } from './attendanceService';
import type { TeamFacts } from '../utils/dashboardMoves';

export async function loadTeamFacts(now = Date.now()): Promise<TeamFacts> {
  const today = istDate(now);
  const [settings, leaves, people, checkIns, onLeave] = await Promise.all([
    loadSettings(),
    getDocs(query(collection(db, 'leave_requests'), where('status', '==', 'pending'))),
    getDocs(collection(db, 'users')),
    getDocs(query(collection(db, 'attendance'), where('date', '==', today))),
    getDocs(query(collection(db, 'leave_requests'), where('status', '==', 'approved'))),
  ]);
  const weekday = new Date(`${today}T12:00:00+05:30`).getDay();
  const workingDay = !settings.holidays.includes(today) && !settings.weekly_off.includes(weekday);
  const [h, m] = settings.start_time.split(':').map(Number);
  const afterStartTime = workingDay && istMinutes(now) >= h * 60 + m + settings.grace_min;
  const came = new Set(checkIns.docs.map((d) => String(d.data().uid)));
  const away = new Set(onLeave.docs.map((d) => d.data()).filter((l) => String(l.from || '') <= today && today <= String(l.to || l.from || '')).map((l) => String(l.uid)));
  const notCheckedIn = people.docs
    .filter((d) => d.data().is_active !== false && d.data().role !== 'admin' && !came.has(d.id) && !away.has(d.id))
    .map((d) => String(d.data().name || 'Someone').trim().split(/\s+/)[0]);
  return { pendingLeaves: leaves.size, notCheckedIn, afterStartTime };
}
