# Bill Pro design standard

The rules every screen follows. New work must meet them; old screens are moved
over as they are touched. `src/utils/designLint.test.ts` checks the
measurable rules and fails when a file gets worse.

## Who it is for

A small trophy workshop team in Tamil Nadu: sales on WhatsApp all day, a
production floor, accounts closing bills, HR on attendance. Most use a phone
more than a laptop. They open Bill Pro between customers, so every screen must
answer "what do I do next?" at a glance, work one-handed on a phone, and never
lose what they typed.

Feel: **a calm workshop ledger**. Warm sand paper, dark ink, one deep green
for action. Quiet structure, clear numbers, no decoration.

## Colour: use the tokens, never raw colours

| Token | Use |
|---|---|
| `bg-surface` `#F3E9DD` | The page. Also input fills (inputs sit *into* the page). |
| `bg-paper` `#FBF7F1` | Cards, panels, dialogs: anything that sits above the page. |
| `bg-well` `#EDE3D6` | Sunken areas: board columns, table headers, empty states. |
| `text-ink` `#1F2E2D` | Main text, numbers, titles. |
| `text-secondary` `#607C7B` | Labels, help text, metadata. |
| `bg-primary` / `text-primary` `#006766` | The one main action, links, selected state. |
| `primary-dark` `#004D40` | Hover/pressed primary, headings where green is wanted. |
| `text-error` / `bg-error` | Errors, destructive actions, money at risk. |
| `success`, `warning` | Status only (paid, late). Never decoration. |
| `tertiary` `#894C2D` | Rare warm accent (e.g. an overdue chip). |

- No `gray-*`, `slate-*`, `blue-*`, `purple-*`, `green-*` and so on, and no
  `[#hex]` in classes. If a colour is missing, add a token in
  `tailwind.config.js` with a reason.
- Colour means something: status, action, or who it belongs to. If it means
  nothing, it is grey (`secondary`) or removed.
- One primary (filled green) button per view.
- No gradients, no `dark:` styles (Bill Pro has one light theme).

## Depth: flat cards, one strategy

- Cards and panels: `rounded-card bg-paper shadow-card`. Hover lift (clickable
  cards only): `hover:shadow-card-hover`.
- Side panels and drawers: `shadow-panel`.
- Inputs: `rounded-input bg-surface`, no border; the focus ring is
  `focus-visible:ring-2 ring-primary/40`.
- The old "neo" raised/pressed shadows (`shadow-neo-*`, `.neo-card`,
  `.neo-btn`) are **retired**: don't add new ones, and replace them on
  screens you touch. Don't use `shadow-sm`…`shadow-2xl` either.

## Shape

| Token | Use |
|---|---|
| `rounded-input` 8px | Inputs, small chips, table cells with fills |
| `rounded-card` 16px | Cards, dialogs, panels |
| `rounded-btn` 24px | Buttons (pill) |
| `rounded-full` | Avatars, dots, count badges |

No `rounded-md/lg/xl/2xl/3xl`. Nested boxes: the inner radius is smaller than
the outer one.

## Type: Manrope, one scale

| Step | Class | Use |
|---|---|---|
| Caption | `text-xs` (12) | Metadata, table headers, chip text |
| Body | `text-sm` (14) | Default UI text, inputs, buttons |
| Lead | `text-base` (16) | Card titles, important lines |
| Title | `text-lg` / `text-xl` | Page and dialog titles |
| Figure | `text-2xl`+ `font-bold tabular-nums` | The one number a screen is about |

- Hierarchy comes from weight and colour first: value `font-semibold
  text-ink`, label `font-medium text-secondary`, meta `text-secondary`.
- Weights: 400, 500, 600, 700. No `font-black` / `font-extrabold`.
- No `text-[11px]`-style sizes. The only allowed exception is
  `text-[11px]` for dense table/field labels, and only in tables.
- All money, counts and dates that change or line up: `tabular-nums`.
- Money: `₹` + `toLocaleString('en-IN')` (₹1,23,456). Dates: 1 Jan 2027.
- `uppercase tracking-wide` only for tiny section labels, at most one per card.

## Spacing and layout

- 4px grid only (Tailwind steps 1, 2, 3, 4, 6, 8…). Card padding: `p-4` on
  phone, `p-5`/`p-6` on desktop. Gap between cards: `gap-3`/`gap-4`.
- Each page: a title line (title + one primary action on the right), then
  filters, then content. The thing the page is about comes first.
- Phone first: every screen works at 360px wide. Tables scroll sideways with
  the first column sticky, or turn into cards. Nothing sits under the floating
  "Ask Bill Pro" button (leave `pb-24` at the end of long pages).

## Controls

- Real elements: `<button>` for actions, `<a>`/`<Link>` for navigation,
  `<label>` around every input. No clickable `div`/`span`/`tr`.
- Touch targets at least 40×40px (`h-10` buttons on phone, `h-9` allowed on
  desktop-only toolbars).
- Icon-only buttons need `aria-label`.
- Buttons: primary `bg-primary text-white`, secondary `bg-surface text-ink`,
  quiet `text-secondary hover:text-ink`, danger `bg-error text-white` (only in
  a confirm step). All `rounded-btn font-semibold`, pressed
  `active:scale-[0.97]`, disabled `disabled:opacity-40`.
- Every button that saves shows progress (spinner, disabled) and cannot be
  pressed twice.

## Feedback: no browser popups

- **Never `alert()`, `confirm()` or `prompt()`.** They block the page, look
  broken on phones and can't be styled.
- Results: `notify.success / notify.error / notify.info` from
  `src/lib/notify.ts` (toasts). Errors say what happened and what to do:
  "Couldn't save the invoice. Check the internet and try again."
- Questions: `await askConfirm({ title, body, confirmLabel, danger })` from
  `src/components/ui/ConfirmHost.tsx`. Destructive confirms name the thing
  ("Delete invoice INV-102?") and use a red button.
- Inline errors beside the field for form mistakes, not toasts.

## States every screen needs

Loading (skeleton or spinner with words), empty (what it is + the first action),
error (what failed + retry), and long/odd data (long customer names, ₹0,
₹10,00,000+, 1 item vs 1,000). Test new screens with the worst realistic data.

## Motion

Only `transform` and `opacity`, under 250ms, ease-out. No `transition-all`:
name what changes (`transition-colors`, `transition-shadow`,
`transition-transform`). Respect `prefers-reduced-motion`.

## Words

Plain, short, second person, the team's own words (lead, quotation, cash
memo, job, trophy). Say what happens: "Save", "Send to customer", not
"Submit". Tamil/English mix is fine where the team speaks that way.

## Checking

- `npx tsx --test src/utils/designLint.test.ts` — fails if any file gains
  raw colours, retired shadows, popups, odd sizes or radii. When you clean a
  file, run `npx tsx scripts/designBaseline.ts` to lower its baseline.
- For new screens: look at them at 360px and desktop, with real and worst-case
  data, before calling them done.
