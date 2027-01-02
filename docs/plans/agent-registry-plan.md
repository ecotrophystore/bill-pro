# Agent registry and live workspace: build plan

What to build, in order. No dates: you decide when each part runs.

## The idea in one line
Every agent is a **card in a list**, not code. You add, remove, pause or change an agent from a Bill Pro screen. One engine inside Bill Pro (Firebase + Claude) runs every card that is switched on. Your dashboard shows a **live workspace** of the agents at work.

No other tools. No n8n, CrewAI, LangGraph or Dify. Everything lives in Bill Pro, and Claude is the brain.

## What already exists (built earlier)
- `billProAgent` (functions/src/ai/agent.ts): a Claude loop with tools, approvals, a spend cap and step limits.
- 26 tools (functions/src/ai/agentTools.ts), in four kinds:
  - **read**: search leads/customers/invoices/quotations/products, follow-ups, business summary
  - **write** (with Undo): add/update lead, move stage, follow-up, note, assign, add customer
  - **risky** (Approve first): mark invoice paid, record expense, update stock, Won/Lost
  - **screen**: open page, prefill a document, draft a WhatsApp message (a person presses Send)
- `undoAgentAction` and the action log `ai_agent_actions`.

The registry sits on top of this. It does not replace it.

## 1. Agent card (Firestore `agent_registry/{agentId}`)
| Field | Example | Meaning |
|---|---|---|
| name | Follow-up timer | Shown everywhere |
| team | sales | One of the 7 teams |
| level | worker / head / manager / chief | Its place in the chart |
| reportsTo | sales-head | Its boss agent |
| step | 10 | Order inside the team's flow |
| wakesOn | `lead.stage_changed`, `daily 09:00` | Bill Pro events or a schedule |
| tools | search_leads, set_follow_up | Only these, nothing more |
| trust | look / tidy / draft / act | `act` always needs a person |
| humanOwner | uid of the salesperson | Who approves its drafts |
| instructions | short text | What it does and when it stops |
| model | claude-haiku-5-5 | Workers Haiku, heads Sonnet |
| dailyLimit | 40 runs, ₹50 | Its own budget |
| enabled | false | On/off switch |
| createdBy / updatedAt | | Who changed it |

Safety is enforced by the engine, not by the prompt:
- A card can only use its listed tools.
- A `draft` card's writes become Approve cards.
- Any send, save of an invoice, payment, salary or access change is never done by an agent.

## 2. Bill Pro events that wake agents
The engine listens to these Firestore changes and the clock:
- **Leads:** new lead, stage changed, follow-up due, no reply for N days, won, lost
- **Quotations:** saved, not answered in N days
- **Orders/production:** job created, stage changed, late risk
- **Stock and purchase:** stock low, PO created, goods received
- **Money:** payment received, invoice overdue
- **HR:** leave request, access request, attendance missing
- **Schedule:** every morning, every week

Each event writes one **task** to `agent_tasks`. The engine gives it to the matching cards.

## 3. The engine (one Firebase function)
1. An event arrives and creates a task.
2. The engine finds enabled cards whose `wakesOn` matches.
3. It runs each card through the existing Claude loop, limited to that card's tools and trust.
4. It writes progress to the task so the workspace moves live: picked up, looking up, drafting, waiting for a person, done or stuck.
5. If the card hits a `draft` or `act` step, the task waits on an Approve card for its human owner.
6. The head agent checks the result, and either passes it to the next step or raises an andon to a person.
7. Budget and step limits apply per card, per team and overall. One **Pause all** switch stops everything.

## 4. Admin "Agents" screen (admin and owner only)
- The list grouped by team and level, with the same chart as the office page.
- Actions: **Add agent**, **Remove** (archived, never deleted, so the log stays), **Pause**, **Switch on**, **Change trust**, **Change tools**, and **Test on a TEST lead**.
- Each card shows its last runs, cost, approvals and undo count.

## 5. Live agent workspace on your dashboard
A section at the bottom of the dashboard, reading `agent_tasks` live:
- The office floor with a room per team. Each agent is a figure at its desk.
- When a task moves, you see the agent **pick it up, walk it to the next room, hand it over**, and show what it's doing in a bubble.
- A person whose Approve is needed glows, and the card links to the Approve screen.
- Tap an agent to see its current job, its last 10 jobs, and its cost today.
- Filters: one team, one order, "waiting for me".

**Design references (the owner's two reels):**
- *Agency office:* the best fit.
  - A dark-slate control room. The centre is an isometric floor split into coloured team "islands", each a slab with desks, a glowing monitor and a small 3D person per agent.
  - Each agent has a floating name pill above its desk. A yellow ⚠ triangle floats over an agent that is stuck or needs a person.
  - Each island has a small stats card (agents, doing / next / done).
  - There's a left panel with team summaries and a right panel with the task list and filters.
  - A dotted path shows work moving between islands.
- *3D walk-through office* (Corsenta): a first-person walk with a receptionist you can ask questions. Nice, but too heavy for a dashboard widget. The idea kept from it: tap an agent to open a chat card ("what are you doing?").

**Build direction for the workspace:**
- Isometric team islands in Bill Pro's colours, drawn with SVG/CSS (no 3D engine, so it stays fast on phones).
- Name pills, ⚠ markers, live stats per island, a task list beside the floor, and work walking along dotted paths.

**Design:** earlier note, kept for history: you'll send a reference for how it should look. The first build follows the office page (docs/plans/agent-office.html) in Bill Pro's theme. It gets restyled to your reference when it arrives.

## 6. First draft of agents
- All ~90 step agents from agent-steps.md, plus 7 heads, 3 managers and the Chief, go in as cards, **all switched off**.
- First test: switch on only the Sales cards (enquiry reader, follow-up timer, quote drafter, sales head) and run them on a TEST lead.
- Lead tests use TEST leads and cash memos only, never invoices.

## Build order
1. Card format, plus the seed list of all agents (off).
2. Admin Agents screen: list, add, remove, pause, on/off.
3. Event listeners write tasks.
4. Engine runs cards through the Claude loop with per-card tools and trust.
5. Live workspace on the dashboard (first version, then your reference).
6. Turn on Sales on a TEST lead, check, then team by team.

## What you need to do
- Set `ANTHROPIC_API_KEY` as a Firebase secret yourself, if not set: `firebase functions:secrets:set ANTHROPIC_API_KEY --project ecotrophy-inventory`.
- Send the design reference for the live workspace.
- Say which person owns each team's approvals.
- Set the monthly AI budget.
