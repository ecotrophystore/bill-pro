import test from 'node:test';
import assert from 'node:assert/strict';
import {
  istDate, istMinutes, distanceMeters, matchPlace, lateMinutes, statusForCheckIn, hoursWorked, datesInMonth, dayMark, monthTotals, DEFAULT_SETTINGS,
  type Place, type AttendanceDay,
} from './attendance';

const office: Place = { id: 'o', name: 'Office', lat: 13.0827, lng: 80.2707, radius_m: 150 };
const IST = (iso: string) => Date.parse(`${iso}+05:30`);

test('attendance: dates and minutes are India time', () => {
  assert.equal(istDate(IST('2026-12-31T23:30:00')), '2026-12-31');
  assert.equal(istDate(IST('2027-01-01T00:10:00')), '2027-01-01');
  assert.equal(istMinutes(IST('2026-12-31T09:45:00')), 585);
});

test('attendance: inside the office radius, outside a few streets away', () => {
  assert.ok(distanceMeters(13.0827, 80.2707, 13.0836, 80.2707) < 110);
  assert.equal(matchPlace(13.0830, 80.2709, 20, [office]).inside, true);
  const far = matchPlace(13.0900, 80.2707, 20, [office]);
  assert.equal(far.inside, false);
  assert.equal(far.place?.id, 'o');
  // Poor GPS gets at most 100 m of slack.
  assert.equal(matchPlace(13.0850, 80.2707, 5000, [office]).inside, false);
  assert.equal(matchPlace(13.08, 80.27, 10, []).inside, false);
});

test('attendance: late only after the grace minutes', () => {
  const s = { start_time: '09:30', grace_min: 15 };
  assert.equal(lateMinutes(IST('2026-12-31T09:44:00'), s), 0);
  assert.equal(lateMinutes(IST('2026-12-31T10:00:00'), s), 30);
  assert.equal(statusForCheckIn(true, 0), 'present');
  assert.equal(statusForCheckIn(true, 30), 'late');
  assert.equal(statusForCheckIn(false, 0), 'outside_pending');
});

test('attendance: month sheet marks and totals', () => {
  const s = { ...DEFAULT_SETTINGS, holidays: ['2026-12-25'] };
  const inAt = IST('2026-12-01T09:20:00');
  const full: AttendanceDay = { uid: 'u', date: '2026-12-01', status: 'present', check_in: { at: inAt, inside: true }, check_out: { at: inAt + 8 * 3600e3, inside: true } };
  const half: AttendanceDay = { ...full, date: '2026-12-02', check_out: { at: inAt + 3 * 3600e3, inside: true } };
  assert.equal(hoursWorked(full), 8);
  assert.equal(dayMark('2026-12-01', full, [], s, '2026-12-31'), 'P');
  assert.equal(dayMark('2026-12-02', half, [], s, '2026-12-31'), 'H');
  assert.equal(dayMark('2026-12-25', undefined, [], s, '2026-12-31'), 'HOL');
  assert.equal(dayMark('2026-12-27', undefined, [], s, '2026-12-31'), 'OFF'); // Sunday
  assert.equal(dayMark('2026-12-03', undefined, [{ uid: 'u', from: '2026-12-03', to: '2026-12-04', kind: 'sick', status: 'approved' }], s, '2026-12-31'), 'LV');
  assert.equal(dayMark('2026-12-08', undefined, [], s, '2026-12-31'), 'A');
  assert.equal(dayMark('2027-01-05', undefined, [], s, '2026-12-31'), '');
  assert.equal(datesInMonth('2027-02').length, 28);
  assert.deepEqual(monthTotals(['P', 'L', 'H', 'A', 'LV', 'OUT', 'OFF']), { present: 2, late: 1, half: 1, absent: 1, leave: 1, outside: 1 });
});
