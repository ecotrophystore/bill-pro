# EcoTrophy Innovations and Bill Pro: full brief for a 2027 agentic-automation review

> **How to use this file:** paste the whole file into Gemini (the most capable model available) and send it. The question to Gemini is at the end (section 10).

---

## 1. Who we are

**EcoTrophy Innovations** is an Indian trophy company, and a **storytelling trophy brand**. We don't sell a catalogue cup with a name sticker. We design each award around the story of the person, team or event it honours: the shape, the materials, the words and the moment of giving.

- **What we make:** custom trophies, mementos, plaques and awards for corporates (employee awards, sales awards, annual days), schools and colleges, sports events, and personal gifts.
- **Materials:** mostly eco-leaning ones: wood bases and acrylic tops, with assembly done in-house.
- **Machines:** one CO2 laser (cuts and engraves acrylic and wood) and one CNC wood router (bases). Our UV printer has been under repair for a year, so printing is done outside: an outside shop prints vinyl, we stick it on acrylic, then stick the acrylic on the wood.
- **Production is ours.** Design, cutting, printing, engraving, finishing, quality check and dispatch all happen under our own control, with outside vendors supplying raw material and some job work.
- **Where customers come from:** Meta ads (Facebook and Instagram lead forms), Google lead forms, WhatsApp enquiries on one business number, referrals and repeat customers.
- **How we sell:** mostly over WhatsApp, with a quotation, advance payment, design approval, production and delivery.
- **Team:** a small team with roles admin, sales, design, production, accounts and HR. There are full-time, part-time and contract staff, and some work in the field.

## 2. Bill Pro: the app we run the company on

**Bill Pro** is our own internal web app. Staff use it in the browser and install it on their phones as an app (PWA). It is not sold to anyone else.

- **Technology:** React, TypeScript and Tailwind on the front end. Firebase (Firestore database, Auth, Storage, Cloud Functions in the asia-south1 region, Hosting) on the back end.
- **WhatsApp:** a WhatsApp Web service runs on an office computer for our one business number. The official WhatsApp Cloud API is also used for template messages.
- **AI in the app today:** Google Gemini (lead parsing, document extraction, Trophy Studio, voice) and Claude (the "Bill Pro agent": a tool-using assistant that looks up data, does small edits with Undo, and asks for approval on risky ones).

## 3. Everything in the app, by menu

### Dashboard
- Today's sales, money received, pending payments, leads by stage, follow-ups due, and charts for advances and revenue.

### CRM
| Screen | What it does |
|---|---|
| **Trophy Studio (AI)** | Sales and design describe an award (occasion, story, budget, materials). AI suggests concepts, wording and a design brief that can be shared with the customer or sent on to design. |
| **Pipeline Board** | Kanban of all leads by stage: New Enquiry → FITS Qualification → Requirement → Quotation → Follow-up & Closing → Payment & Confirmation → Order in Production → Ready for Dispatch → Delivered, plus Lost / Cancelled (with the reason kept for learning). |
| **Design Pipeline** | A separate board for design jobs, e.g. Design In Process, sent for approval, approved. |
| **Production Pipeline** | A separate board for orders in the workshop. |
| **Maybe a Lead?** | A review queue: WhatsApp chats and messages that *might* be enquiries. A person accepts or rejects each one. |
| **Leads Directory** | Search and filter all leads, grouped by owner, source, stage and date. |
| **Lead page** | Everything about one lead: details, quantity, value, event date, the full WhatsApp conversation (ours and theirs), notes, stage history, follow-up date and reason, documents (quotation, invoice), the production stepper, and suggested replies. |
| **Company Intelligence** | Enriches a lead's company (size, industry, website) to judge deal size and tailor the pitch. |
| **CRM Analytics** | Conversion by stage, source, owner and time; lost reasons; speed of reply. |
| **Customer Library** | Every customer with their orders, invoices and payments. Leads become customers automatically when they order. |
| **WhatsApp Automation** | Follow-up sequences: timed WhatsApp messages for leads that haven't replied, with pause and cancel. |
| **Stage Automation** | Rules for when a lead enters a stage, e.g. send a template, assign someone, set a follow-up. |
| **Lead Intake Logs** | Raw log of every incoming lead from Meta, Google and WhatsApp, with what was extracted (name, quantity, occasion, date, budget). |
| **Audit Logs** | Who changed what, and when. |

### Sales and finance
| Screen | What it does |
|---|---|
| **Quotations** | Create from the product library. Send as a PDF on WhatsApp. Convert to a proforma, invoice or cash memo in one click. |
| **Proforma invoices** | For advance payment, convertible to an invoice. |
| **Invoices** | GST tax invoices (CGST/SGST/IGST), numbered automatically, as PDF. These are legal records: edited carefully, never used for testing. |
| **Cash memos** | Simple bills for small or cash sales. |
| **Payments Received** | Advances and balance payments against each bill (UPI, cash, bank), with receipts. |
| **Purchases** | Bills from vendors. Purchase bills can be read by AI from a photo or PDF, or entered by voice. Purchase analytics included. |
| **Vendors** | The supplier list. Onboarding is optional: we send a vendor a secure link (valid 14 days) to fill in GSTIN, PAN, bank details (checked automatically: GSTIN checksum, PAN and IFSC format) and upload documents, and to accept our agreements. Vendors can be marked blocked, which warns when someone creates a purchase from them. |
| **Expense Tracking** | Day-to-day expenses, with receipts read by AI. |
| **Reconciliation** | Match bank statement lines (uploaded as PDF or CSV) to invoices, payments and expenses. AI suggests matches; a person confirms. |

### Team
| Screen | What it does |
|---|---|
| **Attendance** | Check in and out with a selfie and location. Outside the office area it is marked "outside, pending" for a manager to approve. Leave requests too. Selfies are deleted after 90 days. |
| **Team & Roles** | Members, roles, reporting manager, extra access per person, and offboarding (closing access and handing over leads). |
| **Access table** | Admin sets which role can see and do what, module by module. |
| **My Account** | Profile, phone app install, notification choices, and **Connect Gmail** so each member sends email from their own address. |

### Library and reports
- **Product Library** (products, sizes, prices, GST rates), **Customer Library**, **Reports** (sales, GST, purchases, expenses, staff), and **Settings** (company details, numbering, templates, WhatsApp, integrations).

### Across the app
- **Bill Pro AI assistant:** chat and voice in English, Tamil and Tanglish. It can look up leads, invoices, follow-ups and summaries, do small CRM edits with Undo, prepare documents, and ask for approval before risky actions.
- **Push notifications** to phones: new lead assigned, production step changed, follow-up due, and so on.
- **Role-based visibility:** sales see only their own leads; admin and HR see more.

## 4. The main flows, end to end

### A. Enquiry to order
1. An enquiry arrives from a Meta/Google form or WhatsApp. The app creates a lead, pulls out the details with AI (quantity, occasion, date, budget), classifies the pipeline, and assigns an owner.
2. An automatic welcome message goes out on WhatsApp (a template), with a follow-up set.
3. Sales qualifies the lead (FITS: fit, intent, timing, size) and captures the requirement, using Trophy Studio for concepts.
4. Sales sends a quotation PDF on WhatsApp.
5. Follow-ups run by sequence and by the daily morning list until the customer confirms.
6. The customer pays an advance, and a proforma or invoice is created. The lead moves to Payment & Confirmation, and the customer record is created or updated.

### B. Design
7. A design job opens in the Design Pipeline. The designer makes the artwork, the customer approves it on WhatsApp, and the files go to production (a design production sheet can be printed).

### C. Production (fully in-house)
8. The order moves through production steps: cutting files ready → wooden bases cut (CNC router) → acrylic tops cut and polished (CO2 laser) → print (today: vinyl printed by an outside shop and stuck on the acrylic, while the UV printer is under repair) or laser engraving → assembly → finishing and quality check. Templates set the steps per product type.
9. Each step change notifies the right people on their phones.

### D. Dispatch and money
10. Ready for Dispatch → Delivered. The balance payment is recorded, the bank statement is reconciled, and GST reports are ready.
11. Lost deals keep their reason for learning.

### E. Buying and vendors
12. Raw material is bought from vendors. The purchase bill is read by AI, and vendor checks warn about blocked or incomplete vendors.

### F. People
13. Daily attendance with selfie and location, leave, roles and access, and each member's own Gmail for email.

## 5. Rules that any automation must keep

- **Sending and saving need a person's yes.** AI may draft a WhatsApp message, an email or a document, but a person presses Send or Save. No agent sends messages to customers, or saves financial records, on its own.
- **Invoices are sacred.** Tax invoices are legal records: no automatic edits, no test data.
- **One WhatsApp business number** for the company (deliberately kept that way).
- **Privacy:** staff data (salary, attendance selfies, location) is limited to HR and admin. India's DPDP Act applies. Gmail access is send-only.
- **Small team and tight budget:** low running cost matters. Prefer cheap models for routine work and strong models only where they pay off.
- **Language:** staff and many customers use Tamil, English and Tanglish.

## 6. What's weak today (honest list)

- Follow-up still depends on people remembering. Many leads go cold after the quotation.
- Pricing depends on the salesperson. There's no shared rate card or margin check yet.
- Production dates and capacity are not planned against workshop load, so promising delivery dates is guesswork.
- Stock of raw materials (acrylic sheets, wood, print consumables) isn't tracked against orders.
- Design approvals and revisions live in WhatsApp chats, not in a clear approval record.
- Reviews, referrals and repeat orders (annual awards) are not chased systematically.
- Management sees numbers, but not the "why" or what to do next.

## 7. What we already plan for 2027 (our own list)

- HR: work type (full-time, part-time, contract) and salary details.
- Daily peer stars (10 a day, not to yourself, giver hidden) and performer of the week, month and year.
- A playful personal dashboard for each member, plus team dashboards (sales, marketing).
- A pricing calculator for sales with margin safety.
- Materials and workshop: a bill of materials and true costing per job (material prices change over time and per project, so they are taken from the latest purchase bills, never fixed), job QR scans at each stage, a QC photo → remake loop, sheet and offcut stock, artwork pre-flight checks, consumables and machine-care reminders, and a true material spec card on quotes.
- Attendance upgrades: auto-verification, leave auto-triage, exception-only alerts, payroll sync, and separate field and fixed-site rules.
- A "company of agents" (sales, follow-up, design, production, accounts, HR, marketing, owner's briefing) that talk to each other, all within the rules in section 5.
- The goal: Bill Pro should become a **money generator**, a system that runs the company day to day and grows revenue.

## 8. Data we have to work with

Leads with their full stage history and WhatsApp conversations; quotations, proformas, invoices, cash memos and payments; customers and repeat orders; products and prices; purchases, vendors and expenses; bank statements; production steps with timestamps; attendance and team roles; lead sources and ad campaigns (Meta, Google).

## 9. Constraints on the answer

- Must run on what we have, or close to it: Firebase, Cloud Functions, WhatsApp (Cloud API plus our WhatsApp Web service), Gmail send, push notifications, and Gemini and/or Claude models.
- Suggest where a human stays in the loop, and where an agent can act alone safely.
- Keep monthly running cost realistic for a small Indian business.

---

## 10. The question for Gemini

You are an expert in AI agents, business process automation and small-manufacturing operations in India. Read everything above about EcoTrophy Innovations and our Bill Pro app.

Please answer:

1. **Agentic upgrades for 2027.** What should we add so the company runs itself systematically, with people only approving and handling exceptions? Cover sales and follow-up, pricing, design approvals, production planning and capacity, raw-material stock and purchasing, vendors, delivery, payments and collections, accounts and GST, HR and attendance, marketing and ads, customer reviews, referrals and repeat orders, and owner reporting.
2. For each idea give: **what the agent does**, **what triggers it**, **what data and tools it needs**, **what it may do alone versus what needs a person's approval** (respecting section 5), **the expected money impact** (more revenue, saved time or fewer mistakes), and **rough effort** (small, medium or large).
3. **How the agents should work together:** who hands what to whom, how they avoid stepping on each other, and how a person sees and controls everything from one place.
4. **Which model for which job:** where a cheap fast model is enough and where a top model is worth it, with a rough monthly cost for a team of about 10 people and a few hundred leads a month.
5. **The first 5 things to build**, in order, for the biggest money impact fastest.
6. **Risks** (wrong messages to customers, pricing mistakes, data privacy under India's DPDP Act, WhatsApp policy limits) and how to guard against each.
7. Anything in our current app or plan that you think is **wrong, missing or not worth doing**.

Please be specific to a storytelling trophy business with in-house production. Skip generic "use AI for X" advice.
