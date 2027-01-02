# Marketing team in Bill Pro: the full build

*Plan, 2 January 2027. No dates: you decide when each step runs.*

## The goal in one line

Every rupee and every hour marketing spends should show up as **leads, orders
and money received**. Bill Pro should tell you which campaign, post or season
brought which order.

What exists today: a **Marketing role** with access to leads, pipeline,
WhatsApp (view), products, customers, expenses and reports. Leads from Meta
already carry `campaign_id`, `ad_id` and `form_id`. Nothing else for
marketing is built yet.

---

## 1. What the marketing team gets (screens)

| Screen | What it does |
|---|---|
| **Marketing home** | One scorecard: leads this week by source, cost per lead, lead → order rate, money received per campaign, posts planned vs posted, reviews this month. Each number opens the list behind it. |
| **Campaigns** | Create a campaign (Meta ad, Google ad, Instagram post, school visit, expo, referral, WhatsApp broadcast). Each gets a **tracking code**: a link with UTM tags, plus a WhatsApp click-to-chat link with a short code in the first message. Enter spend, or sync it from Meta and Google. Leads that arrive with the code are tagged automatically. |
| **Content calendar** | Weekly board: idea → draft → approved → posted. Each card holds the caption (Tamil and English), the photo or reel, the channel and the campaign. Season and festival days are shown on the calendar. |
| **Season radar** | The trophy year as a calendar: school annual days and sports days, college fests, Republic and Independence Day events, corporate year-end awards, Diwali gifting, tournaments and marathons, graduation. For each season: which past customers ordered, what they ordered, and when to contact them (usually 4 to 6 weeks before). |
| **Win-back list** | Last year's schools and companies, sorted by when their event comes round again. One tap drafts a reminder for the salesperson to send. |
| **Story library** | Photos of finished trophies (taken at QC in production), with the customer's story: what it was for and who received it. Only used publicly with the customer's OK (a tick on the lead). Feeds posts, reels and the website. |
| **Reviews** | Google Business Profile reviews in one list. After delivery, the salesperson gets a ready "please review us" message to send. The star rating trend sits on Marketing home. |
| **Referrals** | Who referred whom. Each referrer's leads, orders and money. Optional thank-you rewards. |
| **Competitor watch** | Notes and links on other trophy makers: prices seen, new designs, their ads. Added by hand or by the Competitor agent. |

---

## 2. Measuring it properly (the money link)

1. **Tag every lead at the door.** Source, campaign, ad, and for
   click-to-WhatsApp ads the WhatsApp click ID (`ctwa_clid`). Leads without
   a code get "How did you hear about us?" on the lead form, asked by the
   salesperson.
2. **Follow the lead to money.** Lead → quotation → order → money received are
   already linked in Bill Pro. Marketing home adds them up per campaign, so it
   shows the real **cost per order** and **return on spend**, not just clicks.
3. **Tell Meta which leads became orders.** Send each lead's stage changes
   (new, qualified, quoted, won) back through Meta's *Conversions API for CRM*,
   using the Meta lead ID or the WhatsApp click ID. Meta then shows our ads to
   people who actually order, not just people who fill forms. The same idea
   works for Google Ads offline conversions.
4. **Weekly truth.** Every Monday Marketing home compares last week with the
   week before and with the same week last year (seasons matter in trophies).

---

## 3. Marketing agents (the digital marketing team)

All of them report to the **Marketing head agent**, whose human boss is the
marketing person (or you until one is hired). See
[agent-org-plan.md](agent-org-plan.md) for how the levels fit together (Marketing head → Revenue manager → Chief → you).

| Agent | What it does | Waits for a press before |
|---|---|---|
| **Season radar** | Watches the calendar and past orders; 6 weeks before a season, lists who to contact and drafts the messages. | Any message goes out |
| **Content planner** | Each Friday fills next week's calendar: mix of finished-work stories, how-it's-made, offers and season posts. Uses the Story library and what performed best. | Plan is approved |
| **Post writer** | Writes captions and reel scripts in our voice, Tamil and English, from a story card or a photo. | Posting |
| **Ads watcher** | Reads Meta and Google spend, cost per lead and cost per order daily. Flags ads that spend but bring no orders, and good ads that are running out of budget. | Any change to budget or ads |
| **Attribution** | Tags incoming leads with their campaign, fixes missing tags where it's obvious, and sends lead stages back to Meta. Writes the weekly "what brought money" note. | None (it only tags and reports) |
| **Reviews** | Finds delivered orders without a review request and drafts the message; summarises new reviews; drafts replies. | Sending requests or replies |
| **Win-back** | Builds the win-back list from last year's orders and hands each customer to their salesperson with a draft. | Message goes out |
| **Competitor watch** | Once a week checks the competitor list (pages we add) and notes changes. | None |
| **Marketing head** | Reads all of the above, checks their work against the rules (budget caps, brand voice, no made-up claims), keeps the marketing scorecard, and writes the weekly marketing report to the Revenue manager agent. | Escalates anything over the limits to the marketing person |

---

## 4. Rules that never change

- Nothing is **posted, sent, or spent** without a person pressing the button.
  Agents draft; people publish.
- Ad budgets: agents can only suggest. A hard daily cap, set by you, is never
  exceeded.
- Customer photos and names in public posts only with the customer's OK.
- No invented numbers in posts ("1000+ schools") unless Bill Pro's own data
  backs them.

---

## 5. Build order (steps, no dates)

1. **Lead tagging**: tracking codes on campaigns, a WhatsApp click-to-chat code,
   "how did you hear about us" on leads, and Meta campaign fields shown on the
   lead.
2. **Campaigns and spend**: campaign list, spend entry, cost per lead and per
   order.
3. **Marketing home scorecard.**
4. **Season radar and win-back list** (uses past orders already in Bill Pro).
5. **Content calendar and Story library** (photos from production QC).
6. **Reviews** (Google Business Profile link).
7. **Meta Conversions API for CRM**: lead stages back to Meta.
8. **Marketing agents**, one at a time, in this order: Attribution → Season
   radar → Win-back → Content planner + Post writer → Ads watcher → Reviews →
   Competitor watch → Marketing head.

Each step ships on its own and is useful before the next one starts.

---

## 6. Decisions for you

1. **Who is in Marketing?** A person, or you for now?
2. **Channels:** which do we use today (Instagram, Facebook, Google Ads,
   Google Business Profile, YouTube, IndiaMART, school visits, expos)?
3. **Ad spend access:** may Bill Pro read the Meta and Google ad accounts?
   (Read-only first.)
4. **Daily ad cap** the agents must never suggest going over.
5. **Brand voice:** 5 to 10 of our best past posts or messages, so the Post
   writer sounds like us.
6. **Customer consent:** add a "may we show this trophy publicly?" tick to
   orders?
