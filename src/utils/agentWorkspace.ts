/**
 * Live agent workspace: the task format the engine writes to Firestore
 * `agent_tasks`, the floor layout (one island per team) and the demo order
 * shown while no agent is switched on yet.
 */
import type { AgentCard, TeamId } from './agentRegistry';

export type TaskStatus = 'queued' | 'working' | 'waiting_person' | 'stuck' | 'done';

/** One job moving through the agents. The engine updates it at every step. */
export interface AgentTask {
  id: string;
  title: string;            // "Order 214 · St. Mary's School · 80 trophies"
  ref?: string;             // short tag shown on the parcel, e.g. "#214"
  agentId: string;          // who holds it now
  status: TaskStatus;
  note: string;             // what the agent is doing, one line
  waitingFor?: string;      // the person, when status is waiting_person
  path: string[];           // agent ids it has passed through, oldest first
  updatedAt: number;        // ms
}

export type IslandId = TeamId | 'leaders';

export interface Island { id: IslandId; label: string; x: number; y: number; w: number; d: number; tint: string; edge: string }

/** Floor in grid units. Colours are warm tints of the Bill Pro palette. */
export const ISLANDS: Island[] = [
  { id: 'sales',      label: 'Sales',      x: 0,  y: 0,  w: 12, d: 8, tint: '#2F6B66', edge: '#1D4441' },
  { id: 'marketing',  label: 'Marketing',  x: 14, y: 0,  w: 12, d: 8, tint: '#7A4E67', edge: '#4D3141' },
  { id: 'leaders',    label: 'Chief & managers', x: 28, y: 0, w: 8, d: 7, tint: '#4E5478', edge: '#31354C' },
  { id: 'design',     label: 'Design',     x: 0,  y: 10, w: 12, d: 7, tint: '#8A6640', edge: '#574029' },
  { id: 'production', label: 'Production', x: 14, y: 10, w: 12, d: 8, tint: '#7B5138', edge: '#4D3323' },
  { id: 'purchase',   label: 'Purchase',   x: 28, y: 10, w: 8, d: 7, tint: '#6A6540', edge: '#433F28' },
  { id: 'accounts',   label: 'Accounts',   x: 5,  y: 20, w: 10, d: 6, tint: '#44684C', edge: '#2B4230' },
  { id: 'hr',         label: 'HR',         x: 18, y: 20, w: 10, d: 6, tint: '#64527A', edge: '#3F344D' },
];

/** Width kept free on the right of every island for that team's own things (machines, shelves, boards). */
export const PROP_ZONE = 2.8;

export const islandOf = (c: Pick<AgentCard, 'team' | 'level'>): IslandId =>
  c.level === 'chief' || c.level === 'manager' ? 'leaders' : (c.team as TeamId);

export interface Seat { agentId: string; island: IslandId; x: number; y: number }

/** Desk positions: the head sits at the front-left, workers fill rows by step. */
export function seatAgents(cards: AgentCard[]): Seat[] {
  const seats: Seat[] = [];
  for (const isl of ISLANDS) {
    const here = cards.filter((c) => islandOf(c) === isl.id)
      .sort((a, b) => rank(a) - rank(b) || a.step - b.step);
    const colGap = 2.1;
    const deskW = isl.w - PROP_ZONE;
    const cols = Math.max(1, Math.floor((deskW - 0.8) / colGap));
    const rows = Math.max(1, Math.ceil(here.length / cols));
    const rowGap = Math.min(1.8, (isl.d - 1.6) / rows);
    const left = isl.x + (deskW - (cols - 1) * colGap) / 2;
    here.forEach((c, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      seats.push({ agentId: c.id, island: isl.id, x: left + col * colGap, y: isl.y + 1.0 + row * rowGap });
    });
  }
  return seats;
}
const rank = (c: AgentCard) => ({ chief: 0, manager: 1, head: 2, worker: 3 }[c.level]);

export interface IslandStats { agents: number; on: number; doing: number; waiting: number; stuck: number; done: number }

export function islandStats(cards: AgentCard[], tasks: AgentTask[]): Record<IslandId, IslandStats> {
  const out = Object.fromEntries(ISLANDS.map((i) => [i.id, { agents: 0, on: 0, doing: 0, waiting: 0, stuck: 0, done: 0 }])) as Record<IslandId, IslandStats>;
  const where = new Map(cards.map((c) => [c.id, islandOf(c)]));
  cards.forEach((c) => { const s = out[islandOf(c)]; s.agents++; if (c.enabled) s.on++; });
  tasks.forEach((t) => {
    const isl = where.get(t.agentId); if (!isl) return;
    const s = out[isl];
    if (t.status === 'working' || t.status === 'queued') s.doing++;
    else if (t.status === 'waiting_person') s.waiting++;
    else if (t.status === 'stuck') s.stuck++;
    else s.done++;
  });
  return out;
}

/** The demo order: one school order through every team and back to the customer. */
export const DEMO_STEPS: { agentId: string; status: TaskStatus; note: string; waitingFor?: string }[] = [
  { agentId: 'sales-enquiry-reader', status: 'working', note: 'Reading the WhatsApp message: 80 trophies for annual day' },
  { agentId: 'sales-customer-lookup', status: 'working', note: 'Found 2 past orders from this school' },
  { agentId: 'sales-gap-questioner', status: 'waiting_person', note: 'Questions drafted: logo, budget, date', waitingFor: 'Salesperson sends' },
  { agentId: 'sales-price-calculator', status: 'working', note: 'Pricing 3 options' },
  { agentId: 'sales-quote-drafter', status: 'waiting_person', note: 'Quotation ready', waitingFor: 'Salesperson checks and sends' },
  { agentId: 'sales-order-handover', status: 'working', note: 'Won! Building the brief for Design' },
  { agentId: 'design-concept-agent', status: 'waiting_person', note: '3 concepts ready', waitingFor: 'Designer picks one' },
  { agentId: 'design-artwork-pre-flight', status: 'working', note: 'Checking cut lines and names' },
  { agentId: 'design-proof-maker', status: 'waiting_person', note: 'Proof ready', waitingFor: 'Customer approves' },
  { agentId: 'production-stock-checker', status: 'stuck', note: '5 mm acrylic is short for Saturday' },
  { agentId: 'operations-manager', status: 'working', note: 'Moving the acrylic buy to Purchase' },
  { agentId: 'purchase-po-drafter', status: 'waiting_person', note: 'PO drafted from the fastest vendor', waitingFor: 'Purchase person approves' },
  { agentId: 'production-machine-scheduler', status: 'working', note: 'Laser slot booked with a buffer' },
  { agentId: 'production-qc-checklist', status: 'waiting_person', note: 'QC list for 80 trophies', waitingFor: 'QC person checks' },
  { agentId: 'production-dispatch-drafter', status: 'waiting_person', note: 'Delivery details drafted', waitingFor: 'Production sends it out' },
  { agentId: 'accounts-payment-matcher', status: 'waiting_person', note: 'Payment matched to the invoice', waitingFor: 'Accounts approves' },
  { agentId: 'marketing-review-requester', status: 'done', note: 'Review request drafted; next year reminder set' },
];

export function demoTask(step: number, now = Date.now()): AgentTask {
  const s = DEMO_STEPS[Math.max(0, Math.min(DEMO_STEPS.length - 1, step))];
  return {
    id: 'demo-214', title: "Order #214 · School annual day · 80 trophies", ref: '#214',
    agentId: s.agentId, status: s.status, note: s.note, waitingFor: s.waitingFor,
    path: DEMO_STEPS.slice(0, step + 1).map((d) => d.agentId), updatedAt: now,
  };
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  queued: 'Queued', working: 'Working', waiting_person: 'Waiting for a person', stuck: 'Stuck', done: 'Done',
};
