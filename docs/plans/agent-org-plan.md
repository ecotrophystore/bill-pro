# Ecotrophy agent organisation: an agent for every job

*Plan, 2 January 2027. Replaces the flat layout in agent-company-plan.md
(that file's task board, daily report and trust rules still apply). No dates:
you decide when each step runs.*

## The shape you asked for

Every job has its own **worker agent**, and each runs its job by itself.
Each team's workers are watched by a **team head agent**. The team heads are
grouped into three **groups**, and each group has a **manager agent**. Above
the managers sits one **Chief agent**, which reports to you.

```
                                      You
                                       │  one morning brief · weekly review · approvals
                              ┌────────┴────────┐
                              │   Chief agent   │  joins the groups up, owns the task board,
                              │                 │  weekly scorecard and meetings
                              └────────┬────────┘
          ┌────────────────────────────┼────────────────────────────┐
  Revenue manager             Operations manager            Back-office manager
  (getting orders)            (making and delivering)       (money and people)
     │                              │                              │
  ┌──┴──────┐              ┌────────┼─────────┐              ┌─────┴─────┐
 Sales   Marketing       Design  Production  Purchase      Accounts     HR
 head    head            head    head        head          head         head
  │        │               │        │          │              │          │
workers  workers        workers  workers    workers        workers    workers
```

Four levels: **worker → team head → manager → Chief**. Each worker job is
split further into **step agents**, one per step (concept, elements,
references… in Design): see [agent-steps.md](agent-steps.md). Each team head agent
also has a **human boss** (sales head, marketing person and so on); drafts and
approvals go to that person. The Chief's boss is you.

---

## 1. The teams and their worker agents

| Team (head agent) | Worker agents |
|---|---|
| **Sales** | Lead intake (reads new WhatsApp, Meta and website enquiries, fills the lead) · Qualifier (asks the missing questions: quantity, date, budget) · Follow-up (finds who is due, drafts the message) · Quote drafter (uses the pricing calculator) · Order handover (won lead → design and production brief) |
| **Marketing** | Season radar · Content planner · Post writer · Ads watcher · Attribution · Reviews · Win-back · Competitor watch *(details in [marketing-team-plan.md](marketing-team-plan.md))* |
| **Design** | Brief checker (is everything needed to design here?) · Artwork pre-flight (cut lines, resolution, bleed) · Revision tracker (who is waiting on whom) · Mockup drafter |
| **Production** | Day planner (from delivery dates and machine time) · Stage tracker (job card scans) · QC remake (failed piece → remake task) · Late-risk watcher (warns 2 days before a delay) · Machine care (laser, router, consumables) |
| **Purchase** | Stock and offcut watcher · Purchase-order drafter · Vendor onboarding checker (GST, documents, agreement) · Price watcher (reads purchase bills) |
| **Accounts** | Payment matcher (bank lines ↔ invoices) · Receivables chaser (drafts reminders) · GST summary · Expense checker |
| **HR** | Attendance sorter (missed check-outs, outside check-ins) · Leave triage · Salary sheet drafter · Contract and document reminders · Stars nudger |
| **Chief** (reports to you) | Morning brief · Weekly review · Meeting agent (agenda before, notes and minutes after) · Task board keeper |

---

## 2. What each level does (and doesn't)

**Worker agent:** one narrow job, a short list of tools, and a clear "done"
condition. It wakes on a **trigger** (new lead, stage change, new bank line)
or a **schedule** (every morning at 9). It writes what it did to the task
board and its daily line in the team report.

**Team head agent:** doesn't redo the workers' jobs. It
- **checks** their output against the team's rules before anything reaches a
  person (the best-tested pattern: a separate reviewer with its own rubric
  catches mistakes the worker can't see in its own work);
- **decides inside the team** (which salesperson gets a lead, which job runs
  first on the laser);
- **escalates** what it can't decide to its human boss, or across teams
  through the Manager;
- keeps the team's **scorecard**: 5 to 10 numbers a week, each with a target.

**Manager agent (one per group):** joins the teams in its group. Revenue
matches marketing spend to sales results; Operations balances design,
production and purchase so orders ship on time; Back-office watches cash and
people. It settles what the heads in its group can't settle between them,
and writes one group report.

**Chief agent:** reads the three group reports, finds what crosses groups
("order 214 will be late because 5 mm acrylic is out, and the customer's event
is Saturday"), assigns the fix and chases it on the task board. It writes your
morning brief and the weekly review.

---

## 3. How the company runs week to week

This borrows the EOS operating system (Traction), which many owner-run
companies use, because its parts suit agents:

| EOS part | In Bill Pro |
|---|---|
| **Scorecard**: 5 to 15 weekly numbers | Each head keeps its team's numbers; the Manager keeps the company scorecard. Red numbers become issues automatically. |
| **Rocks**: 3 to 7 priorities per quarter | You set them; each is owned by a person and tracked by the Manager. |
| **Issues list** | Problems agents find go here, with who should solve them. |
| **Weekly meeting (L10)** | The Meeting agent prepares it: scorecard, rocks on or off track, top issues. It takes notes and turns decisions into to-dos on the task board. |

---

## 4. Trust levels: what runs by itself

| Level | Examples | How it runs |
|---|---|---|
| **Look** | Search, read, add up, compare | By itself |
| **Tidy** | Tag a lead, set a follow-up date, add a note, move a task | By itself, logged, with Undo |
| **Draft** | Messages, quotations, purchase orders, posts, salary sheet | Prepared, then **waits for a person's press** |
| **Act** | Send, publish, spend, pay, change salary or access, delete | **Always a person.** Never an agent. |

A new agent starts at **Look** only. It moves up a level after a trial
period in which you or its human boss agree with its work. Every action is
logged with who or what did it, when, and why.

---

## 4b. Rules taken from the research

From [agent-research-playbook.md](agent-research-playbook.md):

- **Andon:** any agent can stop itself and raise an issue; you have one switch
  to pause an agent, a team, or everything (Toyota).
- **Check, don't trust:** heads verify results in Bill Pro's data, never an
  agent's own "done".
- **Structured handoffs:** lead brief, order brief, purchase request, issue,
  as fixed forms on the task board (MetaGPT).
- **"Ask a person" is a tool;** every agent's state is saved so a paused run
  resumes where it stopped (12-Factor Agents).
- **Quality beside every target** (Goodhart's law).
- **One named human owner** per agent and per scorecard (Amazon).

## 5. How it's built (technical)

- **Where the agents run:** in our Firebase functions, on the agent loop
  already built for Bill Pro AI (Claude, with Bill Pro's tools and the Approve
  card). Workers are started by Firestore triggers and schedules. Data never
  leaves our system except to the model.
- **One task board** (`agent_tasks` in Firestore) that every level reads and
  writes: task, owner (agent or person), status, links to the lead, order or
  bill, and the trail of who did what.
- **Model per level:** a fast, cheap model for workers (Claude Haiku); a
  stronger one for heads, managers and the Chief, which judge and summarise (Claude
  Sonnet). One setting each, so it's easy to change.
- **Costs under control:** each agent has a daily budget and stops when it
  reaches it. Most workers are mostly plain code plus one model call; only
  heads, managers and the Chief reason at length. (Anthropic found multi-agent set-ups
  use about 15 times the tokens of a chat, so we keep layers thin.)
- **Tested before it's trusted:** every agent gets a small test set of real
  past cases (with TEST data, never live invoices) and must pass it before it
  goes live and after every change.
- **Optional later:** Anthropic's hosted *Managed Agents* can run scheduled
  agents and many-agent research jobs for us (in beta today). It suits heavy
  occasional work such as the Competitor watch, not the everyday agents that
  need our database and Approve card.

---

## 6. Build order (steps, no dates)

**Your order:** build the Marketing team first (marketing-team-plan.md, steps 1 to 7), then start the agents right after, in the order below.

1. **Task board + agent log + trust levels** (the ground everything stands on).
2. **Chief agent, morning brief only** (reads the data we already have).
3. **Sales team:** Follow-up → Lead intake → Qualifier → Quote drafter →
   Order handover → Sales head.
4. **Marketing team:** in the order given in marketing-team-plan.md.
5. **Production team:** Late-risk watcher → Day planner → Stage tracker → QC
   remake → Machine care → Production head.
6. **Accounts, Purchase, Design, HR teams**, in whichever order you choose.
7. **Group managers** (Revenue, Operations, Back-office), each once its teams have heads.
8. **Chief agent, full:** weekly review, scorecard, rocks, issues, Meeting
   agent.

---

## 7. What I looked at (research)

- **Anthropic, multi-agent research system:** a lead agent coordinating
  specialised sub-agents beat a single agent by 90% on hard research, at about
  15 times the tokens. Each sub-agent needs a clear goal, output format, tools
  and limits. → Narrow workers with written briefs; thin layers.
- **Anthropic, building effective agents:** start simple; use
  orchestrator-workers only where the task needs it. → Build team by team and
  add a head only once a team has several workers.
- **Managed Agents (Anthropic):** sub-agents, dynamic workflows, scheduled
  runs and "outcomes" (a separate grader against a rubric). → Use the grader
  idea for head agents.
- **Open-source "agent companies":** Paperclip (org chart, budgets per agent,
  agents wake on a heartbeat, a human board approves), agent-org-chart
  (CEO → directors → supervisors → specialists on LangGraph), headcount
  (16 departments of skills for Claude Code), CrewAI (hierarchical crews). →
  Budgets per agent, wake on triggers rather than running all the time, human
  approval on top. We take the ideas, not the code: our agents need our
  database, rules and Approve card.
- **Agent governance (AWS and others):** sort actions into run / notify /
  approve by impact and reversibility; log who approved what and why. → The
  trust levels in section 4.
- **EOS (Traction):** scorecard, rocks, issues, weekly L10 meeting. → Section 3.
- **Meta Conversions API for CRM:** send every lead stage back to Meta with
  the lead ID or WhatsApp click ID so ads optimise for real orders. → Marketing
  plan, section 2.

## 8. Decisions for you

1. **Human boss of each head agent:** who is the sales head, production head,
   accounts person, HR person, marketing person?
2. **First team after the Manager's brief:** Sales (my suggestion, closest to
   money) or Marketing?
3. **Morning brief:** WhatsApp, the app, or both? What time?
4. **Monthly AI budget** for all agents together, so each agent's cap can be
   set from it.
