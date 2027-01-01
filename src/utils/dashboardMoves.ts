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
  id: 'sales' | 'received' | 'spent' | 'left' | 'leads';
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

// ---------------------------------------------------------------------------
// Moves per team. Each team sees the decisions that are theirs to make;
// admin sees the most urgent from every team.

export type TeamRole = 'admin' | 'sales' | 'marketing' | 'accounts' | 'hr' | 'design' | 'production' | 'user';
export type TeamFacts = { pendingLeaves: number; notCheckedIn: string[]; afterStartTime: boolean };
type WorkLead = LeadLike & {
  id?: string; source?: string; created_at?: unknown; event_date?: string; delivery_date?: string; design_deadline?: string;
  design_status?: string; production_status?: string; materials_stock_status?: string;
};
export type TeamMove = Omit<Move, 'id'> & { id: string };

const dateOf = (v: unknown) => parseDate(v);
const daysUntil = (v: unknown, today: Date) => { const d = dateOf(v); return d ? Math.floor((startOfDay(d).getTime() - today.getTime()) / DAY) : null; };
const shortDate = (v: unknown) => dateOf(v)?.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) ?? '';
const dueTitle = (verb: string, n: number, noun: string, late: number, days: number) =>
  late === n ? `${verb} ${plural(n, `late ${noun}`)}` : late ? `${verb} ${plural(n, noun)}, ${late} late` : `${verb} ${plural(n, noun)} due in ${days} days`;

export function designMoves(leads: WorkLead[], now: Date, stageLabels: Record<string, string> = {}): TeamMove[] {
  const today = startOfDay(now);
  const open = leads.filter((l) => isOpenLead(l as Lead, stageLabels));
  const go: MoveAction = { kind: 'go', to: '/pipeline?pipeline=design_pipeline' };
  const out: TeamMove[] = [];
  const revisions = open.filter((l) => l.design_status === 'revisions_requested');
  if (revisions.length) out.push({ id: 'd_rev', title: `Make changes on ${plural(revisions.length, 'design')}`, detail: 'The customer asked for revisions', amount: null, count: revisions.length, urgent: true, actionLabel: 'Open designs', action: go });
  const dueSoon = open.filter((l) => l.design_status !== 'approved' && l.design_deadline && (daysUntil(l.design_deadline, today) ?? 99) <= 2);
  if (dueSoon.length) out.push({ id: 'd_due', title: dueTitle('Finish', dueSoon.length, 'design', dueSoon.filter((l) => (daysUntil(l.design_deadline, today) ?? 0) < 0).length, 2), detail: dueSoon.slice(0, 2).map((l) => `${l.name || 'Lead'} (${shortDate(l.design_deadline)})`).join(', '), amount: null, count: dueSoon.length, urgent: true, actionLabel: 'Open designs', action: go });
  const briefs = open.filter((l) => l.design_status === 'pending_brief');
  if (briefs.length) out.push({ id: 'd_new', title: `Start ${plural(briefs.length, 'new design')}`, detail: 'Brief received, not started', amount: null, count: briefs.length, urgent: false, actionLabel: 'Open designs', action: go });
  const proofs = open.filter((l) => l.design_status === 'proof_sent');
  if (proofs.length) out.push({ id: 'd_proof', title: `Get approval on ${plural(proofs.length, 'proof')}`, detail: 'Sent to the customer, no answer yet', amount: null, count: proofs.length, urgent: false, actionLabel: 'Open designs', action: go });
  return out;
}

export function productionMoves(leads: WorkLead[], now: Date, stageLabels: Record<string, string> = {}): TeamMove[] {
  const today = startOfDay(now);
  const open = leads.filter((l) => isOpenLead(l as Lead, stageLabels) && l.production_status && l.production_status !== 'dispatched');
  const go: MoveAction = { kind: 'go', to: '/pipeline?pipeline=production_pipeline' };
  const out: TeamMove[] = [];
  const failed = open.filter((l) => l.production_status === 'qc_failed');
  if (failed.length) out.push({ id: 'p_qc', title: `Redo ${plural(failed.length, 'order')} that failed checking`, detail: failed.slice(0, 2).map((l) => l.name || 'Order').join(', '), amount: null, count: failed.length, urgent: true, actionLabel: 'Open orders', action: go });
  const due = open.filter((l) => { const d = daysUntil(l.delivery_date || l.event_date, today); return d !== null && d <= 3; });
  if (due.length) out.push({ id: 'p_due', title: dueTitle('Finish', due.length, 'order', due.filter((l) => (daysUntil(l.delivery_date || l.event_date, today) ?? 0) < 0).length, 3), detail: due.slice(0, 2).map((l) => `${l.name || 'Order'} (${shortDate(l.delivery_date || l.event_date)})`).join(', '), amount: null, count: due.length, urgent: true, actionLabel: 'Open orders', action: go });
  const buy = open.filter((l) => l.materials_stock_status === 'need_to_buy');
  if (buy.length) out.push({ id: 'p_buy', title: `Buy materials for ${plural(buy.length, 'order')}`, detail: 'Marked "need to buy"', amount: null, count: buy.length, urgent: true, actionLabel: 'Open orders', action: go });
  const packed = open.filter((l) => l.production_status === 'packed');
  if (packed.length) out.push({ id: 'p_ship', title: `Dispatch ${plural(packed.length, 'packed order')}`, detail: 'Packed and waiting', amount: null, count: packed.length, urgent: false, actionLabel: 'Open orders', action: go });
  const noDate = open.filter((l) => !l.delivery_date && !l.event_date);
  if (noDate.length) out.push({ id: 'p_date', title: `Get a delivery date for ${plural(noDate.length, 'order')}`, detail: 'No delivery or event date saved', amount: null, count: noDate.length, urgent: false, actionLabel: 'Open orders', action: go });
  return out;
}

function newLeadMoves(leads: WorkLead[], now: Date, stageLabels: Record<string, string>): TeamMove[] {
  const today = startOfDay(now);
  const open = leads.filter((l) => isOpenLead(l as Lead, stageLabels));
  const untouched = open.filter((l) => !l.next_follow_up_date && (() => { const c = dateOf(l.created_at); return c && today.getTime() - startOfDay(c).getTime() >= DAY; })());
  return untouched.length ? [{ id: 'l_new', title: `Contact ${plural(untouched.length, 'lead')} with no next step`, detail: 'No follow-up date set, a day or more old', amount: null, count: untouched.length, urgent: untouched.length >= 3, actionLabel: 'See leads', action: { kind: 'go', to: '/leads' } }] : [];
}

export function hrMoves(f: TeamFacts): TeamMove[] {
  const out: TeamMove[] = [];
  if (f.pendingLeaves) out.push({ id: 'h_leave', title: `Answer ${plural(f.pendingLeaves, 'leave request')}`, detail: 'Waiting for approve or no', amount: null, count: f.pendingLeaves, urgent: true, actionLabel: 'Open attendance', action: { kind: 'go', to: '/attendance' } });
  if (f.afterStartTime && f.notCheckedIn.length) out.push({ id: 'h_absent', title: `Check on ${plural(f.notCheckedIn.length, 'person', 'people')} not checked in`, detail: f.notCheckedIn.slice(0, 3).join(', ') + (f.notCheckedIn.length > 3 ? ` and ${f.notCheckedIn.length - 3} more` : ''), amount: null, count: f.notCheckedIn.length, urgent: false, actionLabel: 'Open attendance', action: { kind: 'go', to: '/attendance' } });
  return out;
}

/** The moves one person should see, by team. */
export function movesForRole(role: TeamRole, p: {
  base: Move[]; leads: WorkLead[]; now: Date; stageLabels?: Record<string, string>; team?: TeamFacts | null;
}): TeamMove[] {
  const labels = p.stageLabels ?? {};
  const pick = (...ids: Move['id'][]) => p.base.filter((m) => ids.includes(m.id));
  const urgentFirst = (list: TeamMove[]) => list.map((m, i) => ({ m, i })).sort((a, b) => Number(b.m.urgent) - Number(a.m.urgent) || a.i - b.i).map((x) => x.m);
  switch (role) {
    case 'sales': return urgentFirst([...newLeadMoves(p.leads, p.now, labels), ...pick('followups', 'waiting', 'accepted', 'collect')]);
    case 'user': return urgentFirst(pick('followups', 'waiting', 'collect'));
    case 'marketing': return urgentFirst([...newLeadMoves(p.leads, p.now, labels), ...pick('followups')]);
    case 'accounts': return urgentFirst(pick('collect', 'accepted', 'advances'));
    case 'design': return designMoves(p.leads, p.now, labels);
    case 'production': return productionMoves(p.leads, p.now, labels);
    case 'hr': return p.team ? hrMoves(p.team) : [];
    default: {
      // Admin: the business moves, plus anything urgent from the teams.
      const teamUrgent = [...designMoves(p.leads, p.now, labels), ...productionMoves(p.leads, p.now, labels), ...(p.team ? hrMoves(p.team) : [])].filter((m) => m.urgent);
      return urgentFirst([...p.base, ...teamUrgent]).slice(0, 7);
    }
  }
}

/** New leads in a period, and where most came from (for the marketing card). */
export function leadsIn(leads: WorkLead[], b: DateRangeBounds): { count: number; topSource: string | null; topCount: number } {
  const inRange = leads.filter((l) => { const c = dateOf(l.created_at); return c && (b.isAllTime || (c >= b.start && c <= b.end)); });
  const bySource = new Map<string, number>();
  inRange.forEach((l) => { const s = String(l.source || 'Other').trim() || 'Other'; bySource.set(s, (bySource.get(s) || 0) + 1); });
  const top = [...bySource.entries()].sort((a, b) => b[1] - a[1])[0];
  return { count: inRange.length, topSource: top?.[0] ?? null, topCount: top?.[1] ?? 0 };
}

export function leadsPulse(now: { count: number; topSource: string | null; topCount: number }, before: number | null): Pulse {
  const ch = pct(now.count, before);
  return {
    id: 'leads', label: 'New leads', value: now.count, change: ch, before: before && before > 0 ? before : null,
    note: now.count === 0 ? 'No new leads yet in this period.' : now.topSource ? `Most from ${now.topSource} (${now.topCount}). Put more effort there.` : 'See where they came from.',
    actionLabel: 'See leads', action: { kind: 'go', to: '/leads' }, tone: ch === null ? 'plain' : ch <= -10 ? 'bad' : ch >= 10 ? 'good' : 'plain',
  };
}
