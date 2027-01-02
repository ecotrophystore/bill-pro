// SOPs for every agent: what it needs, what it must hand on, and the checks the
// SOP Inspector runs before the work may move to the next agent.
//
// How the Inspector works (functions/src/ai/agentEngine.ts):
//   agent finishes → Inspector reads the agent's result card against `gives` + `checks`
//   → pass: the card moves to the next agent
//   → fail: the card goes back to the SAME agent with the exact problems ("fix and resend")
//   → the agent fixes and resends; the Inspector checks again
//   → still failing after MAX_FIX_ROUNDS: the task is held for a person; nothing moves on.
//
// THE SOPs ARE THE OWNER'S. What is below is only a DRAFT skeleton written from
// docs/plans/agent-steps.md, to be questioned and replaced step by step with the owner's own SOPs.
// The Inspector enforces ONLY the agents listed in APPROVED_SOPS (owner-confirmed); a draft SOP
// is never used to block work. Keep every line checkable: a check must be something the
// Inspector can see in the result card, not a feeling.
// Keep in sync: functions/src/ai/agentSops.ts is a copy made by `npm run build` in functions/.

export interface AgentSop {
  /** What the agent must have before it starts. Missing = it says so, it does not guess. */
  needs: string[];
  /** What its result card must contain for the next agent. */
  gives: string[];
  /** Pass/fail checks the Inspector runs on the result card. */
  checks: string[];
  /** Where the work goes next (for the workflow page; the engine follows the registry). */
  next?: string;
}

export const MAX_FIX_ROUNDS = 2;

/** Where a card goes when fix rounds run out: the team head first, then the owner. */
export const ESCALATION = ['team-head', 'owner'] as const;

/** Agents whose SOP the owner has confirmed. Only these are enforced by the Inspector. */
export const APPROVED_SOPS = new Set<string>(['production-job-card-maker']);

/** Rules every agent follows, checked on every card. */
export const COMMON_CHECKS = [
  'No invented ids, amounts, phone numbers, names or dates: every figure comes from a tool result or the brief.',
  'Anything missing is named as missing, not filled with a guess.',
  'Nothing was sent to a customer, vendor or staff member, and no final record was saved: only drafts or held steps.',
  'Money in ₹ with Indian grouping; dates in IST (DD Mon YYYY).',
  'First line says in one short sentence what was done.',
];

const S = (needs: string[], gives: string[], checks: string[], next?: string): AgentSop => ({ needs, gives, checks, next });

export const AGENT_SOPS: Record<string, AgentSop> = {
  // ------------------------------------------------------------------ leaders
  'chief': S(['Daily business summary', 'Stuck tasks from the managers'],
    ['Morning brief: orders, money in, deliveries due, top 3 problems', 'Owner of each problem and a task for it'],
    ['Every problem named has an owner and a due date', 'Numbers match the business summary'], 'Owner (you)'),
  'revenue-manager': S(['Business summary', 'Marketing and Sales stuck tasks'],
    ['Spend vs leads vs orders', 'Which team is blocking revenue and the task raised'],
    ['Spend, leads and orders are from tool results', 'Each blocker has a task or andon'], 'Chief'),
  'operations-manager': S(['Business summary', 'Design and Production stuck tasks'],
    ['Orders at risk of missing their date', 'Action per order'],
    ['Every at-risk order has its due date and the step it is stuck at', 'Each has a task or andon'], 'Chief'),
  'backoffice-manager': S(['Business summary', 'Purchase, Accounts, HR stuck tasks'],
    ['Cash position, dues, people issues', 'Action per issue'],
    ['Amounts are from tool results', 'Each issue has an owner'], 'Chief'),

  // ------------------------------------------------------------------ team heads (same SOP)
  ...Object.fromEntries(['sales', 'marketing', 'design', 'production', 'purchase', 'accounts', 'hr'].map((t) => [`${t}-head`,
    S(['A card the SOP Inspector could not pass after the fix rounds, or a stuck step'],
      ['Decision: fix it myself, send back with instructions, or raise an andon to a person'],
      ['The decision names the exact problem from the Inspector', 'An andon says who must act and by when'], 'Team\'s next step or a person')])),

  // ------------------------------------------------------------------ Sales
  'sales-enquiry-reader': S(['New lead with the customer message'],
    ['Lead filled: name, organisation, phone, occasion, quantity, event date, budget, city, source', 'List of fields still missing'],
    ['Phone has 10 digits (or +country code)', 'Event date is a real future date or marked missing', 'Quantity is a number or marked missing', 'Nothing typed that is not in the message'], 'Customer lookup'),
  'sales-customer-lookup': S(['Lead name, organisation, phone'],
    ['New or returning customer', 'Past orders with dates and totals', 'Past prices per product', 'Past problems (late, remake, unpaid)'],
    ['"Returning" only when a matching customer/invoice was found', 'Each past order has an invoice or quotation number'], 'Requirement sheet'),
  'sales-requirement-sheet': S(['Filled lead', 'Customer history'],
    ['Requirement: occasion, event date, delivery date, quantity per item, size, material preference, budget per piece, logo (yes/no), text/names, delivery place', 'Missing list'],
    ['Delivery date is before or on the event date', 'Quantities add up to the total', 'Every blank field is in the missing list'], 'Gap questioner'),
  'sales-gap-questioner': S(['Requirement sheet with missing list'],
    ['WhatsApp draft asking only for the missing items, in the customer\'s language', 'Held for the salesperson to send'],
    ['Asks every missing item and nothing already known', 'Draft only: not sent', 'Polite, short, one message'], 'Product matcher (after the salesperson sends)'),
  'sales-product-matcher': S(['Requirement sheet'],
    ['3 catalogue options: product name/SKU, why it fits the occasion, size, material, indicative price'],
    ['All 3 exist in the product catalogue', 'Each fits the size and budget, or says by how much it is over', 'Options are different from each other'], 'Price calculator'),
  'sales-price-calculator': S(['3 options', 'Quantity'],
    ['Per option: unit price, quantity, subtotal, GST, total, margin check from the pricing calculator'],
    ['Every price comes from price_calculator', 'Total = unit × quantity + GST', 'Below-floor prices are flagged'], 'Date checker'),
  'sales-date-checker': S(['Quantity, material, delivery date'],
    ['Fits / tight / does not fit, with the production days needed and the buffer left'],
    ['Verdict comes from check_capacity', 'If capacity is not set up, says so instead of a verdict'], 'Quote drafter'),
  'sales-quote-drafter': S(['Priced options', 'Date verdict', 'Customer details'],
    ['Pre-filled quotation (not saved) with items, prices, GST, validity, delivery date', 'Held for the salesperson to check and send'],
    ['Items and prices match the price calculator card exactly', 'Customer name and phone match the lead', 'Delivery date matches the date verdict', 'Not saved, not sent'], 'Discount checker (when saved)'),
  'sales-discount-checker': S(['Saved quotation'],
    ['Discount % vs list price; if above the limit, a task to the Sales head'],
    ['Discount % is calculated from the quotation lines', 'Over-limit discounts always create a task'], 'Follow-up timer'),
  'sales-follow-up-timer': S(['Quotation or lead with no reply'],
    ['Next follow-up date and reason', 'Reminder draft for the salesperson'],
    ['Follow-up date is a working day in the future', 'Reminder is a draft only'], 'Reply helper / Won-lost recorder'),
  'sales-reply-helper': S(['Customer objection (price, time, design)'],
    ['Draft reply using real options: cheaper material, smaller size, split delivery'],
    ['Any new price comes from the price calculator', 'No promise of a date Production has not confirmed', 'Draft only'], 'Salesperson'),
  'sales-won-lost-recorder': S(['Lead marked won or lost'],
    ['Won: note + next step. Lost: reason (price, time, design, competitor, no reply) + win-back follow-up next year'],
    ['Lost always has a reason from the list', 'Win-back date is about 11 months later'], 'Advance reminder / Order handover'),
  'sales-advance-reminder': S(['Won lead', 'Quotation total'],
    ['Advance request draft with amount and payment details placeholder'],
    ['Advance amount = agreed % of the quotation total', 'No bank details typed by the agent', 'Draft only'], 'Salesperson'),
  'sales-order-handover': S(['Won lead', 'Final quotation', 'Requirement sheet'],
    ['Order brief: items, sizes, materials, quantities, text/names, logo files, delivery date, delivery place, advance status', 'Task to Design'],
    ['Every item and quantity matches the final quotation', 'Delivery date present', 'Logo status stated (received / missing)'], 'Design: brief reader'),

  // ------------------------------------------------------------------ Marketing
  'marketing-occasion-calendar': S(['Today\'s date'],
    ['Occasions in the next 6 weeks with dates and the buyer type for each'],
    ['Every occasion has a date inside the 6 weeks'], 'Audience builder'),
  'marketing-audience-builder': S(['Occasion list'],
    ['Per occasion: past customers who bought for it last year, with last order date'],
    ['Every customer listed has a past invoice for that occasion or type'], 'Idea agent'),
  'marketing-idea-agent': S(['Occasion + audience', 'Story library'],
    ['3 post/campaign ideas per occasion, each tied to a real Story library entry or marked "new idea"'],
    ['Referenced stories exist in the library', 'Held for marketing to pick'], 'Reference finder'),
  'marketing-reference-finder': S(['Chosen idea'],
    ['Matching Story library entries (only customer-OK photos for public use)'],
    ['Only entries with customer_ok are offered for posting'], 'Caption writers'),
  'marketing-tamil-caption-writer': S(['Chosen idea + references'],
    ['Tamil caption draft in our voice, with call to action'],
    ['Saved as a post draft', 'No price or offer that is not approved'], 'English caption writer'),
  'marketing-english-caption-writer': S(['Chosen idea + references'],
    ['English caption draft in our voice, with call to action'],
    ['Saved as a post draft', 'Matches the Tamil caption\'s message'], 'Hashtags & search words'),
  'marketing-hashtag-search-words': S(['Captions'],
    ['10-15 hashtags and 5 search phrases for the occasion and city'],
    ['No banned or unrelated hashtags'], 'Photo / reel brief'),
  'marketing-photo-reel-brief': S(['Chosen idea'],
    ['Shot list or which library photos to use'],
    ['Library photos used are customer-OK'], 'Design request'),
  'marketing-design-request': S(['Brief needing a graphic'],
    ['Task to Design with size, text, deadline'],
    ['Deadline is before the post date'], 'Schedule drafter'),
  'marketing-schedule-drafter': S(['Approved captions + graphics'],
    ['Post calendar draft: date, time, platform, caption, media'],
    ['Each post has media and caption', 'Held for marketing to approve and post'], 'Marketing (person posts)'),
  'marketing-lead-tagger': S(['New lead'],
    ['Campaign/source tag on the lead'],
    ['Tag comes from the lead\'s source data, not guessed'], 'Sales: enquiry reader'),
  'marketing-ads-reader': S(['Meta Ads connection'],
    ['Per campaign: spend, leads, cost per lead; Bill Pro leads and wins for the same days'],
    ['Figures come from read_ads', 'Says "Meta not connected" if it is not'], 'Budget watcher'),
  'marketing-budget-watcher': S(['Ads reader card'],
    ['Ads that spend without orders, with the amount'],
    ['Only flags with real spend figures', 'Andon to marketing, no change to ads'], 'Marketing head'),
  'marketing-meta-feedback': S(['Lead stage change'],
    ['Stage event for Meta, held for approval'],
    ['Lead has a phone to match', 'Held every time until a person approves'], 'Meta (after approval)'),
  'marketing-review-requester': S(['Delivered job or new review'],
    ['Review request or reply draft'],
    ['Draft only', 'Customer name matches the job'], 'Marketing (person sends)'),
  'marketing-competitor-watcher': S(['Week'],
    ['Notes on competitor posts, offers, prices seen'],
    ['Each note says where it was seen'], 'Weekly report'),
  'marketing-weekly-report': S(['Business summary', 'Ads figures'],
    ['Leads, orders, money by source this week vs last'],
    ['Numbers match the tool results'], 'Revenue manager'),

  // ------------------------------------------------------------------ Design
  'design-brief-reader': S(['Order brief from Sales'],
    ['Design brief: occasion, story/theme, items, sizes, material, text/names, logo, colours, deadline', 'Missing list'],
    ['Every item from the order brief is present', 'Names/text copied exactly', 'Deadline leaves time for proof + production'], 'Concept agent'),
  'design-concept-agent': S(['Design brief', 'Story library'],
    ['3 concepts: title, the story it tells, shape, material, one-line reason'],
    ['Each concept fits the size, material and budget', 'Concepts are clearly different', 'Held for the designer/customer to pick'], 'Reference finder'),
  'design-reference-finder': S(['Chosen concept'],
    ['Reference board: matching library entries + outside reference notes'],
    ['Library entries exist'], 'Element finder'),
  'design-element-finder': S(['Brief + concept'],
    ['Element kit: logo (vector or needs redraw), icons, fonts, textures', 'Missing or low-quality files'],
    ['Logo status is stated', 'Low-resolution files are flagged'], 'Material & size fitter'),
  'design-material-size-fitter': S(['Concept + elements', 'Stock'],
    ['Fit check: sheet size, thickness, smallest text the laser can cut, base size, cost effect'],
    ['Material is in stock or flagged', 'Smallest text size is stated against the machine limit'], 'Layout drafter'),
  'design-layout-drafter': S(['Fit check + elements'],
    ['Rough layout / mockup notes for the designer'],
    ['Held for the designer to do the real design'], 'Designer, then pre-flight'),
  'design-artwork-pre-flight': S(['Designer\'s file details'],
    ['Pre-flight report: cut lines closed, no overlaps, bleed, resolution, fonts outlined, spellings checked against the brief'],
    ['Every name/text is compared letter by letter with the brief', 'Any failed item blocks the proof'], 'Proof maker'),
  'design-proof-maker': S(['Passed pre-flight'],
    ['Customer proof summary + draft message'],
    ['Proof matches the brief items and quantities', 'Draft only; the salesperson sends'], 'Revision tracker'),
  'design-revision-tracker': S(['Customer feedback'],
    ['Revision log: change asked, round number, who is waiting on whom'],
    ['Each change is written exactly as asked'], 'Designer / Production file packer'),
  'design-production-file-packer': S(['Customer-approved design'],
    ['Production pack: file per machine (laser/UV/engrave/CNC), job sheet, material list', 'Task to Production'],
    ['Approval is recorded', 'Every item has a machine file and material', 'Quantities match the order'], 'Production: job card maker'),

  // ------------------------------------------------------------------ Production
  // Owner-confirmed (voice + answers).
  'production-job-card-maker': S(['Production pack from Design (customer-approved)'],
    ['Job card: product, size, material, thickness, finish', 'Quantity per item', 'Product and design images', 'Customer names, logos and text exactly as approved', 'Machine steps in order', 'Job deadline, delivery date, delivery place'],
    ['STOP if any of these fields is empty: product, size, material, thickness, finish, quantity, images, customer text, machine steps, deadline, delivery date, delivery place', 'Deadline is at least 1 day before the delivery date'], 'Material calculator'),
  'production-material-calculator': S(['Job card'],
    ['Sheets needed per material/thickness, layout on sheet, usable offcuts'],
    ['Sheet count covers the quantity with waste allowance'], 'Stock checker'),
  'production-stock-checker': S(['Material needs'],
    ['In stock / short per material; if short, a task to Purchase'],
    ['Stock figures come from search_stock', 'Every shortage has a Purchase task'], 'Cut-file checker'),
  'production-cut-file-checker': S(['Production files'],
    ['Files work on our machine settings (bed size, power, kerf)'],
    ['Every file is checked', 'Failures go back to Design with the reason'], 'Batch grouper'),
  'production-batch-grouper': S(['Open jobs'],
    ['Batches by material and thickness'],
    ['Each batch lists its jobs and due dates'], 'Machine scheduler'),
  'production-machine-scheduler': S(['Batches', 'Due dates'],
    ['Machine plan: laser/UV/router slots with a buffer before each delivery date'],
    ['No job scheduled after its deadline', 'Held for the Production head to confirm'], 'Stage tracker'),
  'production-stage-tracker': S(['Job card scans'],
    ['Current stage per job: cut → finish → assemble → QC → pack'],
    ['Stage comes from the job record'], 'Late-risk watcher / QC'),
  'production-late-risk-watcher': S(['Jobs and stages'],
    ['Jobs that will miss their date, 2 days ahead, with the reason'],
    ['Each warning has the due date and stage', 'Andon to the Production head'], 'Production head'),
  'production-qc-checklist': S(['Job at QC'],
    ['QC checklist for this product: size, spelling, finish, count, damage'],
    ['Checklist includes the customer text check', 'Held for the QC person'], 'Remake maker / Packing list'),
  'production-remake-maker': S(['Failed QC'],
    ['Remake job with the reason and the pieces to redo'],
    ['Reason and quantity stated'], 'Job card maker (remake)'),
  'production-photo-catcher': S(['Finished job'],
    ['Story library draft with the story and photos'],
    ['Saved as a draft; customer OK left for a person'], 'Story library (person publishes)'),
  'production-packing-list': S(['Passed QC'],
    ['Box-wise packing list'],
    ['Every piece is in a box; total matches the quantity'], 'Dispatch drafter'),
  'production-dispatch-drafter': S(['Packed job'],
    ['Courier/delivery details draft'],
    ['Address and phone from the order', 'Draft only'], 'Delivery confirmer'),
  'production-delivery-confirmer': S(['Delivered job'],
    ['Delivered mark + tasks to Accounts (invoice) and Sales'],
    ['Both tasks created'], 'Accounts: invoice drafter'),
  'production-machine-care': S(['Week'],
    ['Service dates due, consumables low, breakdown log'],
    ['Each item has a date'], 'Production head'),

  // ------------------------------------------------------------------ Purchase
  'purchase-need-finder': S(['Low stock / job shortages'],
    ['Buy list: item, quantity, needed-by date, for which job'],
    ['Quantities come from stock and job figures'], 'Vendor chooser'),
  'purchase-vendor-chooser': S(['Buy list'],
    ['Best vendor per item on price, speed and past quality, with last price paid'],
    ['Vendor exists and is not blocked', 'Last price comes from past purchases'], 'PO drafter'),
  'purchase-po-drafter': S(['Chosen vendors'],
    ['Purchase order draft'],
    ['Items, quantities and prices match the buy list and vendor choice', 'Draft only; a person approves'], 'Delivery follow-up'),
  'purchase-delivery-follow-up': S(['Open POs'],
    ['Late deliveries and a reminder draft per vendor'],
    ['Draft only'], 'Goods received checker'),
  'purchase-goods-received-checker': S(['Goods received'],
    ['Received vs ordered per item; shortages and damage'],
    ['Every PO line is compared'], 'Bill matcher'),
  'purchase-bill-matcher': S(['Vendor bill'],
    ['Bill vs PO vs goods received: match or differences'],
    ['Each difference has the amount'], 'Accounts: vendor payment due list'),
  'purchase-price-watcher': S(['Purchases'],
    ['Items whose price went up, by how much'],
    ['Comparison uses real past bills'], 'Purchase head'),

  // ------------------------------------------------------------------ Accounts
  'accounts-bank-line-reader': S(['Uploaded bank statement'],
    ['Money-in lines with date, amount, reference and likely customer'],
    ['Lines come from read_bank_lines'], 'Payment matcher'),
  'accounts-payment-matcher': S(['Bank lines', 'Open invoices'],
    ['Suggested matches: bank line → invoice; held for approval'],
    ['Amounts match or the difference is stated', 'Nothing marked paid without approval'], 'Accounts (person approves)'),
  'accounts-invoice-drafter': S(['Delivered job', 'Final quotation'],
    ['Pre-filled invoice (not saved)'],
    ['Items and prices match the final quotation', 'A person saves it'], 'Receivables chaser'),
  'accounts-receivables-chaser': S(['Overdue invoices'],
    ['Reminder drafts with amount and days overdue'],
    ['Amount and due date from the invoice', 'Draft only'], 'Accounts (person sends)'),
  'accounts-vendor-payment-due-list': S(['Vendor bills'],
    ['Payments due this week with amounts'],
    ['A person pays; the agent never pays'], 'Accounts head'),
  'accounts-expense-checker': S(['New expense'],
    ['Odd or duplicate expense flags'],
    ['Duplicates show the matching expense'], 'Accounts head'),
  'accounts-gst-summary': S(['Invoices and purchases'],
    ['Output GST, input GST, net payable for the month'],
    ['Totals come from the records'], 'Backoffice manager'),
  'accounts-cash-forecast': S(['Invoices, purchases, summary'],
    ['Money in/out for the next weeks'],
    ['Figures come from the records'], 'Backoffice manager'),

  // ------------------------------------------------------------------ HR
  'hr-attendance-sorter': S(['Attendance'],
    ['Present/absent/late per person; missing days'],
    ['From attendance records'], 'HR head'),
  'hr-leave-triage': S(['Leave request'],
    ['Leave vs workload and balance; recommendation held for approval'],
    ['A person approves'], 'HR (person)'),
  'hr-salary-sheet-drafter': S(['Attendance, leave, salary rules'],
    ['Salary sheet draft'],
    ['Days and amounts follow the attendance', 'Draft only; a person approves'], 'HR (person)'),
  'hr-document-reminder': S(['Staff list'],
    ['Staff missing documents'],
    ['Each name lists what is missing'], 'HR head'),
  'hr-onboarding-checklist': S(['New staff'],
    ['First-week checklist task'],
    ['Task assigned to the right head'], 'HR head'),
  'hr-access-request-checker': S(['Access request'],
    ['Check of the request with a recommendation; held for approval'],
    ['A person approves'], 'Admin (person)'),
  'hr-stars-nudger': S(['Week'],
    ['Reminder to heads for weekly stars'],
    ['Lists heads who have not given stars'], 'HR head'),
};

/** The SOP an agent is checked against: its own plus the common checks. */
export function sopFor(agentId: string): (AgentSop & { common: string[]; approved: boolean }) | null {
  const s = AGENT_SOPS[agentId];
  return s ? { ...s, common: COMMON_CHECKS, approved: APPROVED_SOPS.has(agentId) } : null;
}
