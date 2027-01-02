# EcoTrophy OS 2027: roadmap and where we are

Updated 2 Jan 2027. Dates are **targets**, not promises. Building goes fast;
what takes time is each agent's 2-week trial and the decisions only you can
make. Details live in [2027-ecotrophy-os-plan.md](2027-ecotrophy-os-plan.md)
and [agent-company-plan.md](agent-company-plan.md).

## The goal

One app that runs the company. People do the work that needs people; agents
do the checking, chasing, drafting and reporting. Nothing is sent, saved as a
document, paid or changed in salary or access without a person pressing
Approve.

## The flow

```
Foundation ──► Phase 1 ──► Phase 2 ──► Phase 3 ──────────► Phase 4 ──────────► Phase 5
 (done)        (done,      Motivation   First 3 agents      Remaining 6        Tune every
               live 2 Jan) + visibility + workshop stock    agents             month
                           ◄── WE ARE HERE (next to start)
```

## Stage by stage

| Stage | What | Status | Target close |
|---|---|---|---|
| **Foundation** | Billing, CRM, pipelines, WhatsApp, Bill Pro AI (text + voice), phone app, team, access table, attendance, vendor onboarding, Gmail code | ✅ Live (Dec 2026) | Done |
| **Phase 1** | Pricing calculator, work type + salary, salary sheet, Marketing role, bill of materials per job, access table enforced on every page, design standard, new dashboard | ✅ Live 2 Jan 2027 | Done |
| **Phase 2** | Daily stars + performer of week/month/year; personal, team and owner dashboards (incl. **marketing activity planner**); job QR scans; QC photo → remake; material spec card on quotes | ⏳ Next, not started | **Sat 16 Jan** |
| **Phase 3a** | Agent foundation: shared engine, task board, daily reports, Approvals inbox | ⏳ Planned | **Fri 22 Jan** |
| **Phase 3b** | Chief of staff agent (8 am brief, Sunday review), 2-week trial | ⏳ Planned | **Fri 5 Feb** |
| **Phase 3c** | Follow-up agent, 2-week trial | ⏳ Planned | **Fri 19 Feb** |
| **Phase 3d** | Production planner agent, 2-week trial; sheet + offcut stock, artwork pre-flight, consumables + machine care | ⏳ Planned | **Fri 5 Mar** |
| **Phase 4** | Lead, Quote, Accounts, Vendor, HR, **Marketing** agents (2 trials at a time) | ⏳ Planned | **Fri 30 Apr** |
| **Phase 5** | Monthly tuning with real numbers | Ongoing from May | — |

## Side tracks (not in a phase)

| Item | Status | Target |
|---|---|---|
| **Security: leaked Gemini key** in `src/services/ai.ts` | ❌ Open, urgent | This week |
| **Security: WhatsApp webhook** accepts bad signatures, debug endpoints open | ❌ Open, urgent | This week |
| Gmail: confirm one real "Connect Gmail" works | ⚠️ Built, unconfirmed | This week (needs you) |
| Gemini Live voice (faster Bill Pro AI voice) | 🗒️ Chosen 19 Dec, not built | With Phase 3a |
| Meeting agent (agenda 30 min before, notes, minutes) | 🗒️ Ideas written, talk first | After Chief of staff (Feb) |
| Leave balances | ❌ Not tracked yet | With Phase 2 |
| PR #5 + feat/phase1-rest merged into main | ⚠️ Live, not merged | This week |

## Marketing, specifically

- ✅ Marketing role and pages (Phase 1), marketing moves on the dashboard.
- ⏳ Marketing activity planner: posts, reels, ads, WhatsApp campaigns, visits (Phase 2, 16 Jan). Needs decision 4 below.
- ⏳ Marketing agent: weekly content calendar, drafted posts, Meta ads report, which campaigns brought orders (Phase 4). Can be moved up if you want it sooner.

## Decisions that block the dates

| # | Decision | Blocks |
|---|---|---|
| 1 | Who is in Marketing and their weekly activities | Marketing planner (Phase 2) |
| 2 | Stars: 10 a day, at most 5 to one person? | Phase 2 |
| 3 | Prizes for performer of week / month / year | Phase 2 |
| 4 | Salary visibility: HR + admin, or admin only | HR screens |
| 5 | First agent = Chief of staff? 8 am brief in app only, or WhatsApp too? | Phase 3b |
| 6 | Who approves what (e.g. purchase orders up to ₹X by Accounts) | Phase 3–4 |
| 7 | Laser / router software name; materials list we stock | Phase 3d |
| 8 | Face matching at check-in (needs written consent) | Optional |
