// Check-in / check-out, leave requests and the HR settings, in Firestore.
//   attendance/{uid}_{yyyy-mm-dd}  one doc per person per day
//   leave_requests/{id}
//   attendance_settings/main       places, start time, holidays
// Selfies go to Storage at attendance_selfies/{uid}/{date}_{in|out}.jpg and
// are deleted after 90 days by a scheduled Cloud Function.
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '../lib/firebase';
import {
  DEFAULT_SETTINGS, istDate, lateMinutes, matchPlace, statusForCheckIn,
  type AttendanceSettings, type LeaveRequest, type Punch,
} from '../utils/attendance';

export async function loadSettings(): Promise<AttendanceSettings> {
  const snap = await getDoc(doc(db, 'attendance_settings', 'main'));
  return snap.exists() ? { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<AttendanceSettings>) } : DEFAULT_SETTINGS;
}

export async function saveSettings(s: AttendanceSettings, by: string) {
  await setDoc(doc(db, 'attendance_settings', 'main'), { ...s, updated_by: by, updated_at: serverTimestamp() });
}

export function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This phone cannot share location.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, (e) => reject(new Error(
      e.code === e.PERMISSION_DENIED ? 'Location blocked. Allow location for Bill Pro in your phone settings.' : 'Could not get your location. Step outside or turn on GPS and try again.'
    )), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

async function punch(uid: string, kind: 'in' | 'out', photo: Blob, pos: GeolocationPosition, settings: AttendanceSettings): Promise<Punch> {
  const at = Date.now();
  const date = istDate(at);
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  const m = matchPlace(lat, lng, accuracy, settings.places);
  const path = `attendance_selfies/${uid}/${date}_${kind}.jpg`;
  await uploadBytes(ref(storage, path), photo, { contentType: 'image/jpeg' });
  return {
    at, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, accuracy: Math.round(accuracy),
    place_id: m.place?.id ?? null, place_name: m.place?.name ?? null, distance_m: m.distance, inside: m.inside, selfie_path: path,
  };
}

export async function checkIn(uid: string, name: string, photo: Blob, pos: GeolocationPosition, settings: AttendanceSettings) {
  const p = await punch(uid, 'in', photo, pos, settings);
  const late = lateMinutes(p.at, settings);
  const date = istDate(p.at);
  await setDoc(doc(db, 'attendance', `${uid}_${date}`), {
    uid, name, date, check_in: p, status: statusForCheckIn(p.inside, late), late_minutes: late, created_at: serverTimestamp(),
  });
  return { punch: p, late };
}

export async function checkOut(uid: string, date: string, photo: Blob, pos: GeolocationPosition, settings: AttendanceSettings) {
  const p = await punch(uid, 'out', photo, pos, settings);
  await updateDoc(doc(db, 'attendance', `${uid}_${date}`), { check_out: p, updated_at: serverTimestamp() });
  return p;
}

export async function requestLeave(l: Omit<LeaveRequest, 'status' | 'id'>, managerId: string | undefined) {
  await addDoc(collection(db, 'leave_requests'), { ...l, manager_id: managerId || null, status: 'pending', created_at: serverTimestamp() });
}

/** Approve or send back a leave or an outside check-in, and tell the person. */
export async function decide(
  target: { kind: 'leave'; id: string; uid: string; label: string } | { kind: 'attendance'; id: string; uid: string; label: string },
  approve: boolean, byName: string, note?: string
) {
  if (target.kind === 'leave') {
    await updateDoc(doc(db, 'leave_requests', target.id), { status: approve ? 'approved' : 'rejected', decided_by: byName, decided_note: note || null, decided_at: serverTimestamp() });
  } else {
    await updateDoc(doc(db, 'attendance', target.id), { status: approve ? 'outside_approved' : 'outside_rejected', decided_by: byName, decided_note: note || null, decided_at: serverTimestamp() });
  }
  await addDoc(collection(db, 'notifications'), {
    user_id: target.uid, type: 'attendance',
    title: `${target.label} ${approve ? 'approved' : 'not approved'}`,
    message: `${byName} ${approve ? 'approved' : 'did not approve'} it.${note ? ` Note: ${note}` : ''}`,
    link: '/attendance', is_read: false, created_at: serverTimestamp(),
  });
}
