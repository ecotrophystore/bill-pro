/**
 * Agent registry: every agent is a card (data), not code.
 * The seed below is the first draft; it is copied to Firestore `agent_registry`
 * where admins add, remove, pause and change agents. All seed cards start OFF.
 * Plan: docs/plans/agent-registry-plan.md
 */

export type TeamId = 'sales' | 'marketing' | 'design' | 'production' | 'purchase' | 'accounts' | 'hr';
export type GroupId = 'revenue' | 'operations' | 'backoffice';
export type AgentLevel = 'worker' | 'head' | 'manager' | 'chief';
/** look: read only · tidy: small writes with Undo · draft: prepares, a person approves · act: only ever a person */
export type Trust = 'look' | 'tidy' | 'draft' | 'act';

/** Bill Pro events (and schedules) that can wake an agent. */
export const AGENT_EVENTS = [
  'lead.created', 'lead.stage_changed', 'lead.followup_due', 'lead.no_reply', 'lead.won', 'lead.lost',
  'quotation.saved', 'quotation.no_reply',
  'order.created', 'design.approved', 'job.stage_changed', 'job.late_risk', 'job.qc_failed', 'job.delivered',
  'stock.low', 'po.created', 'goods.received', 'vendor_bill.received',
  'payment.received', 'invoice.overdue', 'bank.statement_uploaded', 'expense.added',
  'leave.requested', 'access.requested', 'attendance.missing', 'staff.joined',
  'review.received', 'campaign.lead',
  'task.handoff', 'task.stuck',
  'schedule.daily', 'schedule.weekly',
] as const;
export type AgentEvent = typeof AGENT_EVENTS[number];

/** Tools the engine already has (functions/src/ai/agentTools.ts and agentToolsOps.ts). */
export const AVAILABLE_TOOLS = [
  'search_leads', 'get_lead', 'list_pipelines', 'get_followups', 'search_customers', 'search_invoices',
  'search_quotations', 'search_products', 'business_summary',
  'add_lead', 'update_lead', 'move_lead_stage', 'set_follow_up', 'add_lead_note', 'assign_lead', 'add_customer',
  'mark_invoice_paid', 'record_expense', 'update_stock',
  'open_page', 'open_lead', 'prefill_document', 'draft_whatsapp_message',
  // Step-agent tools: reads
  'search_jobs', 'search_stock', 'search_vendors', 'search_purchases', 'search_expenses',
  'search_attendance', 'search_leave', 'search_users', 'check_capacity', 'price_calculator',
  // Step-agent tools: drafts a person approves, hand-overs and alerts inside Bill Pro
  'draft_po', 'draft_post', 'draft_salary_sheet', 'create_task', 'raise_andon', 'update_job',
] as const;

/** Tools still to build. A card that needs one cannot be switched on yet. */
export const PLANNED_TOOLS = ['read_bank_lines', 'search_story_library', 'read_ads', 'send_meta_event'] as const;

/** Why each planned tool is not built yet (same list as BLOCKED_TOOLS in functions/src/ai/agentEngineCore.ts). */
export const BLOCKED_REASON: Record<typeof PLANNED_TOOLS[number], string> = {
  read_bank_lines: 'needs bank statement import (no bank account feed in Bill Pro yet)',
  search_story_library: 'the Story library (finished-trophy photos with customer OK) is not built yet',
  read_ads: 'needs Meta Ads reporting access (ads account token with ads_read)',
  send_meta_event: 'needs the Meta Conversions API dataset and token; also sends data outside Bill Pro',
};

export type AgentTool = typeof AVAILABLE_TOOLS[number] | typeof PLANNED_TOOLS[number];

/** Tools that change data; a `look` card may not hold them. */
const WRITE_TOOLS = new Set<string>([
  'add_lead', 'update_lead', 'move_lead_stage', 'set_follow_up', 'add_lead_note', 'assign_lead', 'add_customer',
  'mark_invoice_paid', 'record_expense', 'update_stock', 'update_job', 'draft_po', 'draft_post',
  'draft_salary_sheet', 'send_meta_event',
]);
/** Money / stock / closing tools: always need a person's Approve. */
const RISKY_TOOLS = new Set<string>(['mark_invoice_paid', 'record_expense', 'update_stock']);

export interface AgentCard {
  id: string;
  name: string;
  team: TeamId | null;        // null for managers and the chief
  group: GroupId | null;      // null for the chief
  level: AgentLevel;
  reportsTo: string | null;   // another card id; null only for the chief (reports to the owner)
  step: number;               // order inside the team flow
  does: string;               // one-line job
  wakesOn: AgentEvent[];
  tools: AgentTool[];
  trust: Trust;
  needsPerson: boolean;       // a 👤 point: a person decides before the step finishes
  model: 'claude-haiku-5-5' | 'claude-sonnet-5-5';
  dailyRunLimit: number;
  enabled: boolean;
}

export const TEAM_GROUP: Record<TeamId, GroupId> = {
  sales: 'revenue', marketing: 'revenue',
  design: 'operations', production: 'operations', purchase: 'operations',
  accounts: 'backoffice', hr: 'backoffice',
};

export const TEAM_LABEL: Record<TeamId, string> = {
  sales: 'Sales', marketing: 'Marketing', design: 'Design', production: 'Production',
  purchase: 'Purchase', accounts: 'Accounts', hr: 'HR',
};

type Row = [name: string, does: string, trust: Trust, wakesOn: AgentEvent[], tools: AgentTool[], needsPerson?: boolean];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const TEAM_ROWS: Record<TeamId, Row[]> = {
  sales: [
    ['Enquiry reader', 'Reads the WhatsApp / website / Meta message and fills the lead.', 'tidy', ['lead.created'], ['get_lead', 'update_lead', 'add_lead_note']],
    ['Customer lookup', 'Finds past orders, prices and problems for this customer.', 'look', ['lead.created'], ['search_customers', 'search_invoices', 'search_quotations']],
    ['Requirement sheet', 'Builds the need: occasion, date, quantity, budget, logo, place.', 'tidy', ['task.handoff'], ['get_lead', 'update_lead']],
    ['Gap questioner', 'Drafts the questions for what is missing.', 'draft', ['task.handoff'], ['get_lead', 'draft_whatsapp_message'], true],
    ['Product matcher', 'Suggests 3 catalogue options that fit budget and occasion.', 'look', ['task.handoff'], ['search_products', 'get_lead']],
    ['Price calculator', 'Prices each option with the pricing calculator.', 'look', ['task.handoff'], ['price_calculator', 'search_products']],
    ['Date checker', 'Asks Production whether the date is possible.', 'look', ['task.handoff'], ['check_capacity']],
    ['Quote drafter', 'Prepares the quotation for the salesperson.', 'draft', ['task.handoff'], ['prefill_document', 'get_lead'], true],
    ['Discount checker', 'Sends big discounts to the Sales head.', 'draft', ['quotation.saved'], ['search_quotations', 'create_task'], true],
    ['Follow-up timer', 'Sets the next follow-up and drafts the reminder.', 'tidy', ['quotation.saved', 'lead.followup_due', 'lead.no_reply'], ['get_followups', 'set_follow_up', 'draft_whatsapp_message'], true],
    ['Reply helper', 'Drafts answers to common objections.', 'draft', ['lead.no_reply'], ['get_lead', 'draft_whatsapp_message']],
    ['Won / lost recorder', 'Won: next step. Lost: reason and next-year win-back.', 'tidy', ['lead.won', 'lead.lost'], ['get_lead', 'add_lead_note', 'set_follow_up']],
    ['Advance reminder', 'Drafts the advance payment request.', 'draft', ['lead.won'], ['get_lead', 'draft_whatsapp_message'], true],
    ['Order handover', 'Builds the order brief for Design and Production.', 'tidy', ['lead.won'], ['get_lead', 'create_task']],
  ],
  marketing: [
    ['Occasion calendar', 'Lists occasions coming in the next 6 weeks.', 'look', ['schedule.weekly'], ['business_summary']],
    ['Audience builder', 'Finds past customers who fit each occasion.', 'look', ['schedule.weekly'], ['search_customers', 'search_invoices']],
    ['Idea agent', 'Post and campaign ideas for each occasion.', 'draft', ['task.handoff'], ['search_story_library'], true],
    ['Reference finder', 'Good examples from the Story library and outside.', 'look', ['task.handoff'], ['search_story_library']],
    ['Tamil caption writer', 'Caption in our Tamil voice.', 'draft', ['task.handoff'], ['draft_post']],
    ['English caption writer', 'Caption in our English voice.', 'draft', ['task.handoff'], ['draft_post']],
    ['Hashtag & search words', 'Hashtags and words people search for.', 'look', ['task.handoff'], []],
    ['Photo / reel brief', 'What to shoot or which photos to use.', 'draft', ['task.handoff'], ['search_story_library']],
    ['Design request', 'Sends a graphic job to Design.', 'tidy', ['task.handoff'], ['create_task']],
    ['Schedule drafter', 'Puts approved posts on the calendar.', 'draft', ['task.handoff'], ['draft_post'], true],
    ['Lead tagger', 'Tags each incoming lead with its campaign.', 'tidy', ['lead.created', 'campaign.lead'], ['get_lead', 'update_lead']],
    ['Ads reader', 'Reads spend, cost per lead and cost per order.', 'look', ['schedule.daily'], ['read_ads']],
    ['Budget watcher', 'Flags ads that spend but bring no orders.', 'look', ['schedule.daily'], ['read_ads', 'raise_andon'], true],
    ['Meta feedback', 'Sends lead stages back to Meta.', 'tidy', ['lead.stage_changed'], ['send_meta_event']],
    ['Review requester', 'Drafts review requests and replies.', 'draft', ['job.delivered', 'review.received'], ['draft_whatsapp_message'], true],
    ['Competitor watcher', 'Weekly notes on competitors.', 'look', ['schedule.weekly'], []],
    ['Weekly report', 'What brought leads, orders and money this week.', 'look', ['schedule.weekly'], ['business_summary', 'read_ads']],
  ],
  design: [
    ['Brief reader', 'Reads the order and lists anything missing.', 'look', ['order.created'], ['get_lead']],
    ['Concept agent', 'Suggests 3 concepts for the occasion and budget.', 'draft', ['task.handoff'], ['search_story_library'], true],
    ['Reference finder', 'Past Ecotrophy designs and outside references.', 'look', ['task.handoff'], ['search_story_library']],
    ['Element finder', 'Logo, icons, fonts; flags missing or low-quality files.', 'look', ['task.handoff'], ['get_lead']],
    ['Material & size fitter', 'Checks sheet size, thickness, smallest cut text, cost.', 'look', ['task.handoff'], ['search_products', 'search_stock']],
    ['Layout drafter', 'Rough layout and mockup as a starting point.', 'draft', ['task.handoff'], [], true],
    ['Artwork pre-flight', 'Cut lines, overlaps, bleed, fonts, spellings.', 'look', ['task.handoff'], []],
    ['Proof maker', 'Customer proof and the draft message.', 'draft', ['task.handoff'], ['draft_whatsapp_message'], true],
    ['Revision tracker', 'Logs each change and who is waiting on whom.', 'tidy', ['task.handoff'], ['add_lead_note']],
    ['Production file packer', 'Final files per machine, job sheet, material list.', 'tidy', ['design.approved'], ['create_task']],
  ],
  production: [
    ['Job card maker', 'Makes the job card from the production pack.', 'tidy', ['design.approved'], ['update_job', 'create_task']],
    ['Material calculator', 'Sheets needed and best layout on the sheet.', 'look', ['task.handoff'], ['search_stock']],
    ['Stock checker', 'Is the material in stock? If not, to Purchase.', 'look', ['task.handoff'], ['search_stock', 'create_task']],
    ['Cut-file checker', 'The file works on our machine settings.', 'look', ['task.handoff'], []],
    ['Batch grouper', 'Groups jobs with the same material and thickness.', 'look', ['schedule.daily'], ['search_jobs']],
    ['Machine scheduler', 'Plans machine time with a buffer before each date.', 'draft', ['schedule.daily'], ['search_jobs', 'update_job'], true],
    ['Stage tracker', 'Follows job card scans from cut to pack.', 'look', ['job.stage_changed'], ['search_jobs']],
    ['Late-risk watcher', 'Warns 2 days before a job misses its date.', 'look', ['schedule.daily', 'job.stage_changed'], ['search_jobs', 'raise_andon']],
    ['QC checklist', 'The checklist for this product.', 'draft', ['job.stage_changed'], ['search_jobs'], true],
    ['Remake maker', 'Failed piece: remake job with the reason.', 'tidy', ['job.qc_failed'], ['update_job', 'create_task']],
    ['Photo catcher', 'Finished photo to the Story library.', 'tidy', ['job.stage_changed'], ['search_story_library']],
    ['Packing list', 'What goes in which box.', 'look', ['job.stage_changed'], ['search_jobs']],
    ['Dispatch drafter', 'Courier or delivery details drafted.', 'draft', ['job.stage_changed'], ['search_jobs', 'draft_whatsapp_message'], true],
    ['Delivery confirmer', 'Marks delivered and tells Accounts and Sales.', 'tidy', ['job.delivered'], ['update_job', 'create_task']],
    ['Machine care', 'Service dates, consumables, breakdown log.', 'look', ['schedule.weekly'], []],
  ],
  purchase: [
    ['Need finder', 'Turns low stock and job needs into a buy list.', 'look', ['stock.low', 'task.handoff'], ['search_stock', 'search_jobs']],
    ['Vendor chooser', 'Best vendor on price, speed and past quality.', 'look', ['task.handoff'], ['search_vendors', 'search_purchases']],
    ['PO drafter', 'Prepares the purchase order.', 'draft', ['task.handoff'], ['draft_po'], true],
    ['Delivery follow-up', 'Chases vendors for late deliveries.', 'draft', ['po.created', 'schedule.daily'], ['search_purchases', 'draft_whatsapp_message'], true],
    ['Goods-received checker', 'Checks what arrived against the PO.', 'look', ['goods.received'], ['search_purchases']],
    ['Bill matcher', 'Matches the vendor bill to PO and goods.', 'look', ['vendor_bill.received'], ['search_purchases']],
    ['Price watcher', 'Flags vendor prices that went up.', 'look', ['schedule.weekly'], ['search_purchases']],
  ],
  accounts: [
    ['Bank line reader', 'Reads bank statement lines.', 'look', ['bank.statement_uploaded'], ['read_bank_lines']],
    ['Payment matcher', 'Links receipts to invoices.', 'draft', ['payment.received', 'bank.statement_uploaded'], ['search_invoices', 'mark_invoice_paid'], true],
    ['Invoice drafter', 'Prepares the invoice; a person saves it.', 'draft', ['job.delivered'], ['prefill_document'], true],
    ['Receivables chaser', 'Drafts payment reminders.', 'draft', ['invoice.overdue'], ['search_invoices', 'draft_whatsapp_message'], true],
    ['Vendor payment due list', 'Lists vendor payments due; a person pays.', 'look', ['schedule.weekly'], ['search_purchases'], true],
    ['Expense checker', 'Flags odd or duplicate expenses.', 'look', ['expense.added'], ['search_expenses']],
    ['GST summary', 'Monthly GST totals.', 'look', ['schedule.weekly'], ['search_invoices', 'search_purchases']],
    ['Cash forecast', 'Money in and out for the coming weeks.', 'look', ['schedule.weekly'], ['search_invoices', 'search_purchases', 'business_summary']],
  ],
  hr: [
    ['Attendance sorter', 'Sorts attendance and flags missing days.', 'look', ['schedule.daily', 'attendance.missing'], ['search_attendance']],
    ['Leave triage', 'Checks leave against workload.', 'draft', ['leave.requested'], ['search_leave'], true],
    ['Salary sheet drafter', 'Drafts the monthly salary sheet.', 'draft', ['schedule.weekly'], ['draft_salary_sheet'], true],
    ['Document reminder', 'Reminds about missing staff documents.', 'look', ['schedule.weekly'], ['search_users']],
    ['Onboarding checklist', 'First-week checklist for new staff.', 'tidy', ['staff.joined'], ['create_task']],
    ['Access request checker', 'Checks a new access request.', 'draft', ['access.requested'], ['search_users'], true],
    ['Stars nudger', 'Reminds heads to give weekly stars.', 'look', ['schedule.weekly'], []],
  ],
};

const card = (c: Omit<AgentCard, 'enabled' | 'dailyRunLimit' | 'model'> & Partial<Pick<AgentCard, 'model' | 'dailyRunLimit'>>): AgentCard => ({
  model: 'claude-haiku-5-5', dailyRunLimit: 40, ...c, enabled: false,
});

function buildSeed(): AgentCard[] {
  const out: AgentCard[] = [
    card({ id: 'chief', name: 'Chief agent', team: null, group: null, level: 'chief', reportsTo: null, step: 0,
      does: 'Morning brief, weekly review, problems between teams, task board.', wakesOn: ['schedule.daily', 'schedule.weekly', 'task.stuck'],
      tools: ['business_summary', 'create_task', 'raise_andon'], trust: 'tidy', needsPerson: false, model: 'claude-sonnet-5-5', dailyRunLimit: 20 }),
  ];
  const managers: [GroupId, string, string][] = [
    ['revenue', 'Revenue manager', 'Is marketing spend turning into orders?'],
    ['operations', 'Operations manager', 'Will every order ship on time?'],
    ['backoffice', 'Back-office manager', 'Cash and people.'],
  ];
  for (const [g, name, does] of managers) {
    out.push(card({ id: `${g}-manager`, name, team: null, group: g, level: 'manager', reportsTo: 'chief', step: 0, does,
      wakesOn: ['schedule.daily', 'task.stuck'], tools: ['business_summary', 'create_task', 'raise_andon'], trust: 'tidy',
      needsPerson: false, model: 'claude-sonnet-5-5', dailyRunLimit: 20 }));
  }
  for (const team of Object.keys(TEAM_ROWS) as TeamId[]) {
    const group = TEAM_GROUP[team];
    const head = `${team}-head`;
    out.push(card({ id: head, name: `${TEAM_LABEL[team]} head agent`, team, group, level: 'head', reportsTo: `${group}-manager`, step: 0,
      does: `Checks every ${TEAM_LABEL[team]} step, passes work on or raises an andon.`, wakesOn: ['task.handoff', 'task.stuck', 'schedule.daily'],
      tools: ['create_task', 'raise_andon'], trust: 'tidy', needsPerson: false, model: 'claude-sonnet-5-5', dailyRunLimit: 30 }));
    TEAM_ROWS[team].forEach(([name, does, trust, wakesOn, tools, needsPerson], i) => {
      out.push(card({ id: `${team}-${slug(name)}`, name, team, group, level: 'worker', reportsTo: head, step: i + 1,
        does, wakesOn, tools, trust, needsPerson: !!needsPerson }));
    });
  }
  return out;
}

export const AGENT_SEED: AgentCard[] = buildSeed();

/** Can this card be switched on today? (all its tools exist) */
export function missingTools(c: Pick<AgentCard, 'tools'>): string[] {
  const have = new Set<string>(AVAILABLE_TOOLS);
  return c.tools.filter(t => !have.has(t));
}

/** Rules every card must follow; the admin screen runs this before saving. Returns problems, empty when fine. */
export function validateCard(c: AgentCard, all: AgentCard[]): string[] {
  const p: string[] = [];
  const known = new Set<string>([...AVAILABLE_TOOLS, ...PLANNED_TOOLS]);
  const events = new Set<string>(AGENT_EVENTS);
  if (!c.id || !/^[a-z0-9-]+$/.test(c.id)) p.push('id must be lowercase letters, numbers and dashes');
  if (!c.name.trim()) p.push('name is empty');
  if (c.wakesOn.length === 0) p.push('needs at least one event to wake on');
  c.wakesOn.forEach(e => { if (!events.has(e)) p.push(`unknown event: ${e}`); });
  c.tools.forEach(t => { if (!known.has(t)) p.push(`unknown tool: ${t}`); });
  if (c.level === 'chief') { if (c.reportsTo !== null) p.push('the chief reports to the owner only'); }
  else if (!c.reportsTo || !all.some(o => o.id === c.reportsTo)) p.push(`boss not found: ${c.reportsTo}`);
  if (c.trust === 'act') p.push('no agent may have Act: that level is for people only');
  if (c.trust === 'look' && c.tools.some(t => WRITE_TOOLS.has(t))) p.push('a Look agent cannot hold tools that change data');
  if (c.tools.some(t => RISKY_TOOLS.has(t)) && !(c.trust === 'draft' && c.needsPerson)) p.push('money or stock tools need Draft and a person to approve');
  if (c.enabled && missingTools(c).length) p.push(`cannot switch on yet, tools not built: ${missingTools(c).join(', ')}`);
  if (c.dailyRunLimit < 1 || c.dailyRunLimit > 500) p.push('daily run limit must be 1 to 500');
  if (all.filter(o => o.id === c.id).length > 1) p.push(`duplicate id: ${c.id}`);
  return p;
}
