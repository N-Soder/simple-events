# UI review: design doc

Date: 10 December 2026. Status: implemented (10 to 11 December 2026), with the owner decisions in §8 applied. See `docs/DESIGN.md` for the resulting rules.

The findings and the phased plan are in
[`../plans/2026-12-10-ui-review.md`](../plans/2026-12-10-ui-review.md); IDs
such as B2 and C1 refer to that file. This document describes the target: what
the app should look like and behave like once the plan is done. It extends
[`docs/DESIGN.md`](../../DESIGN.md) and does not replace it; §9 lists the
edits to make there.

## 1. Problem

Simple Events works and its copy is good. Three things keep it short of best
in class:

1. **It is not one system.** There are three card treatments, seven page
   widths, four heading styles and two headers. The dashboard, written later
   than the rest, looks like a different product from the create form it
   shares four sections with.
2. **The phone experience was fitted, not designed.** A guest on a phone, who
   is most of the audience, scrolls a full screen before reaching the reply
   form, and scrolls to the bottom to find their reply afterwards. The landing
   page is wider than the screen.
3. **A layer of decoration is doing no work.** Green uppercase eyebrows over
   headings that say the same thing, section numbers, an icon chip beside
   every title, corner gradients, stat tiles. Each is small. Together they are
   what makes the app read as generated rather than designed, and they push
   the content down on a phone.

## 2. Goals and non-goals

Goals:

- A guest on a 390 px phone sees what, when, where and how to reply without
  scrolling.
- One set of tokens and one section component, so a new screen cannot be
  built inconsistently by accident.
- Every text and control pair meets WCAG AA; every touch target is 44 px.
- Every decorative element passes the article's test: it marks a state, a
  hierarchy level or the next action, or it is removed.

Non-goals:

- New features, API or database changes.
- A rebrand. The name, logo, green and serif stay (§8 covers the one open
  question about how far the serif reaches).
- A marketing landing page. The "name field, not a pitch" decision stands.

## 3. Principles

These restate `DESIGN.md` §1 in terms that settle the findings.

1. **The event is the content; the app is the frame.** On a guest link the
   host's event name and photo are the design. App chrome gets smaller on that
   page, not larger.
2. **One thing per screen is primary.** Guest page: reply. Created page: copy
   the guest link. Dashboard: share, then read replies. Everything else on the
   screen is visibly secondary.
3. **Say it once.** A heading is not preceded by a label that paraphrases it,
   a number is not repeated in three places, a control is not followed by a
   sentence describing the control.
4. **Structure with space and type before boxes.** A box is for something
   that is separately actionable (a form, a link to copy) or separately
   dangerous (delete). A list row gets a rule, not a border.
5. **Green means go or done.** Primary action, selected, confirmed. Not
   section numbers, not labels, not icons beside headings.

## 4. System

### 4.1 Colour

Hue and character unchanged; three values move to meet contrast, and one
token is split.

| Token | Now | Proposed | Why |
| --- | --- | --- | --- |
| `--primary` | `150 45% 38%` | `150 45% 34%` | White on it goes from 4.09:1 to 4.96:1; green text on the page from 3.93:1 to 4.78:1 |
| `--ring` | `150 45% 38%` | `150 45% 34%` | Follows primary |
| `--muted-foreground` | `220 10% 46%` | `220 10% 44%` | 4.73:1 on `muted`, where it is 4.42:1 today |
| `--input` | `40 15% 89%` | `40 15% 55%` | A field edge at 3.07:1 instead of 1.27:1 |
| `--border` | `40 15% 89%` | unchanged | Rules and card edges are decorative and stay quiet |

Remove the eight unused `--sidebar-*` tokens. Dark tokens follow decision §8.2.

### 4.2 Type

Two faces, as now. A named scale replaces ad hoc sizes:

| Role | Face | Size (phone / desktop) | Used for |
| --- | --- | --- | --- |
| `display` | DM Serif Display | 36 / 56 px, `clamp` | The event name on the guest page and dashboard; the landing question |
| `title` | DM Serif Display | 28 / 36 px | The one `h1` on every other page |
| `section` | DM Sans 600 | 18 px | Every `h2` inside a page |
| `body` | DM Sans 400 | 16 px | Paragraphs, list rows, inputs |
| `support` | DM Sans 400 | 14 px | Help text, metadata, secondary rows |

Rules:

- **The serif is for names and page titles only.** Section headings, card
  headings and numbers are sans. This is the change that most reduces the
  "editorial template" feel while keeping the brand: the serif still greets
  every guest in the event name, where a display face is motivated.
- **12 px is for badges only.** Anything a person needs to read to act
  (who is bringing what, slot counts, field help) is `support` at 14 px.
- `display` uses `clamp()` so a long event name or the landing question never
  forces the page wider than the screen (A1).
- Self-hosted variable fonts, two files, `font-display: swap` (F1).

### 4.3 Space, width, shape

- **Two measures.** `reading` = `max-w-2xl` (672 px) for guest page, created,
  Your events, privacy, errors. `working` = `max-w-3xl` (768 px) for the create
  form and the dashboard. The header matches the page's measure. The landing
  page keeps its wider frame as the recorded exception.
- **Side gutter** 16 px on phones, 24 px from `sm`. Vertical rhythm between
  page sections 40 px on phones, 56 px from `sm`.
- **Radius:** `rounded-lg` (12 px) for sections and dialogs, `rounded-md`
  (10 px) for controls, `rounded-full` for badges and switches. `rounded-xl`
  and arbitrary radii go.
- **Shadow:** none on sections. One shadow level, for things that float:
  menus, dialogs, toasts and the docked action bar.

### 4.4 Surfaces: one `Section`

A single component replaces `surface-panel`, the dashboard's hand-built cards
and the guest page's overridden `Card`:

```
<Section title="Bring list" description="…" action={<Switch/>}>
```

- Default variant is **plain**: an `h2` in `section` style, optional
  one-line description, content below, separated from the previous section
  by space and a single top rule. No box.
- **`boxed`** variant: white `card` surface, 1 px `border`, `rounded-lg`,
  20 px padding (24 px from `sm`). Used only for a form the user fills in
  (reply form, each create-form group) and for a link to copy.
- **`danger`** variant: boxed with a `destructive/30` border. Delete only.
- No section numbers. No icon chip. An icon appears in a section header only
  when the section has no text title, which is never.
- Rows inside a section are separated by rules (`divide-y`), never by their
  own borders.

`ToggleSection` and `DisclosureSection` become props on the same component
(`action` and `collapsible`), keeping their current behaviour.

### 4.5 Controls

- **Buttons:** heights stay 44 px default, 48 px large. One primary button
  per screen. `sm` (40 px) is desktop-only; on touch it renders at 44 px.
- **Icon buttons:** always `Button size="icon"` at 44 px with an accessible
  name. Bare `<button class="p-1">` is not allowed (B3).
- **Text buttons** that sit inline ("Add a link", the time-zone line) get
  `min-h-11` and vertical padding so the target is 44 px while the text stays
  small.
- **Checkbox rows** are real checkboxes inside a `label` that spans the row,
  56 px minimum height (D6).
- **Labels** are text only. Field icons are removed from labels; an icon may
  sit inside a field as an affordance (the clock in a time field).
- **Required** is marked with the word "required" in the label for the two
  required fields, plus `aria-required`; optional fields are not marked.

### 4.6 Feedback

- **Toasts** confirm things that leave no trace on the page (copied, saved).
  4 s lifetime, 8 s for errors, bottom of the screen on phones above the
  action bar, so they never cover the header or the field being edited.
- **Errors** are titled with what failed, never "Error": "Couldn't save your
  changes", "Couldn't add that item". The description is the server's message.
- **Copy buttons** confirm in place (icon becomes a tick, label becomes
  "Copied") and do not also toast.
- **Validation** is inline under the field on both forms, focus moves to the
  first invalid field. The dashboard stops using a toast for missing name or
  date.
- **Loading** is the shared `Skeleton` laid out like the page it precedes.
  No blank screens.
- **Dialogs** on phones are inset 16 px, `rounded-lg`, overlay at 50% black.
  The safe action is first in the tab order; the destructive button is last.

### 4.7 Motion

- Keep: button press, switch, disclosure open, dialog and toast entrance.
- Remove: `animate-rise` on page headers (content should be there when the
  page is), global smooth scrolling (scope it to the section nav if kept),
  the arrow nudge on the landing button, `backdrop-blur` on a header that
  does not stick, and `.page-texture`.
- The reduced-motion guard stays.

### 4.8 Icons

lucide only, as now. An icon earns its place when it is the control (copy,
remove, calendar), when it marks a state (tick for done, lock for private) or
when it replaces a label in a tight row (date, time and place on the guest
page). It is removed when it sits beside a word that already says it.

## 5. Screens

### 5.1 Guest page (the priority)

Phone, first visit:

```
┌──────────────────────────────┐
│ Simple Events                │  48 px header, mark only at 320 px
├──────────────────────────────┤
│ [ banner, 2:1, max 180 px ]  │
│                              │
│ Midsommar in the garden      │  display
│                              │
│ ▫ Wed 30 December            │  one block, three rows, 14 px gap,
│ ◷ 5:00 – 10:30 pm · Perth    │  icons as row markers, no tiles
│ ⌖ 14 Jacaranda Street ↗      │
│                              │
│ [ Reply ]  [ Add to calendar ]│  primary + outline, both 44 px
├──────────────────────────────┤
│ Come hungry. We'll have the… │  host's note
│ ─────────────────────────────│
│ Can you make it?             │  boxed section: the form
│ Your name                    │
│ Adults  [− 1 +]  Kids [− 0 +]│
│ Bring something (optional)   │
│ ☐ Salad            1 of 3    │
│ ☐ Dessert          0 of 2    │
│   Something sparkling  Full  │
│ [ Send reply ]               │
│ ─────────────────────────────│
│ Who's coming · 7             │
│ Priya                2 adults│
└──────────────────────────────┘
```

- **No "You're invited" eyebrow.** The page is the invitation.
- Details are one compact block instead of three tinted tiles: saves about
  90 px and puts the reply button in the first screen even with a banner.
- **Reply** scrolls to the form and focuses the name field. It disappears
  once the form is on screen.
- The banner is capped at 180 px on phones (currently 208 px) and gets
  explicit dimensions so the title does not jump.
- Time shows in the guest's locale format. The 12/24-hour switch becomes a
  small labelled control in the calendar menu, or is dropped (§8.4).
- Bring list: real checkboxes; "1 of 3" in 14 px; a full item says "Full" at
  normal contrast and is not selectable; no list-type pill. Who is bringing
  each item sits under it in 14 px.
- **Returning guest:** the form's place is taken by "Your reply": name, head
  count, what they are bringing, with **Change** and **Can't make it** as the
  actions. It is above the note, so the answer to "did I reply?" is in the
  first screen. The first-screen button reads **Change reply**.
- After sending, stay on the event page and show the confirmation inline in
  that same "Your reply" block ("You're on the list, Sam") with the private
  edit link and calendar button. The separate success screen goes: it is a
  second page that repeats the first and needs a button to get back.

Desktop: same single column at the `reading` measure. The banner stays full
width at up to 320 px tall.

### 5.2 Landing

- Order: logo row, the question, the name field and button, the three
  reassurances, "Continue with your saved events" when there are any, the
  three steps, footer.
- Headline is `display` with `clamp`, so it fits at 320 px.
- Open source appears once above the footer (the GitHub button in the header)
  and once in the footer. The pill above the headline and the closing "Open
  source, and yours to run" section are removed: three placements made it the
  loudest message on a page whose job is the name field.
- Steps lose their 01/02/03 numerals; the three short headings read in order
  without them.
- The hero no longer stretches to fill the viewport (`flex-1`), which on a
  desktop leaves a tall empty band between the saved-events link and the
  steps.

### 5.3 Create

- Title: **New event**. The eyebrow and "Start with the plan." go; so does
  the desktop side rail, whose "What happens next" line moves under the
  submit button.
- Single column at the `working` measure, four `Section`s without numbers or
  chips: **Details** (boxed, always open), **Photo**, **Bring list** (each a
  plain row with a switch that opens a boxed body), **Privacy** (collapsible).
- Date, start and end sit on one row from `sm`, and on phones as date on its
  own row with start and end side by side.
- **Action bar:** docked to the bottom edge on phones, full width, opaque
  `background`, top rule, safe-area padding, the one button. The form has
  bottom padding equal to the bar. From `sm` it is the last row of the form.

### 5.4 Created

- One confirmation, not three: the title "Your event is ready" with a tick
  beside it. No disc, no eyebrow.
- **Guest link** is the primary block: the link, a full-width **Copy guest
  link** primary button, and on devices that support it a **Share** button
  using the system share sheet, which is how people actually send links from
  a phone. Preview is a text link.
- **Admin link** is a boxed block with a lock icon in the heading, the
  "no recovery" sentence, a **Copy admin link** outline button and **Open
  dashboard**. It is visibly second, not tinted green: green is for the
  action, and the warning is carried by the words.
- The two footnotes stay as plain 14 px lines.

### 5.5 Dashboard

Phone order:

```
Simple Events                [Guest page ↗]
Midsommar in the garden          title
Wed 30 December · 5:00–10:30 pm · 14 Jacaranda Street

Share                            boxed
  guest link         [Copy] [Share]
  Admin link (private)     [Copy]

Replies · 7 coming (5 adults, 2 kids)
  Priya              2 adults    ⋯
  Astrid L-M         2 adults, 2 kids ⋯
  Tom                1 adult     ⋯

Edit event                       the shared form from 5.3
  Details / Photo / Bring list / Privacy
  [ Save changes ]               docked bar, only while there are unsaved edits

Deleted automatically on 30 March 2027.
Delete event                     danger
```

- No "Host dashboard" label, no stat tiles, no banner at the top (it is shown
  once, in Photo). The totals live in the Replies heading, once.
- Reply rows are one line with an overflow menu (**Copy their edit link**,
  **Remove reply**), which replaces two unlabelled icons, one of them red on
  every row.
- No avatar initials: a letter in a box is decoration.
- Bring-list claims move from the edit form to **Replies** ("Tom · 1 adult ·
  bringing Salad") and to a short read-only summary there. Today a host has
  to open the bring-list editor to see who is bringing what.
- Section nav is removed on phones once the page is this short. From `lg` it
  may return as a three-item sticky list (Share, Replies, Edit) with a
  current state.
- The save bar appears only when something has changed and names what it
  does; "Guests see your changes as soon as you save" stays as its caption.

### 5.6 Your events, password, errors, privacy

- **Your events:** title only (the "Saved on this device" fact moves into the
  sentence under it, where it already half is). Each event is a row group, not
  a card: wrapped name, date, **Open dashboard** as the primary action, **Copy
  guest link** secondary, and remove in an overflow menu. The admin link is
  reachable from the dashboard, so it does not need a second copy field here.
- **Password:** no eyebrow, no autofocus on phones, `enterKeyHint="go"`.
- **Not found and load errors:** same layout for all four (icon, title,
  sentence, one button), left aligned at the `reading` measure, with the
  header. Today the admin errors are centred with a logo mark and no header.
- **Privacy:** unchanged apart from the eyebrow and the Google Fonts line.

## 6. Words

Add to `DESIGN.md` §3 as a fixed vocabulary:

| Use | Not |
| --- | --- |
| reply (noun and verb in guest-facing text: "Send reply", "Your reply", "Change reply") | response; RSVP as a verb |
| RSVP (only as the well-known noun in host-facing text and the landing page) | re-RSVP |
| kids | children, child |
| Your events | My events |
| bring list (no hyphen, including in labels read by screen readers) | bring-list |
| guest link, admin link, edit link | manage link |
| "Couldn't …" plus what failed | Error, Something went wrong (as a title) |

Other copy rules from the audit: no label above a heading that restates it;
no hint that restates its control; ellipsis is the single character `…`;
dates and times are formatted by one helper in the reader's locale.

## 7. What this removes

For review, the full list of things this design deletes: `.eyebrow` (every
use), `.page-texture`, `.surface-panel`, `animate-rise` on headers, section
numbers, header icon chips, label icons, guest avatar initials, dashboard
stat tiles, the dashboard's own header, the top-of-dashboard banner, the
list-type pill on the guest page, the landing page's open-source pill and
closing section, the RSVP success screen, the create page's side rail,
`App.css`, `NavLink.tsx`, sidebar tokens.

Nothing in that list carries information that is not stated elsewhere on the
same screen.

## 8. Owner decisions

**Decided by the owner on 10 December 2026. These override anything above
that says otherwise.**

| Question | Decision |
| --- | --- |
| Serif reach | Names and page titles only; section headings are DM Sans semibold (§4.2 as written) |
| Dark mode | **Light only.** Delete the `.dark` tokens and the `darkMode` Tailwind setting, and declare `color-scheme: light` |
| Background | **Near-white neutral**: `--background: 40 10% 99%`, with `--secondary`, `--muted` and `--accent` kept as warm neutrals re-checked for contrast against it. `.page-texture` is removed |
| 12/24-hour switch | Removed; times use the reader's locale format |
| RSVP success screen | Replaced by the inline "Your reply" confirmation (§5.1) |
| Landing open source | Pill and closing section removed; header GitHub button and footer link stay (§5.2) |
| Delivery | Three stacked draft pull requests: phases 1–2, phase 3, phases 4–5 |

The original framing of each question, for the record:

Four choices change what gets built. Each has a recommendation.

1. **How far the serif reaches.** Recommended: names and page titles only
   (§4.2). Alternative: keep it on section headings as now, which preserves
   the current character and leaves finding C6 half fixed.
2. **Dark mode.** Recommended: follow the system setting with
   `prefers-color-scheme`, since guests open links at night and the tokens
   already exist; budget half a day to check each screen. Alternative: delete
   the dark tokens and state that the app is light only.
3. **The cream background.** It is the single most recognisable part of the
   look the article describes. Recommended: keep it (it is the recorded brand
   and suits invitations) but remove the gradients on top of it and let the
   host's photo supply the colour. Alternative: move to a near-white neutral
   (`40 10% 99%`), a one-token change that can be tried in a preview.
4. **The 12/24-hour switch on the guest page.** Recommended: remove it and
   show the reader's locale format. It exists for the case where a browser's
   locale is wrong, at the cost of a control nobody is told about.

One further product question surfaced by the audit and outside this design:
there is no way to reply "can't come". A guest who cannot attend has no
action on the page, and the host cannot tell "no" from "has not seen it".

## 9. Changes to `docs/DESIGN.md` when this ships

- §2 Colour: new values and the `--input` split; the measured contrast table.
- §2 Type: the five-role scale and "serif for names and page titles only".
- §2 Space: the two measures; radius and shadow rules.
- §3 Voice: the vocabulary table from §6.
- §4 Layout: replace "max-w-2xl is the house default" with the two measures;
  update the landing pattern (one open-source placement).
- §5 Components: `Section` and its three variants; icon-button and
  checkbox-row rules; toast and dialog rules.
- §6 Accessibility: add "12 px is for badges only" and the contrast floor
  for field borders.
- New §: the article's seven checks (motivation, eyebrows, telemetry,
  leakage, copy voice, containers, iconography) as the pre-merge checklist.
- §7 and §8: record this review and the outcomes of the four decisions.

## 10. How it will be verified

- No horizontal scroll and no clipped control on any route at 320, 390, 768
  and 1440 px, checked with device emulation, not a narrowed desktop window
  (headless Chrome does not lay out below about 500 px without it).
- Guest page at 390×844: name, date, time, place and a reply action in the
  first screen, with and without a banner, first visit and return visit.
- Every interactive element at least 44×44 px on touch; no content text under
  14 px.
- All colour pairs in §4.1 at or above their thresholds.
- Create and dashboard render the same form component.
- Existing unit and API tests pass; one pass on a real iPhone and a real
  Android phone before Phase 3 merges.
