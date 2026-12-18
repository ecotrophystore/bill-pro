import type { Lead } from '../types';

/** Turns Firestore Timestamps, {seconds}, ISO strings or Dates into a Date (or null). */
export function toDateValue(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const v = value as { toDate?: () => Date; seconds?: number };
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  const d = new Date(value as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d: Date) {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

/** Whole days from today to `d` (0 = today, negative = past). */
export function daysFromToday(d: Date): number {
  return Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / DAY_MS);
}

export type DueState = 'overdue' | 'today' | 'later' | 'none';

export interface NextAction {
  label: string;
  due: Date | null;
  state: DueState;
  dueText: string;
}

function formatDue(due: Date): string {
  const days = daysFromToday(due);
  const time = due.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0;
  if (due.getTime() < Date.now()) {
    const mins = Math.round((Date.now() - due.getTime()) / 60000);
    if (mins < 60) return `${mins}m overdue`;
    if (mins < 24 * 60) return `${Math.round(mins / 60)}h overdue`;
    return `${Math.abs(days)}d overdue`;
  }
  if (days === 0) return hasTime ? `Today ${time}` : 'Today';
  if (days === 1) return hasTime ? `Tomorrow ${time}` : 'Tomorrow';
  if (days < 7) return due.toLocaleDateString('en-IN', { weekday: 'short' }) + (hasTime ? ` ${time}` : '');
  return due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** The one thing the rep should do next on this deal, and when. */
export function getNextAction(lead: Lead): NextAction {
  const reminder = lead.active_reminder;
  const reminderOpen = reminder && reminder.status !== 'completed' && reminder.status !== 'dismissed';
  const reminderDue = reminderOpen ? toDateValue(reminder?.datetime) : null;
  const followUpDue = toDateValue(lead.next_follow_up_date);

  let label = '';
  let due: Date | null = null;
  if (reminderDue) {
    label = reminder?.title || 'Reminder';
    due = reminderDue;
  } else if (followUpDue) {
    label = lead.next_action || lead.followup_reason || 'Follow up';
    due = followUpDue;
  } else if (lead.next_action) {
    label = lead.next_action;
  }

  if (!label) return { label: '', due: null, state: 'none', dueText: '' };
  if (!due) return { label, due: null, state: 'later', dueText: 'No date' };

  const state: DueState = due.getTime() < Date.now() ? 'overdue' : daysFromToday(due) === 0 ? 'today' : 'later';
  return { label, due, state, dueText: formatDue(due) };
}

/** Event (or delivery) date countdown in days, or null when no date is known. */
export function getEventCountdown(lead: Lead): { days: number; date: Date; isDelivery: boolean } | null {
  const event = toDateValue(lead.event_date);
  const delivery = toDateValue(lead.delivery_date);
  const date = event || delivery;
  if (!date) return null;
  return { days: daysFromToday(date), date, isDelivery: !event };
}

export function formatCountdown(days: number): string {
  if (days < 0) return `${Math.abs(days)}d ago`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `in ${days}d`;
}

/** Days since the customer last wrote to us; null when we've never heard from them. */
export function daysSinceCustomerReply(lead: Lead): number | null {
  const last = toDateValue(lead.lastCustomerReplyAt) || toDateValue(lead.last_message_time);
  if (!last) return null;
  return Math.floor((Date.now() - last.getTime()) / DAY_MS);
}

export function formatQuantity(q: Lead['required_quantity']): string {
  if (q === undefined || q === null || q === '') return '';
  const n = Number(q);
  return Number.isFinite(n) && n > 0 ? `${n.toLocaleString('en-IN')} pcs` : String(q);
}

export function formatRupees(value?: number): string {
  if (!value) return '';
  if (value >= 100000) return `₹${(value / 100000).toFixed(value >= 1000000 ? 0 : 1).replace(/\.0$/, '')}L`;
  return `₹${value.toLocaleString('en-IN')}`;
}

// ---------------------------------------------------------------------------
// Quick filters
// ---------------------------------------------------------------------------

export type QuickFilterKey = 'event_14d' | 'no_reply_3d' | 'overdue';

export const QUICK_FILTERS: { key: QuickFilterKey; label: string; hint: string }[] = [
  { key: 'event_14d', label: 'Event within 14 days', hint: 'Event or delivery date in the next 14 days' },
  { key: 'no_reply_3d', label: 'No reply 3+ days', hint: 'Customer has not written for 3 days or more' },
  { key: 'overdue', label: 'Overdue follow-ups', hint: 'Reminder or follow-up time has passed' },
];

const CLOSED_STAGES = new Set(['completed', 'lost_cancelled', 'won', 'lost']);

export function matchesQuickFilter(lead: Lead, key: QuickFilterKey): boolean {
  switch (key) {
    case 'event_14d': {
      const c = getEventCountdown(lead);
      return Boolean(c && c.days >= 0 && c.days <= 14);
    }
    case 'no_reply_3d': {
      if (CLOSED_STAGES.has(lead.status)) return false;
      const d = daysSinceCustomerReply(lead);
      return d !== null && d >= 3;
    }
    case 'overdue':
      return getNextAction(lead).state === 'overdue';
    default:
      return true;
  }
}

/** Default column order: overdue → due today → later (soonest first) → no next action. */
export function compareByNextAction(a: Lead, b: Lead): number {
  const rank: Record<DueState, number> = { overdue: 0, today: 1, later: 2, none: 3 };
  const na = getNextAction(a);
  const nb = getNextAction(b);
  if (rank[na.state] !== rank[nb.state]) return rank[na.state] - rank[nb.state];
  const ta = na.due ? na.due.getTime() : Number.POSITIVE_INFINITY;
  const tb = nb.due ? nb.due.getTime() : Number.POSITIVE_INFINITY;
  if (ta !== tb) return ta - tb;
  // Tie-break: nearest event first
  const ea = getEventCountdown(a)?.days ?? Number.POSITIVE_INFINITY;
  const eb = getEventCountdown(b)?.days ?? Number.POSITIVE_INFINITY;
  return ea - eb;
}
