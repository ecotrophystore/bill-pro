# Step agents: every job split into its steps

*Plan, 2 January 2027. Adds a level below [agent-org-plan.md](agent-org-plan.md). No dates.*

## The idea

A designer doesn't "do a design" in one go. They work out the concept, then
find elements, then look at references, then lay it out, check it, make a
proof, handle changes and prepare the file for production. **Each of those
steps gets its own small agent.**

```
Team head agent
   └── Job (e.g. "design for order 214")
          step 1 agent → step 2 agent → step 3 agent → … → finished job
                                 ▲
                   the person can stop, redo or skip any step
```

- A **step agent** does one step, writes its result as a fixed form
  (a "card") and hands it to the next step.
- The **team head agent** runs the chain: starts each step, checks each card
  against the team's rules, sends a bad one back, and moves to the next step.
- **People choose at the important steps** (marked 👤 below): which concept,
  which price, approve, send. The chain pauses there until someone decides.
- Step agents are tiny and cheap: most are plain code plus one short model
  call. Only steps that need judgement (concept ideas, captions) use more.
- Each step's card stays on the job, so anyone can see what happened, and
  a step can be redone without redoing the whole job.

---

## Design (a trophy design for one order)

| # | Step agent | What it does | Card it hands on |
|---|---|---|---|
| 1 | **Brief reader** | Reads the order: occasion, quantity, size, material, budget, logo, text, date. Lists anything missing. | Design brief |
| 2 | **Concept agent** | Suggests 3 concept directions for the occasion and budget (e.g. "torch for sports day", "open book for academic", "wave for a swimming meet"), with a one-line reason each. | 3 concepts |
| 👤 | Designer / customer picks a concept | | |
| 3 | **Reference finder** | Finds matching past Ecotrophy designs (Story library) and outside references for the chosen concept. | Reference board |
| 4 | **Element finder** | Gathers what's needed: customer logo (and whether it needs redrawing as a vector), icons, fonts, textures; flags missing or low-quality files. | Element kit |
| 5 | **Material & size fitter** | Checks the concept fits the material and machine: sheet size, acrylic/wood thickness, smallest text the laser can cut, base size, cost impact. | Fit check |
| 6 | **Layout drafter** | Prepares a rough layout and mockup from the concept, references and elements as a starting point. | Draft mockup |
| 👤 | Designer does the real design | | |
| 7 | **Artwork pre-flight** | Checks the file: cut lines closed, no overlaps, bleed, resolution, fonts turned to outlines, spelling of names and text. | Pre-flight report |
| 8 | **Proof maker** | Makes the customer proof (mockup image + details) and drafts the message. | Proof + draft message |
| 👤 | Salesperson sends the proof | | |
| 9 | **Revision tracker** | Logs each change the customer asks for, who is waiting on whom, and how many rounds so far. | Revision log |
| 👤 | Customer approves | | |
| 10 | **Production file packer** | Makes the final files per machine (laser cut, UV print, engraving), the job sheet and the material list. | Production pack |

## Sales (one enquiry to one order)

| # | Step agent | What it does |
|---|---|---|
| 1 | **Enquiry reader** | Reads the WhatsApp / website / Meta message and fills the lead. |
| 2 | **Customer lookup** | Is this an existing customer? Past orders, past prices, past problems. |
| 3 | **Requirement sheet** | Builds the need: occasion, date, quantity, budget, logo, delivery place. |
| 4 | **Gap questioner** | Drafts the questions for what's missing. 👤 salesperson sends. |
| 5 | **Product matcher** | Suggests 3 catalogue options that fit the budget and occasion. |
| 6 | **Price calculator** | Prices each option with the pricing calculator. |
| 7 | **Date checker** | Asks Production: can we deliver by that date? |
| 8 | **Quote drafter** | Prepares the quotation. 👤 salesperson checks and sends. |
| 9 | **Discount checker** | Big discount → to the Sales head. 👤 |
| 10 | **Follow-up timer** | Sets the next follow-up and drafts the reminder. 👤 salesperson sends. |
| 11 | **Reply helper** | Drafts answers to common objections ("too costly", "need it faster"). |
| 12 | **Won / lost recorder** | Won → next step. Lost → records the reason and schedules next year's win-back. |
| 13 | **Advance reminder** | Drafts the advance payment request. 👤 |
| 14 | **Order handover** | Builds the order brief for Design and Production. |

## Marketing (one campaign or one week of posts)

| # | Step agent | What it does |
|---|---|---|
| 1 | **Occasion calendar** | Which occasions are coming in the next 6 weeks. |
| 2 | **Audience builder** | Which past customers and which kind of buyers fit each occasion. |
| 3 | **Idea agent** | Post and campaign ideas for each occasion. 👤 marketing picks. |
| 4 | **Reference finder** | Good examples from our Story library and outside. |
| 5 | **Tamil caption writer** | Caption in our Tamil voice. |
| 6 | **English caption writer** | Caption in our English voice. |
| 7 | **Hashtag & search words** | Hashtags and words people search for. |
| 8 | **Photo / reel brief** | What to shoot or which finished-trophy photos to use. |
| 9 | **Design request** | Sends a design job to the Design team if a graphic is needed. |
| 10 | **Schedule drafter** | Puts approved posts on the calendar. 👤 marketing approves and posts. |
| 11 | **Lead tagger** | Tags each incoming lead with the campaign it came from. |
| 12 | **Ads reader** | Reads spend, cost per lead and cost per order each day. |
| 13 | **Budget watcher** | Flags ads that spend but don't bring orders. 👤 marketing decides. |
| 14 | **Meta feedback** | Sends lead stages back to Meta. |
| 15 | **Review requester / reply drafter** | Drafts review requests and replies. 👤 |
| 16 | **Competitor watcher** | Weekly notes on competitors. |
| 17 | **Weekly report** | What brought leads, orders and money this week. |

## Production (one order from job card to delivery)

| # | Step agent | What it does |
|---|---|---|
| 1 | **Job card maker** | Makes the job card from the production pack. |
| 2 | **Material calculator** | Sheets needed, best layout on the sheet, offcuts we can use. |
| 3 | **Stock checker** | Is the material in stock? If not → Purchase. |
| 4 | **Cut-file checker** | The file works on our machine settings. |
| 5 | **Batch grouper** | Groups jobs with the same material and thickness to save machine time. |
| 6 | **Machine scheduler** | Plans laser / UV / router time around the busiest machine, with a buffer before each delivery date. 👤 Production head confirms. |
| 7 | **Stage tracker** | Follows job card scans: cut → finish → assemble → QC → pack. |
| 8 | **Late-risk watcher** | Warns 2 days before a job will miss its date. |
| 9 | **QC checklist** | The checklist for this product. 👤 QC person checks. |
| 10 | **Remake maker** | Failed piece → remake job with the reason. |
| 11 | **Photo catcher** | Finished-piece photo → Story library (if the customer allows). |
| 12 | **Packing list** | What goes in which box. |
| 13 | **Dispatch drafter** | Courier or delivery details drafted. 👤 |
| 14 | **Delivery confirmer** | Marks delivered and tells Accounts and Sales. |
| 15 | **Machine care** | Service dates, consumables, breakdown log. |

## Purchase

Need finder → vendor chooser (price, speed, past quality) → PO drafter 👤 →
delivery follow-up → goods-received checker → bill matcher → price watcher.

## Accounts

Bank line reader → payment matcher → invoice drafter (👤 a person saves the
invoice) → receivables chaser (👤 sends) → vendor payment due list (👤 pays) →
expense checker → GST summary → cash forecast.

## HR

Attendance sorter → leave triage (👤 approves) → salary sheet drafter
(👤 approves) → document reminder → onboarding checklist → access request
checker (👤 approves) → stars nudger.

---

## How big this gets, and how we keep it in hand

- About **90 step agents** across all teams. That sounds like a lot, but each
  one is a small, single function that runs for seconds only when its step
  comes up. They are built a few at a time, inside the build order already
  agreed (Marketing first, then the agent groundwork, then team by team).
- Every step agent has: a one-paragraph brief, the card it must produce, a
  test set of past examples (TEST data, never invoices), a daily budget and an
  owner.
- Steps marked 👤 are where people decide. Everything else runs and waits
  at the next 👤.
- If a step keeps getting sent back, its head flags it in the weekly report so
  its brief can be improved.
