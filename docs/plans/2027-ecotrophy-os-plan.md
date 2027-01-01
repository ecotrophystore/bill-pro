# EcoTrophy OS 2027: one app that runs the company

Status: **plan, waiting for your approval**. Nothing here is built yet.
Written 2026-12-31 from your voice notes.

The goal: Bill Pro stops being a billing app with extras. It becomes the
company's operating system. People do the work only humans can do (selling,
designing, making, deciding). Agents do the rest and report to them. Every
screen answers one question: *what makes us more money today?*

---

## 0. Already done (live today)

- **Access by team.** Each role (sales, design, production, accounts, HR) sees
  only its own pages. Admin can give one person extra access without changing
  the whole team ("Who can do what" in Settings, plus "Extra access" on the
  person). This is exactly what you asked for, so it stays as it is.
- Team members with their own login, reports-to, joining date, offboarding.
- Attendance (selfie and location), leave, phone app, notifications.
- Production stages, vendors, Gmail sending.

The one gap: the older pages (invoices, leads and so on) still check the old
role rules on the server. Phase 1 closes it so the access table is the only
rule everywhere.

---

## 1. HR: work type and salary (Phase 1)

**Work type on every person:** Full-time, Part-time or Contract.
- *Full-time:* monthly salary, weekly off, leave balance.
- *Part-time:* hourly or daily rate. Hours come from attendance check-in and
  check-out automatically.
- *Contract:* start and end date, rate per job, month or piece. Bill Pro
  reminds HR 15 days before the contract ends.

**Salary details** (HR and admin only; nobody else can read them, not even the
person's manager):
- Monthly fixed pay, variable or incentive part, deductions (PF, ESI, TDS as
  applicable), salary bank account.
- Salary history: every change is kept with date, reason and who changed it.
- Each person sees only their own salary on My account.

**Monthly salary sheet:** attendance + leave + part-time hours + incentives
flow into one sheet. HR checks it, approves it and downloads it for the bank.
Bill Pro never pays anyone by itself.

### 1b. Attendance that sorts itself out (HR agent, Phase 3)

Today attendance only records (selfie, location, leave form) and waits for a
person. The upgrade makes it handle the routine cases and bring HR only the
real exceptions.

| Today | Upgrade |
|---|---|
| Manager looks at selfies and map pins later | **Checks at check-in:** blocks fake-GPS apps, compares the GPS accuracy with the network location, and saves the check-in on the phone if the internet drops, sending it later with the real time. *Face matching against an enrolled photo is optional (decision 7).* |
| Forgotten check-out or an outside check-in just sits there | **The agent asks first:** at 8 pm it asks on WhatsApp or the app ("You didn't check out today. What time did you leave?"). It sends the case to the manager only if the answer is missing or doesn't fit. |
| Manager checks the leave balance by hand | **Leave triage:** the agent checks the balance, who else is off that day, and open orders or production steps the person owns. No clash: a one-tap Approve card. Clash (for example, two key production people off on the same day): it suggests a swap or cover on the card. Leave that changes pay is never approved without a person's tap. |
| A ping for every check-in and leave | **Exception-only:** quiet on normal days. One daily digest at 7 pm, plus decision cards only for odd cases ("Ravi late 3 times this week: apply the half-day rule? Yes / Waive"). |
| App menus only | **Ask in WhatsApp too:** staff can type or say in Tamil or English "leave on Friday", "my attendance this month", "I checked in late because of the delivery". The agent turns it into the same request in the app. One-tap check-in stays in the phone app. |
| Separate salary spreadsheet | **Straight into the salary sheet:** attendance, approved leave, late marks after grace, half days, overtime and part-time hours flow into the monthly salary sheet and printable payslips. HR approves the sheet with one tap; nothing is paid automatically. |
| One rule for everyone | **Field vs. fixed-site:** fixed-site staff (office, factory) must be inside the geofence. Field staff (delivery, installation, school visits) can check in anywhere with a site photo; their route and visits are logged, and travel expenses attach to the same day. |

**New team: Marketing.** A Marketing role joins the access table with its own
pages and dashboard (section 4).

---

## 2. Daily stars: people recognise people (Phase 2)

**How it works:**
- Every person gets **10 stars every day** to give to colleagues. They can't
  give stars to themselves.
- Split them any way: all 10 to one person, or 2 each to five people. At most
  5 to one person in a day, so one friendship can't decide the winner.
- Each gift needs one quick reason tag: *helped me*, *saved a customer*,
  *fast work*, *great quality*, *went extra mile*, plus an optional note.
- Unused stars vanish at midnight. At 6 pm the phone app reminds anyone who
  hasn't given theirs yet ("You still have 7 stars to give").

**Kept private:**
- Nobody sees who gave stars to whom. People see only how many stars they
  received and the reason tags.
- Stars go through a Cloud Function, so the giver's name never reaches other
  people's phones.
- Admin sees totals only. Admin can look at who gave what only to check abuse,
  and that check is written to the audit log.
- Bill Pro quietly flags patterns like two people always swapping 5 stars.

**Performer of the week, month and year:** worked out automatically from:
- **Stars received (40%):** what colleagues saw.
- **Work score (60%):** measured from Bill Pro itself, different per team:
  - *Sales:* replies within 1 hour, follow-ups done on time, quotations sent,
    orders won, advance collected.
  - *Production:* steps finished on time, quality-check passes, zero re-work.
  - *Design:* artwork approved first time, turnaround time.
  - *Marketing:* planned activities done, leads generated, cost per lead.
  - *Accounts:* invoices raised the same day, overdue collections.
  - *Everyone:* on-time attendance.

Winners are announced in the app every Monday, on the 1st of the month and on
1 January, with a badge on their profile. You decide the prize (decision 3).

---

## 3. Dashboards (Phase 2)

**Personal dashboard (everyone's home screen):** playful, like a game.
- Today: my tasks, my follow-ups, my production steps, what's late.
- My stars today and this week, my streak (days in a row on time and active),
  badges, level.
- My numbers for my team (for sales: my leads, quotes, orders, money collected).
- Leaderboard: top 3 of the week only. Nobody sees who is last.

**Team dashboards** (each team sees only its own):
- **Sales:** pipeline value by stage, follow-ups due today and overdue,
  conversion rate, average order value, response time, target vs achieved.
- **Marketing:** activity planner showing what's planned, done and missed this
  week (posts, reels, ads, WhatsApp campaigns, school and college visits).
  Leads by source, cost per lead from Meta ads, which posts brought orders.
- **Production:** orders by stage, late orders, today's plan, capacity this week.
- **Design:** artwork queue, waiting for customer, approved.
- **Accounts:** money to collect, money to pay, cash this month, GST due.
- **Owner (you):** company health on one screen (revenue, profit estimate, cash,
  pipeline, late orders, team performance), with a red/amber/green flag on
  each and what the agents think you should do today.

The current Dashboard page is redesigned as part of this.

---

## 4. Pricing calculator for sales (Phase 1, first to build)

Sales struggle to work out prices every time, so this saves time and stops
wrong quotes.

**Sales picks:** trophy type, size, material (acrylic, wood, metal, crystal),
quantity, extras (UV print, laser engraving, gold foil, name plates, box),
delivery date (rush charge if too soon), delivery city.

**Bill Pro shows:**
- Price per piece and total, with GST.
- The quantity slab ("order 50 instead of 45 to get ₹40 off each").
- A margin guard. Sales sees only *OK* or *Needs approval*; the real margin is
  visible to admin only.
- A discount box. Above the team's limit it sends an approval request to
  admin, and the quote waits.
- **Make quotation:** fills the quotation form in one click (the quote is still
  sent only when a person presses Send).

**Rules come from a rate card admin edits:** base cost per material and size
(from the Product library's cost, retail and wholesale prices), quantity
slabs, extras, rush charge, minimum margin per category, discount limits per
person.

The AI assistant uses the same calculator, so "price for 120 acrylic trophies
by 20th" gives the same answer a person would get.

---

### 4b. Materials and workshop that run themselves (Phases 1 to 3)

From a Gemini review of our materials. Today Bill Pro lists *what* we use, and
the production stepper records each step (cutting files → wooden bases →
acrylic tops → UV print / laser → assembly → finishing and QC). It does not
yet manage stock, scrap, machine files or remakes. This adds that, in the
order that pays back first.

| # | What | How it works in Bill Pro | Phase |
|---|---|---|---|
| 1 | **Live bill of materials and costing** | Each job gets its own BOM, because every project is different: wood and acrylic area (sq ft), expected scrap %, print (outside vinyl today) and consumables, assembly minutes. **Prices are never fixed:** Bill Pro takes each material's price from the most recent purchase bills (already read by AI when a bill is added), so the cost is always the price of the day. The pricing calculator (section 4) uses it, so the margin guard is based on real cost. After delivery, the quoted cost is compared with what the job really used, so estimates get better over time. It suggests a small size change when that gets a better sheet yield ("make it 7.5 in instead of 8 in: 6 per sheet instead of 4"). | 1, with the calculator |
| 2 | **Job QR card and stage scans** | Each order prints a job card with a QR code. Staff scan it on their phone at each stage; the stepper moves and the right people get notified, with no typing. | 2 |
| 3 | **QC photo → remake loop** | If a piece fails QC (chipped edge, UV misaligned), one photo marks it failed. Bill Pro opens a remake task for that piece, takes the wasted material off stock, and alerts you only if the delivery date is now at risk. Remake reasons are counted, so we see which step wastes most. | 2 |
| 4 | **Sheet and offcut stock** | Full sheets (wood planks by thickness, acrylic 3 to 8 mm by colour) and usable offcuts by size. Before a job uses a new sheet, Bill Pro checks whether it fits on an offcut. When a sheet type drops below what's needed for the next orders plus supplier lead time, the vendor agent drafts a purchase order (a person approves and sends it). | 3 |
| 5 | **Artwork pre-flight check** | When a design is approved, Bill Pro checks the file before it reaches the workshop: missing cut line, low resolution, no bleed, missing white-ink layer, wrong size. Problems go back to the designer, not to the machine. Batching jobs of the same sheet thickness together is suggested to cut scrap. | 3 |
| 6 | **Consumables and machine care** | Tracks what stalls production when it runs out: glue, sandpaper, polish and sealer, UV inks, masking tape, laser and router bits. Reorder points like sheets. Machine care reminders (printhead cleaning, lens, bits) go by jobs run, then by real run hours if the machine software gives them. | 3 |
| 7 | **Material spec card on quotes** | A short, true summary of the materials in this order (wood type, acrylic type, inks, packaging) added to quotes and corporate proposals. Only claims we can prove from supplier details; no "eco" claim we can't back. | 2 |

**Our workshop today (1 Jan 2027):** one CO2 laser (cutting and engraving
acrylic and wood), one CNC wood router (bases), and a UV printer that has been
under repair for a year. So printing is done outside: an outside shop prints
vinyl, we stick it on acrylic, then stick the acrylic on the wood. That
changes 4b like this:

- **Production steps:** add "vinyl print (outside vendor)" and "vinyl applied
  on acrylic" as steps, with the print shop as a vendor job: sent date, promised
  date, received date. The planner warns when the print shop is the thing
  making an order late.
- **Artwork check (4b.5):** checks the file we send the print shop (size,
  resolution, bleed, colour mode) and the laser cut file, not a white-ink layer.
- **Costing (4b.1):** the bill of materials includes outside vinyl cost per
  sq ft (from the print shop's latest bill) and the extra sticking time.
- **Consumables (4b.6):** vinyl and application tape, adhesive for acrylic on
  wood; machine care for the laser (lens, mirrors, tube hours) and router bits.
- **UV printer decision:** Bill Pro adds up what outside vinyl printing costs
  each month (money and days of delay). Set against the repair quote, that
  shows when repairing or replacing the UV printer pays for itself.

**What stays with people:** purchase orders are drafted, never sent alone;
files go to machines only when the operator loads them (sending straight to
the router, laser or UV printer depends on each machine's software, so that's
a later step after we check them); remakes that push a delivery date tell you
first.

**What it adds to the money engine:** scrap % per month, remakes per 100
pieces, and true margin per order (quoted price minus real material, scrap and
labour).

---

## 5. A company of agents (Phases 3 to 4)

*Full plan: who reports to whom, the daily rhythm, the task board, reports,
trust levels and how it's built: [agent-company-plan.md](agent-company-plan.md).*

Each agent has a **job, a human boss and a daily report**, like an employee.
Agents talk to each other through a shared task board (`agent_tasks`). An
agent can ask another agent or a person to do something, and the board shows
who is doing what.

| Agent | Boss | What it does every day |
|---|---|---|
| **Chief of staff** | You | 8 am brief (money in, orders, problems, today's 3 priorities). Assigns tasks to agents and people. Sunday weekly review. |
| **Lead agent** | Sales head | Qualifies new WhatsApp, Meta and website enquiries, assigns them to the right salesperson, drafts the first reply. |
| **Follow-up agent** | Each salesperson | Finds who needs a follow-up and drafts the message; the salesperson presses Send. |
| **Quote agent** | Sales head | Uses the pricing calculator, drafts quotations, flags discounts needing approval. |
| **Production planner** | Production head | Plans each day from delivery dates, warns 2 days before an order will be late, asks the vendor agent for material, opens remake tasks from failed QC photos, suggests batching jobs by sheet thickness. |
| **Vendor agent** | Accounts | Watches sheets, offcuts and consumables against upcoming orders and supplier lead times, drafts purchase orders, reminds about expiring vendor documents. |
| **Accounts agent** | Accounts | Payment reminders (drafted), bank reconciliation, GST summary, flags overdue customers. |
| **Marketing agent** | Marketing | Weekly content calendar, drafts posts and captions, Meta ads report, finds which campaigns brought orders. |
| **HR agent** | HR | Attendance problems, leave balances, contract renewals, salary sheet first draft, star-giving reminders. |

**Safety rules (same as today's AI rule, never changed):**
1. Agents read freely.
2. Small changes you can undo (a note, a follow-up date, a stage move) happen
   automatically, each with an Undo button.
3. **Anything that sends a message, saves a document, spends or moves money,
   or changes salary or access waits for a person's approval.** WhatsApp,
   email, invoices and payments always need a person's press.
4. Each agent has a daily spending cap, an on/off switch, and every action goes
   in the audit log.

Agents start one at a time, with a 2-week trial each: watch, adjust, then
trust more.

---

## 6. The money engine: what we measure

Every part above feeds five numbers on the owner dashboard. Targets to agree:

1. **First reply time** to a new enquiry (goal: under 15 minutes).
2. **Enquiry to order rate.**
3. **Average order value** (the pricing calculator pushes quantity slabs and
   extras).
4. **On-time delivery %.**
5. **Days to collect money.**
6. **True margin per order and scrap %** (from the bill of materials, section 4b).

---

## 7. Order of work

| Phase | What | Why first |
|---|---|---|
| **1** | Pricing calculator + rate card + bill of materials (4b.1); work type + salary; Marketing role; access table enforced on all old pages | Fastest money impact and fixes daily pain |
| **2** | Daily stars, performer awards, personal dashboard, team dashboards, owner dashboard; job QR scans, QC remake loop, material spec card (4b.2, 4b.3, 4b.7) | Motivation and visibility |
| **3** | Chief of staff, Follow-up and Production planner agents, with the shared task board; sheet and offcut stock, artwork pre-flight, consumables and machine care (4b.4 to 4b.6) | Biggest time savers |
| **4** | Lead, Quote, Vendor, Accounts, Marketing and HR agents | Full company of agents |
| **5** | Tune with real data every month | Keep improving |

Each phase is built, shown to you, then pushed live only when you say so.

---

## Decisions I need from you

1. **Salary visibility:** HR and admin, or admin only?
2. **Stars:** 10 a day with at most 5 to one person. OK? Is the reason tag
   required?
3. **Prizes:** what do performers of the week, month and year get (cash,
   gift, day off, trophy)?
4. **Marketing team:** who is in it today, and what activities do they do each
   week? I'll set up the planner with those.
5. **Rate card:** please share your current price list or how you calculate
   prices today (even a photo of a notebook works). The calculator starts from
   that.
6. **Agents:** which agent to start with? I suggest the Chief of staff.
7. **Face matching at check-in:** yes or no? It stores a face record for each
   person, so each staff member must give written consent first (India's DPDP
   Act). Without it, check-in stays selfie + location, which works today.
8. **Field staff:** who works in the field (delivery, installation, visits)?
   They get the check-in-anywhere rule.
9. **Machines:** ✅ answered (1 Jan 2027): one **CO2 laser**, one **CNC wood
   router**, one **UV printer that has been under repair for a year**. Printing
   is done outside for now: vinyl printed by an outside shop, stuck on acrylic,
   then the acrylic is stuck on the wood. Still open: which software runs the
   laser and the router (for example LightBurn, RDWorks, Vectric, ArtCAM)?
10. **Materials list:** the sheet types we stock (wood type and thickness,
    acrylic thickness and colours). No prices needed: they change over time
    and per project, so Bill Pro reads them from purchase bills. For that,
    material purchases need to be entered in Purchases with the material
    name and size on each line.
