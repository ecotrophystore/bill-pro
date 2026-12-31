# Bill Pro: production stages, vendors, team access, Gmail, attendance

Plan written 31 Dec 2026. Nothing is built until you say OK.

## What already exists (so we build on it, not beside it)

| Area | Today | Gap |
|---|---|---|
| Team members | Settings → HR Team invites by email, sets a role and turns users on or off. Sign-in works with Google, email/password or phone OTP. | Each role has fixed access. No departments. No per-person overrides. |
| Roles | admin, hr, sales, accounts, design, production, user. Each role has a route list (`roleAccess.ts`) and Firestore rules. | Pages make their own `admin` checks. You can't see or change who can do what. |
| Vendors | Only a name, GST and phone typed into each purchase. | No vendor list, no onboarding and no approval. |
| Email | One shared SMTP account sends the monthly reconciliation mail. Stage emails are a stub. | Nobody can send from their own Gmail. |
| Attendance | Nothing. | Everything. |
| Production stages | **Two things that don't talk to each other:** the production board has 5 fixed stages, and the lead's piece-count stages have 7 defaults you can edit. | One source, so the lead page shows the board's stage. The team gets told when a stage changes. |

## Build order

### 0. Phone app as a PWA, for notifications (first, because everything below needs it)
Today Bill Pro has no app manifest, no service worker and no push notifications, so nothing can be installed on a phone. We make the website installable instead of building an APK:
- **Install:**
  - **Android (Chrome):** an **Install Bill Pro** button.
  - **iPhone:** Safari → Share → **Add to Home Screen**. A short how-to page with pictures shows the steps.
  - Either way, the person gets an app icon and a full-screen app, and it updates by itself.
- **Push notifications:** these use Firebase Cloud Messaging, which is already part of our Firebase. People get notified for a stage change, a new lead assigned to them, a leave approved, a vendor submitted, or a payment received.
  - Works on Android and on iPhone with iOS 16.4 or newer. On iPhone, notifications only work after the app is added to the Home Screen.
- **Settings:** each person chooses which notifications they want, in their profile.
- **Not doing:** no Play Store, App Store, APK or TestFlight for now. One link works for everyone.


### 1. Production stages, one source (small, first)
- Each order gets one list of production stages. It starts from a template such as "Acrylic trophy", "Wooden memento" or "Medal". The production team can add, rename, reorder or remove stages for that order.
- **Lead page → Production tab:** a stage stepper (done / now / next) above the piece counts. Moving a stage there or on the production board updates the same field. The other place then shows the change live.
- **Stage templates:** Settings → Production. The production lead edits the default stage lists.
- **Notifications:** when a stage changes, the assigned production person and the lead owner get an in-app notification. If Gmail is connected (step 4), they can get an email too.

### 2. Who can do what (access control)
- **One permission table:** module × role × level, where the levels are *none*, *view*, *edit* and *approve*. Example: Invoices for sales = view, accounts = approve.
- The admin edits the table on one screen. The Firestore rules enforce it, so it isn't only hidden buttons.
- **Per-person extras:** for example, Sathya is in sales but can also approve discounts.
- The ad-hoc `role === 'admin'` checks get replaced by one `can('invoices','approve')` helper. Every change is written to the audit log.
- **Sales sees only their own leads.** This is already true for leads; it gets extended to quotations and customers.

### 3. Team members and departments
- Add a member with a name, work email (Google sign-in) or phone, department, role, manager and joining date. The invite stays as it works today.
- Each person gets a profile page with their role and access, their Gmail connection, attendance and their open leads or tasks.
- Leaving the company is one button. It turns sign-in off, moves their open leads to someone else and keeps their history.

### 4. Each person sends email from their own Gmail
- **Connecting:** on their profile, the person clicks **Connect Gmail** and approves on Google's own screen. The only permission is *send email*; reading the inbox is not included.
- **Storage:** the Google token is encrypted and kept only on the server, in Cloud Functions. The browser never sees it.
- **Sending:** quotations, invoices and follow-ups go out from that person's Gmail, so customer replies come back to them. Every send is logged on the lead's timeline.
- **No Gmail connected:** the Send by email button tells them to connect first.
- **Needs from you:**
  - One Google Cloud setup: OAuth consent screen and client ID. You sign in; I give the exact clicks.
  - If everyone uses **@ecotrophy.in Google Workspace** emails, the app can be "Internal" and Google review isn't needed.
  - With personal @gmail.com accounts, Google shows an "unverified app" warning until we pass Google's review. Up to 100 test users can still use it before then.

### 5. Attendance
- **Check in / check out from the phone app, with location and a selfie:** the app asks for location and camera permission once. Check-in records the time, the GPS spot and a live selfie taken in the app (no gallery upload). It is accepted only within the office or factory limits you set. Outside those limits it is saved as *Outside — needs approval* and the manager decides.
  - **Privacy:** selfies are kept 90 days, then deleted. Only HR and the person can see them. Location is taken only at check-in and check-out, never tracked during the day.
- **Leave:** the person requests, the manager approves, and the person gets notified.
- **HR view:** a monthly sheet (present / absent / late / leave) per person, exportable to Excel for salary.
- **Rules:** office start time, grace minutes, half-day hours and holidays, all set in Settings → HR.

### 6. Vendors, the way large companies do it
This is modelled on how **RRD** registered EcoTrophy as their vendor in Dec 2026. Their procurement asked for 7 things before raising a PO. We ask our vendors for the same.

**Two ways to add a vendor (full onboarding is optional, not forced):**
- **Quick add:** name, phone, GSTIN (optional) and category. Enough to record purchases from small or one-off vendors right away.
- **Full onboarding:** only for vendors where we need it (regular or large suppliers). Click **Request full details** on the vendor and they get the link below. Until they finish, the vendor shows as *Basic*. After approval it becomes *Verified*.

**What the vendor gives us in full onboarding, on a secure one-time link:**
1. **Legal details:** legal name *exactly as on the GST / incorporation certificate*, trade name, company type (Pvt Ltd / OPC / LLP / Partnership / Proprietor), address, contact person, phone, email.
2. **Company registration certificate:** certificate of incorporation, or partnership deed / shop licence for small vendors.
3. **PAN:** number plus a photo.
4. **GST:** GSTIN plus the GST certificate. The 15-character format and state code are checked, and the GSTIN must contain the PAN.
5. **MSME / Udyam certificate**, if they have one. It matters for the 45-day payment rule.
6. **Bank details plus a cancelled cheque:** account name, number, IFSC. The vendor types these; our staff never do. The account name must match the legal name.
7. **Our agreements, signed in the form:** NDA / confidentiality, code of conduct (ethics: no bribes, no child labour, quality), and our payment and delivery terms. They sign with a typed name and a tick; we record the time and IP address and keep a PDF copy.

**What happens after:**
- **Checks:** the app flags a missing document, a GSTIN that doesn't contain the PAN, or a legal name that doesn't match across GST, PAN, cheque and certificate. That last mismatch is exactly what held up RRD's registration of us for 10 days (Pvt Ltd vs OPC Pvt Ltd).
- **Approval:** accounts reviews and approves or sends it back with a reason. The vendor fixes it on the same link.
- **Vendor code and status:** each approved vendor gets a vendor code (V-0001…) and a status: *Invited → Submitted → Approved / Sent back → Blocked*.
- **Purchases:** Basic and Verified vendors both appear in purchases and expenses, marked by status; Blocked vendors don't. The GST and bank details on a purchase come from the vendor record, not retyped.
- **Expiry:** documents with an expiry date (MSME, licences) remind accounts 30 days before.
- **Existing vendors:** names already typed in purchases are listed for merging. Each one gets an onboarding link, so the old ones also end up with full details.

## How I'll build and test it
- **Skills already installed here:**
  - **interface-design** and **impeccable** for every screen.
  - **break-ui** with worst-case data on each new screen.
  - **web-design-guidelines** for accessibility.
  - **security-review** on access rules, Gmail tokens and the vendor link.
  - **code-review** before each push.
  - **webapp-testing** for click-through tests.
- **Separate agents per module:** while one module is being built, others review and test it. Each module ships only after typecheck, unit tests, a rules test in the Firestore emulator (access control is the risky part), a visual check on desktop and mobile, and a code review.
- **Testing data:** cash memos and TEST-named leads/vendors only, never invoices.
- **Releases:** one module at a time, each pushed and deployed only when you say so.
- **Skills from GitHub:** I won't download and run third-party skills from GitHub on my own. If there's a specific repo you trust and want, name it and I'll read it first and show you what it does.

## Decisions I need from you
1. Do team members use **@ecotrophy.in Workspace** emails or personal **@gmail.com**? This decides the Gmail review step.
2. For vendor agreements, should I write first drafts of the NDA and code of conduct (you or your CA review), or will you give us your own documents?
3. Is the build order above right: phone app (PWA) → production stages → access → team → Gmail → attendance → vendors?
