# Meeting Agent: plan to discuss

*Drafted 2026-12-19 from your voice note. Nothing built yet. This is for us to talk through.*

## What you asked for

1. **Knows the meetings:** daily meetings and weekly meetings, who attends, and when.
2. **Half an hour before:** emails everyone to get ready, and says which reports each person must bring.
3. **During the meeting:** listens, records, and takes notes.
4. **After the meeting:** writes the minutes and emails the right people.
5. **Replies:** reads every reply that comes back, analyses it, and tells you what matters.

## Ideas to add

**Before the meeting**
- **Agenda from Bill Pro data:** it builds the agenda itself, from:
  - leads stuck in a stage,
  - overdue payments,
  - quotations waiting for an answer,
  - production delays,
  - expenses over budget,
  - last meeting's unfinished action items.
- **Report pack attached:** the sales, collections, production and expense numbers are put together automatically and sent with the 30-minute reminder, so nobody has to prepare slides.
- **Personal prep list:** each person gets only their own part, for example "Ravi: update on the 3 overdue invoices".
- **Late-join note:** anyone who hasn't joined 5 minutes after the start gets a nudge.

**During the meeting**
- **Live notes in Tamil, English and Tanglish:** each part is marked as a decision, an action item, a risk or a question.
- **"Hey Bill Pro" in the meeting:** someone asks "what's our collection this week?" and it answers from live data.
- **Action items as they're said:** "Priya will call the customer tomorrow" becomes a task with an owner and a due date.

**After the meeting**
- **Minutes in a standard format:** decisions, action items (who, what, by when), open questions, and the next meeting date.
- **Tasks go into Bill Pro:** action items become follow-ups or tasks on the right lead, invoice or vendor, not just an email.
- **Reminders before due dates,** and a list of who is behind.
- **Absent people** get a short summary of what they missed.
- **WhatsApp option** for staff who don't check email.

**Replies and follow-through**
- **Reply analysis:** for each reply it notes whether the person agreed, disagreed, asked a question or made a commitment. You get one daily summary, not every mail.
- **Next meeting opens** with the open items from the last one.
- **Weekly owner digest:** decisions made, risks, who is behind, and what's slipping.
- **Meeting memory:** ask Bill Pro AI "what did we decide about the vendor last week?" and it answers from past minutes.

**Safety (same rule as the agent: sending needs your OK)**
- **Approval at first:** every outgoing email waits for your Approve. Later we can let some kinds go automatically, such as the 30-minute reminder.
- **Recording consent:** an announcement at the start of every recording.
- **Who sees minutes:** only attendees and managers can open them. This ties into the access-control plan.

## How it could be built

| Part | Option |
|---|---|
| Meeting schedule | Google Calendar (daily and weekly recurring events) |
| Sending and reading mail | Gmail API from a company account; replies picked up automatically |
| Recording | Google Meet's own transcript if you use Meet, or a "Record meeting" button in Bill Pro for in-person meetings |
| Speech to text (Tamil/Tanglish) | Gemini (what we use now) or Sarvam (better for Tanglish) |
| Minutes, analysis and agenda | Claude, the same brain as Bill Pro AI |
| 30-minute reminders and due-date nudges | Scheduled Cloud Functions |

## Questions for our talk

1. Are the meetings on Google Meet, in person, on phone calls, or a mix?
2. Which email address should it send from?
3. Who attends the daily meetings and who attends the weekly ones? Which reports does each person need?
4. Should emails wait for your approval, or go automatically?
5. Should the minutes be in Tamil, English, or both?
6. Should action items go into Bill Pro tasks, Google Tasks, or only email?
