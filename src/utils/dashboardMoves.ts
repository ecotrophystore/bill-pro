// The dashboard's "next moves": what to do now, worked out from live data.
// Each move and each money card ends in one action that opens the records
// behind it, so a number always leads to a decision.
import { getDocAmount, getItemDate, isOpenLead, isWithinDateRange, parseDate, type DateRangeBounds } from './dashboardMetrics';
import type { Lead } from '../types';

export type MoveAction = { kind: 'go'; to: string } | { kind: 'drill'; type: string };
export type Move = {
  id: 'collect' | 'followups' | 'accepted' | 'waiting' | 'advances' | 'production';
  title: string;      // the move, verb first
  detail: string;     // why now
  amount: number | null;
  count: number;
  urgent: boolean;
  actionLabel: string;
  action: MoveAction;
};

type Bill = { status?: string; payment_status?: string; balance_amount?: unknown; advance_amount?: unknown; customer_name?: string; customer_id?: string };
type LeadLike = { leadStatus?: string; status?: string; qualification_status?: string; next_follow_up_date?: unknown; name?: string };
type QuoteLike = { status?: string; customer_name?: string };

const DAY = 86_400_000;
export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** What is still owed on a bill (0 when paid or cancelled). */
export function balanceDue(b: Bill): number {
  if (b.status === 'cancelled' || b.payment_status === 'paid') return 0;
  if (b.payment_status !== 'unpaid' && b.payment_status !== 'partial') return 0;
  const bal = Number(b.balance_amount);
  if (!isNaN(bal) && bal > 0) return bal;
  return Math.max(0, getDocAmount(b) - (Number(b.advance_amount) || 0));
}

export function buildMoves(input: {
  invoices: Bill[]; cashMemos: Bill[]; leads: LeadLike[]; quotations: QuoteLike[];
  advancesHeld: { total: number; count: number }; activeOrders: number; now: Date; stageLabels?: Record<string, string>;
}): Move[] {
  const { now } = input;
  const today = startOfDay(now);
  const moves: Move[] = [];

  // 1. Money to collect
  const owing = [...input.invoices, ...input.cashMemos]
    .map((b) => ({ b, due: balanceDue(b), date: getItemDate(b) }))
    .filter((x) => x.due > 0);
  if (owing.length) {
    const total = owing.reduce((s, x) => s + x.due, 0);
    const customers = new Set(owing.map((x) => x.b.customer_id || x.b.customer_name || Math.random())).size;
    const oldest = owing.filter((x) => x.date).sort((a, b) => a.date!.getTime() - b.date!.getTime())[0];
    const days = oldest ? Math.floor((today.getTime() - startOfDay(oldest.date!).getTime()) / DAY) : 0;
    moves.push({
      id: 'collect', title: `Collect ${inr(total)} from ${plural(customers, 'customer')}`,
      detail: oldest && days > 0 ? `Oldest: ${oldest.b.customer_name || 'a customer'}, waiting ${plural(days, 'day')}` : `${plural(owing.length, 'bill')} not fully paid`,
      amount: total, count: owing.length, urgent: days > 15, actionLabel: 'See who owes', action: { kind: 'go', to: '/invoices?pay=due' },
    });
  }

  // 2. Follow-ups due today or overdue
  const open = (l: LeadLike) => isOpenLead(l as Lead, input.stageLabels ?? {});
  const due = input.leads.filter((l) => {
    if (!open(l)) return false;
    const d = parseDate(l.next_follow_up_date);
    return (d && d < new Date(today.getTime() + DAY)) || l.status === 'follow_up' || l.qualification_status === 'Needs Follow-up';
  });
  if (due.length) {
    const overdue = due.filter((l) => { const d = parseDate(l.next_follow_up_date); return d && d < today; }).length;
    moves.push({
      id: 'followups', title: `Follow up ${plural(due.length, 'lead')}`,
      detail: overdue ? `${overdue} overdue, the rest due today` : 'All due today',
      amount: null, count: due.length, urgent: overdue > 0, actionLabel: 'See the leads', action: { kind: 'drill', type: 'pending_followups' },
    });
  }

  // 3. Accepted quotations not billed yet
  const accepted = input.quotations.filter((q) => q.status === 'accepted');
  if (accepted.length) {
    const total = accepted.reduce((s, q) => s + getDocAmount(q), 0);
    moves.push({
      id: 'accepted', title: `Bill ${plural(accepted.length, 'accepted quotation')}`,
      detail: `${inr(total)} agreed, no invoice yet`, amount: total, count: accepted.length, urgent: true,
      actionLabel: 'Make the bills', action: { kind: 'go', to: '/quotations?status=accepted' },
    });
  }

  // 4. Quotations sent more than 2 days ago with no answer
  const waiting = input.quotations.filter((q) => {
    if (q.status !== 'sent') return false;
    const d = getItemDate(q);
    return !d || today.getTime() - startOfDay(d).getTime() >= 2 * DAY;
  });
  if (waiting.length) {
    const total = waiting.reduce((s, q) => s + getDocAmount(q), 0);
    moves.push({
      id: 'waiting', title: `Chase ${plural(waiting.length, 'quotation')} with no reply`,
      detail: `${inr(total)} waiting 2+ days`, amount: total, count: waiting.length, urgent: false,
      actionLabel: 'See quotations', action: { kind: 'go', to: '/quotations?status=sent' },
    });
  }

  // 5. Advances received but not billed
  if (input.advancesHeld.count > 0) {
    moves.push({
      id: 'advances', title: `Bill ${inr(input.advancesHeld.total)} of advances`,
      detail: `${plural(input.advancesHeld.count, 'advance')} received, no bill yet`, amount: input.advancesHeld.total,
      count: input.advancesHeld.count, urgent: false, actionLabel: 'See advances', action: { kind: 'go', to: '/payments' },
    });
  }

  // 6. Orders on the shop floor
  if (input.activeOrders > 0) {
    moves.push({
      id: 'production', title: `Check ${plural(input.activeOrders, 'order')} in production`,
      detail: 'Make sure each has a delivery date', amount: null, count: input.activeOrders, urgent: false,
      actionLabel: 'See orders', action: { kind: 'drill', type: 'active_orders' },
    });
  }

  // Urgent first, otherwise keep the order above.
  return moves.map((m, i) => ({ m, i })).sort((a, b) => Number(b.m.urgent) - Number(a.m.urgent) || a.i - b.i).map((x) => x.m);
}

/** The same span just before `b` (e.g. this month so far → same days of last month). */
export function previousBounds(b: DateRangeBounds): DateRangeBounds | null {
  if (b.isAllTime) return null;
  const span = b.end.getTime() - b.start.getTime();
  const start = new Date(b.start);
  if (b.start.getDate() === 1 && b.end.getMonth() === b.start.getMonth() && b.end.getFullYear() === b.start.getFullYear()) {
    // This month so far → last month, same days.
    start.setMonth(start.getMonth() - 1);
    return { start, end: new Date(start.getTime() + span), isAllTime: false };
  }
  return { start: new Date(b.start.getTime() - span - 1), end: new Date(b.start.getTime() - 1), isAllTime: false };
}

export function billedIn(invoices: Bill[], cashMemos: Bill[], b: DateRangeBounds): number {
  return [...invoices, ...cashMemos].filter((x) => x.status !== 'cancelled' && isWithinDateRange(x, b)).reduce((s, x) => s + getDocAmount(x), 0);
}

export type Pulse = {
  id: 'sales' | 'received' | 'spent' | 'left';
  label: string; value: number; change: number | null; // % vs previous period
  before: number | null; // same span just before
  note: string; actionLabel: string; action: MoveAction; tone: 'good' | 'bad' | 'plain';
};

const pct = (now: number, was: number | null) => (was === null || was <= 0 ? null : Math.round(((now - was) / was) * 100));

export function buildPulse(p: {
  sales: number; salesBefore: number | null; received: number; receivedBefore: number | null;
  spent: number | null; owed: number; waitingQuotes: number;
}): Pulse[] {
  const sc = pct(p.sales, p.salesBefore);
  const rc = pct(p.received, p.receivedBefore);
  const cards: Pulse[] = [
    {
      id: 'sales', label: 'Billed', value: p.sales, change: sc, before: p.salesBefore && p.salesBefore > 0 ? p.salesBefore : null,
      note: p.sales === 0 ? `No bills yet in this period.${p.waitingQuotes ? ` ${plural(p.waitingQuotes, 'quotation')} waiting for a reply.` : ''}` : sc !== null && sc <= -10 ? `Down ${-sc}% on last period.${p.waitingQuotes ? ` ${plural(p.waitingQuotes, 'quotation')} still waiting for a reply.` : ''}`
        : sc !== null && sc >= 10 ? `Up ${sc}% on last period. Check stock for the extra orders.` : sc === null ? 'No earlier figures to compare with.' : 'About the same as last period.',
      actionLabel: (p.sales === 0 || (sc !== null && sc <= -10)) && p.waitingQuotes ? 'Chase quotations' : 'See what sold',
      action: (p.sales === 0 || (sc !== null && sc <= -10)) && p.waitingQuotes ? { kind: 'go', to: '/quotations?status=sent' } : { kind: 'drill', type: 'total_sales' },
      tone: sc === null ? 'plain' : sc <= -10 ? 'bad' : sc >= 10 ? 'good' : 'plain',
    },
    {
      id: 'received', label: 'Money received', value: p.received, change: rc, before: p.receivedBefore && p.receivedBefore > 0 ? p.receivedBefore : null,
      note: p.owed > 0 ? `${inr(p.owed)} is still owed to you.` : 'Nothing is owed to you right now.',
      actionLabel: p.owed > 0 ? 'See who owes' : 'See payments',
      action: p.owed > 0 ? { kind: 'go', to: '/invoices?pay=due' } : { kind: 'drill', type: 'payments_received' },
      tone: rc === null ? 'plain' : rc <= -10 ? 'bad' : rc >= 10 ? 'good' : 'plain',
    },
  ];
  if (p.spent !== null) {
    const left = p.received - p.spent;
    cards.push(
      { id: 'spent', label: 'Money spent', value: p.spent, change: null, before: null, note: 'Purchases and expenses in this period.', actionLabel: 'See where it went', action: { kind: 'drill', type: 'expenses' }, tone: 'plain' },
      {
        id: 'left', label: left >= 0 ? 'Left over' : 'Short by', value: Math.abs(left), change: null, before: null,
        note: left >= 0 ? 'Received minus spent. Keep some aside for next month\'s stock.' : 'More went out than came in. Collect dues and hold big purchases.',
        actionLabel: left >= 0 ? 'See purchases' : 'Collect dues', action: left >= 0 ? { kind: 'drill', type: 'purchases' } : { kind: 'go', to: '/invoices?pay=due' },
        tone: left >= 0 ? 'good' : 'bad',
      },
    );
  }
  return cards;
}
