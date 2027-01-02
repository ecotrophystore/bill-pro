# Ecotrophy agent company: who reports to whom, and what runs by itself

*Plan, 1 January 2027. The team layout is replaced by [agent-org-plan.md](agent-org-plan.md) (2 Jan 2027); the task board, daily report and trust rules below still apply.*

## The idea in one paragraph

Each agent is a digital employee with a **job**, a **human boss**, a **daily
report** and a **short list of tools**. Department agents report to the
**Chief of staff agent**, which reads all their reports and gives you one 8 am
brief. Agents hand work to each other on a shared **task board**, so a problem
found by one agent reaches the agent or person who can fix it, without anyone
forwarding messages. Routine work (looking things up, checking, drafting,
reminding, small undoable updates) runs by itself. **Anything that sends a
message, saves a document, spends or moves money, or changes salary or access
always waits for a person's press.** That rule never changes.

---

## 1. Who reports to whom

```
                              You (owner)
                                  │  8 am brief · Sunday weekly review · approvals
                        ┌─────────┴─────────┐
                        │  Chief of staff   │  reads every agent's report,
                        │      agent        │  assigns and chases tasks
                        └─────────┬─────────┘
   ┌───────────┬───────────┬──────┴─────┬────────────┬───────────┬──────────┐
 Sales      Production   Vendor     Accounts     Marketing     HR
 ┌────┐      planner      agent      agent        agent        agent
 │Lead│        │            │           │            │            │
 │Follow-up    │            │           │            │            │
 │Quote│       │            │           │            │            │
 └────┘        │            │           │            │            │
 Sales head  Production   Accounts   Accounts     Marketing     HR
 (person)    head         (person)   (person)     (person)      (person)
```

Every agent has **two lines**:

- **Work line (to a person):** its human boss. Drafts and approvals go to
  that person. The boss can pause the agent, change its targets and see its
  report.
- **Report line (to an agent):** the Chief of staff agent. It reads every
  report, spots what crosses departments ("order 214 will be late because
  acrylic 5 mm is out"), and puts one joined-up picture in front of you.

The three sales agents (Lead, Follow-up, Quote) report to each other in a
chain: Lead hands qualified enquiries to Follow-up, Follow-up hands "ready to
price" leads to Quote, and all three report to the Chief of staff.

| Agent | Human boss | Reports to | Gets work from | Hands work to |
|---|---|---|---|---|
| **Chief of staff** | You | You | You, every agent's report | Every agent and person |
| **Lead** | Sales head | Chief of staff | New WhatsApp / Meta / website enquiries | Follow-up, the assigned salesperson |
| **Follow-up** | Each salesperson | Chief of staff | Lead agent, overdue follow-ups | Quote, salesperson |
| **Quote** | Sales head | Chief of staff | Follow-up, salesperson | Production planner (can we make it by that date?), sales head (discount approval) |
| **Production planner** | Production head | Chief of staff | Confirmed orders, QC failures | Vendor (material short), production staff, Chief of staff (late risk) |
| **Vendor** | Accounts | Chief of staff | Production planner, stock levels | Accounts (purchase order to approve) |
| **Accounts** | Accounts | Chief of staff | Invoices, payments, bank lines | Salesperson (customer overdue), you (cash risk) |
| **Marketing** | Marketing | Chief of staff | Campaign data, content calendar | Lead agent (campaign tags on enquiries) |
| **HR** | HR | Chief of staff | Attendance, leave, contracts, salary data | HR person, managers |

---

## 2. The daily rhythm (all India time)

| Time | What happens, automatically |
|---|---|
| **Every few minutes** | Lead agent picks up new enquiries: qualifies, tags the source, assigns a salesperson, drafts the first reply (salesperson presses Send). Goal: first reply under 15 minutes. |
| **7:00** | Each department agent writes its **daily report** (format in section 4). |
| **7:30** | Production planner builds today's plan from delivery dates and stock. |
| **7:45** | Chief of staff reads all reports and the task board. |
| **8:00** | **Your brief**: money in yesterday, orders and deliveries today, the 3 problems that need you, today's 3 priorities, approvals waiting. On the app, and on WhatsApp only as a notification to you. |
| **10:00, 15:00** | Follow-up agent drafts follow-ups that are due; each salesperson gets one list to press Send on. |
| **Through the day** | Agents react to events: order confirmed → planner checks the date; QC photo failed → remake task; stock below need → vendor drafts a purchase order; payment received → accounts updates the overdue list. |
| **18:30** | Each agent closes its day: what it finished, what is stuck, what it passed on. |
| **19:00** | HR digest (late marks, missing check-outs, leave clashes). Exceptions only. |
| **Sunday 18:00** | Chief of staff weekly review: the six numbers from the money engine, what improved, what slipped, and one suggestion per department. |

---

## 3. How agents hand work to each other: the task board

One Firestore collection, `agent_tasks`, that agents and people share. You
see it as a board page (**Tasks**), like the pipeline board.

Each task has:

- **what** (one sentence), **why** (the fact that caused it, with a link to
  the order, lead or stock item), **due** date;
- **from** (agent or person) and **to** (agent or person);
- **status**: new → doing → waiting for a person → done, or stuck;
- **result** (what was done, with links), and the **chain** of tasks that led
  here.

**Example chain, no one forwarding anything:**

1. Quote agent: "Can we deliver 120 acrylic trophies by 20 Jan?" → Production planner.
2. Planner: "Yes if 5 mm clear acrylic arrives by 14 Jan; stock covers 40." → Vendor agent.
3. Vendor agent drafts a purchase order for 6 sheets from the usual supplier → task **waiting for Accounts** to approve.
4. Accounts presses Approve → purchase order saved → vendor agent tracks delivery.
5. Quote agent gets "Yes, 20 Jan is safe" and drafts the quotation → salesperson checks and sends.
6. Chief of staff shows the whole chain as one line in your brief only if something slips.

**Guard rails so agents don't loop or run away:**

- A task can pass through at most **5 agents**; after that it goes to a person.
- An agent can't send the same task back to the agent that sent it more than **once**.
- A task with no progress for **24 hours** goes to the human boss.
- Each agent has a **daily spending cap**, an **on/off switch**, and every step is in the audit log.
- Agents can only use the tools on their own list (section 5).

---

## 4. The daily report every agent writes

Same shape for every agent, stored in `agent_reports/{agent}/{date}`, shown
on each agent's page and read by the Chief of staff.

1. **Done today**: numbers first (e.g. "12 enquiries answered, median first reply 9 min").
2. **Waiting for a person**: each draft or approval, with a one-tap link.
3. **Problems**: what's stuck and why.
4. **Handed over**: tasks sent to other agents or people.
5. **Tomorrow**: what it will do first.
6. **Spend**: today's AI cost.

The Chief of staff report to you is the same shape, one level up, and never
more than one screen.

---

## 5. What each agent can do on its own, and what waits for a press

**Trust levels.** Each agent starts at level 1 for a 2-week trial. You move it
up when its drafts are consistently right. Level 3 is never skipped for
sending, money, salary or access.

| Level | The agent can | Example |
|---|---|---|
| **1. Watch and suggest** | Read, write its report, create tasks, draft | "These 6 leads need a follow-up; drafts ready." |
| **2. Small undoable updates** | Set follow-up dates, add notes, move a lead stage (not Won/Lost), assign a lead, with Undo | Lead agent assigns new enquiries by itself. |
| **3. Always a person's press** | Send WhatsApp or email, save an invoice or quotation, record a payment or expense, change stock, approve leave, change salary or access | Salesperson presses Send; accounts presses Approve. |

**Tool lists (short on purpose):**

| Agent | Reads | Changes by itself (level 2) | Drafts for a press (level 3) |
|---|---|---|---|
| Chief of staff | Everything | Tasks, reminders | Nothing (only asks people) |
| Lead | Enquiries, leads, customers | New lead, source tag, assign, first follow-up date | First reply |
| Follow-up | Leads, notes, chat history | Follow-up date, note | Follow-up messages |
| Quote | Rate card, costs (admin view stays hidden), leads | Note | Quotation (through the pricing calculator), discount approval request |
| Production planner | Orders, production stages, stock, BOM | Tasks to staff, remake task | Change of delivery date (sales confirms with the customer) |
| Vendor | Stock, purchases, vendors, upcoming orders | Reorder tasks | Purchase order |
| Accounts | Invoices, payments, expenses, bank lines | Overdue list, tasks to salespeople | Payment reminder messages, payment entries |
| Marketing | Leads by source, campaigns, content calendar | Calendar entries, campaign tags | Posts and captions, ad changes |
| HR | Attendance, leave, contracts, salary data (HR view) | Reminders, digest | Salary sheet draft, leave decisions |

---

## 6. How it's built

It reuses what Bill Pro AI already has, so each new agent is mostly a job
description, a tool list and a schedule.

- **One agent engine.** Today's `billProAgent` loop (Claude with tools,
  approval pause for risky steps, daily budget) becomes a shared engine. An
  agent is a config: name, boss, job description, tool list, trust level,
  schedule, daily cap. Config lives in `agents/{id}`, editable by admin.
- **Triggers.** Three kinds: **scheduled** (Cloud Scheduler, like the contract
  reminder), **event** (a Firestore trigger when an order, QC photo, payment or
  enquiry arrives), and **on request** (you or the Chief of staff asks).
- **Identity.** Each agent acts as its own system user, with its own role in
  the access table, so it can never see more than its department (the Quote
  agent can't read salaries; the HR agent can't read costs).
- **Approvals inbox.** One **Approvals** page and notification for everything
  at level 3, from every agent: draft, the facts behind it, Approve / Edit /
  Reject. Reject with a reason teaches the agent for next time (kept in its
  notes).
- **Memory.** Each agent keeps short notes (`agents/{id}/notes`): your
  preferences, past rejections, customer quirks. Reports and tasks are its
  history.
- **Model.** Claude Haiku 5.5 for department agents (fast and cheap); the
  Chief of staff can move to a stronger model if its brief needs deeper
  judgement. One setting per agent.
- **Cost (estimate, to check during the trials):** a department agent's daily
  run is roughly tens of thousands of tokens. On Haiku 5.5 that's well under
  ₹5 per agent per day, so the full company should stay under about ₹100 a
  day. Each agent's cap enforces it, whatever the estimate.

---

## 7. What Phase 1 already gives the agents

| Agent | Needs | Status |
|---|---|---|
| Quote | Pricing calculator, rate card, margin check | ✅ live |
| HR | Work type, salary, contract dates | ✅ live |
| HR | Monthly salary sheet | Phase 1, next |
| Production planner, Vendor | Bill of materials per job, latest purchase prices | Phase 1 |
| Every agent | Access table enforced everywhere (agents act under it) | Phase 1 |
| Marketing | Marketing role and pages | Phase 1 |

---

## 8. Order to switch them on

Each one: 2-week trial at level 1 → you review its reports and drafts → move
to level 2 where it's earned.

1. **Chief of staff** (read-only brief; shows value on day one, changes nothing).
2. **Follow-up** (biggest daily time saver for sales).
3. **Production planner** (late-order warnings).
4. **Lead** (first reply under 15 minutes).
5. **Quote**, then **Accounts**, **Vendor**, **HR**, **Marketing**.

Foundation first (in Phase 3): the shared engine, `agents` config, task
board, reports, Approvals inbox. Then one agent per trial.

---

## Decisions for you

1. **Brief channel:** app only, or also a WhatsApp notification to you at 8 am?
2. **First agent:** Chief of staff as suggested?
3. **Who approves what:** e.g. purchase orders by Accounts up to ₹X, above that by you?
4. **Agent names:** plain job names (as here) or named characters?
