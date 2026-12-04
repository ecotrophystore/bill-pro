# EcoTrophy CRM Redesign — Agreed Spec (draft, 2026-12-03)

Decisions agreed in discussion. Nothing implemented yet.

## 1. WhatsApp lead filter

**Problem today**
- Saved contacts (friends/family) skip every check, so their "hi" becomes a lead
  (`src/services/whatsappCrmSyncService.ts` ~line 1151).
- Keyword fallback treats words like price/rate/offer as buying signals, so promos get in
  (`server/whatsappService.ts` `heuristicAnalysis`).

**New rules**
- Same rules for everyone, saved or not.
- A chat becomes a lead only if it contains **any one** of: event details, a trophy/award need,
  a pricing question, or a location.
- Judge the **whole chat**, not one message: "hi" today → waits; details tomorrow → becomes a lead automatically.
- Always block: brand/business broadcasts, vendor pitches to EcoTrophy, other trophy shops' promos/catalogues,
  forwarded messages (greetings, festival wishes, chain messages, status replies).
- Chats that don't qualify go to a **"Maybe a lead?" review tray** with one-tap *Lead* / *Not a lead*.
- **Existing junk leads:** re-check all with the new rules; failures move to the review tray (nothing deleted automatically).

## 2. Lead lifecycle (plain words in the UI)

Enquiry → **Real Lead** (MQL) → **Ready to Quote** (SQL) → in Sales board → Won / Lost / On Hold.
Reports may use MQL/SQL; the team sees plain words.

## 3. Boards

### Sales board — one board, three lanes by sales type
Lanes: **Quick Sale** (catalogue/small, new reps) · **Event Order** (schools, corporates, sports) · **Big Project** (100+, high value, custom; senior reps).
Replaces the Small / Regular / Bulk / Unclassified boards.

Stages:
New Enquiry → Contacted (auto on first reply) → Requirement Confirmed → Mockup Sent (skippable) →
Quote Sent → Negotiation / Follow-up → Awaiting Advance → **Advance Received = Won** (auto-moves to Orders board)

Side stages: **On Hold** (wake-up date) · **Lost** (reason required).

### Orders board
Final Artwork → Production → Quality Check → Ready for Dispatch → Dispatched (tracking) → Delivered → Full Payment → Completed
- Completed asks for a review and sets a **yearly reminder 11 months after the event**.

### Design queue
Separate designers keep their own Design queue; sales sees design status on the deal.

## 4. Client stage messages
- Reuse existing stage IDs so every configured template in `stage_messages` keeps working.
- Client gets **key milestones only** by default: order confirmed, design approval, production started,
  dispatched + tracking, delivered (others can be enabled per stage in Settings).
- Moving between boards never sends a duplicate message.
- On card move: **always preview first** in a side panel (Send / Edit / Skip), no stacked popups.

## 5. Board UI / UX
- Look: **clean & calm, with the app's DNA**: sand surface `#F3E9DD`, teal `#006766`, copper `#894C2D`, Manrope.
  Flatter cards (thin border, soft shadow), colour used only for meaning.
- Card shows only: name, ₹ value, quantity, **event date countdown**, **next action + due**. Delete moves into a menu.
- Column header: count + total ₹.
- Default sort in each column: **next action due** (overdue → today → later).
- Quick filter chips: **Event within 14 days · No reply 3+ days · Overdue follow-ups**.
- Visibility: reps see **their own + unassigned** deals; managers see all.
- Clicking a card opens a **side panel** (details, chat, notes, next action); board stays visible.
- Desktop-first.

## 6. Home screens
- **Reps:** Today list first: new leads to reply, follow-ups due, events this week, with one-tap Call / WhatsApp.
- **Sales head / manager:** funnel by source, rep performance, stuck deals & lost reasons, revenue forecast.

## 7. Lane rules (automatic, rep can override)
- **Quick Sale:** under ₹5,000 or under 10 pcs.
- **Big Project:** over ₹50,000, or 100+ pcs, or custom design.
- **Event Order:** everything else.

## 8. Beginner guidance
Each Today-list task shows a short script (Tamil/English) and a checklist of what to collect before the next stage.

## 9. Build order
1. **Lead filter:** WhatsApp rules, whole-chat judging, review tray, re-check old junk leads.
2. Sales + Orders boards, stage mapping, client messages with preview.
3. Card redesign, quick filters, sorting, side panel.
4. Today list with scripts/checklists.
5. Manager dashboard.
