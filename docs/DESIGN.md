# Simple Events UI/UX design guide

Reference for anyone (human or agent) making visual or interaction changes here.
It records what the product *is*, the conventions already in the codebase, and
the decisions behind them, so future work extends the design instead of
re-litigating it.

Where this guide and the code disagree, the code is the bug. Fix the code.

---

## 1. What the product is

A host creates a private event page, shares one link, and collects RSVPs and a
bring list. **Nobody has an account**, not the host and not the guests.

Four consequences that should drive every design decision:

- **No accounts means no recovery.** A host who loses their admin link loses
  the event. Anything implying otherwise is a lie. `src/lib/myEvents.ts`
  carries this rule in a comment: local storage is *"a convenience, not a
  backup"*, and the UI must say **"on this device"** and never imply the links
  are recoverable any other way. Honour that phrasing.
- **The link is the product.** Sharing, copying, and previewing a link deserve
  more design attention than settings do.
- **Guests are strangers to the system.** A guest arrives cold, from a message,
  often on a phone. Guest-facing screens must explain themselves with no prior
  context and no onboarding.
- **Occasions, not admin.** This is a birthday dinner, not a project tracker.
  Warm and plain beats clever, and beats corporate.

---

## 2. Foundations

### Colour

All colour lives as HSL custom properties in `src/index.css` and is consumed
through Tailwind semantic names. **Never hardcode a hex in a component**. Use
`bg-background`, `text-muted-foreground`, `border-border`, `text-primary`.

| Token | Light | Role |
| --- | --- | --- |
| `background` | `40 10% 99%` | Near-white neutral page base |
| `foreground` | `220 20% 14%` | Near-black ink, slightly blue |
| `primary` | `150 45% 34%` | Brand green. Actions and affirmatives |
| `secondary` / `muted` | `40 30% 94%` / `40 20% 95%` | Warm neutral fills |
| `accent` | `30 60% 94%` | Warm highlight wash |
| `destructive` | `0 72% 51%` | Deletion and errors only |
| `border` | `40 15% 89%` | Decorative hairlines and card edges |
| `input` | `40 15% 55%` | Form-control edges, dark enough to see (3:1) |
| `muted-foreground` | `220 10% 44%` | Secondary text |

Green carries meaning: it marks the primary action, an affirmative state
(going, claimed, confirmed), and the host. It is not decoration. A page with
green in six unrelated places has lost the signal.

The app is light only, by owner decision (10 December 2026): there are no dark tokens and the page declares `color-scheme: light`.

### Type

Loaded in `src/index.css`, mapped in `tailwind.config.ts` so `font-sans` and
`font-serif` resolve to the brand stack.

- **DM Serif Display**: names and page titles only (owner decision, 10
  December 2026). **Single weight (400).**
- **DM Sans**: everything else, section headings included. Weights
  400/500/600/700.

Sizes come from five named roles, defined once in `src/index.css`. Use the
class, not a raw `text-*` size:

| Role | Class | Face, size | Used for |
| --- | --- | --- | --- |
| display | `type-display` | Serif, 36 to 56px via `clamp()` | The event name on the guest page and dashboard; the landing question |
| title | `type-title` | Serif, 28px, 36px from `sm` | The one `h1` on every other page |
| section | `type-section` | Sans 600, 18px | Every `h2` inside a page |
| body | `type-body` | Sans 400, 16px | Paragraphs, list rows, inputs |
| support | `type-support` | Sans 400, 14px | Help text, metadata, secondary rows |

Two rules that follow:

1. **Never put `font-bold` or `font-semibold` on serif text.** There is no bold
   cut, so the browser synthesises one: smeared, uneven strokes. Size and
   colour create hierarchy instead.
2. **`display` is the only fluid size.** `clamp()` is what stops a long event
   name or the landing question making the page wider than a phone.

### Space, radius, motion

- **Radius:** `rounded-lg` (12px) for sections and dialogs, `rounded-md`
  (10px) for controls, `rounded-full` for badges and switches. No
  `rounded-xl` and no arbitrary radii.
- **Shadow:** none on sections. One level, for things that float: menus,
  dialogs, toasts and the sticky action bar.
- Prefer whitespace over borders and cards. A hairline `border-t` separating
  rows usually beats wrapping each row in a card.
- Motion is restrained and always motivated: entrance, feedback, or state
  change, never ornament. The `rise` keyframe (`tailwind.config.ts`) staggered
  by `[animation-delay:Nms]` is the house entrance. A global
  `prefers-reduced-motion` guard in `index.css` neutralises all of it; don't
  add motion that bypasses that guard.

### Logo

`src/components/Logo.tsx`: the name set in DM Serif Display, the heading face,
with the dot of the i in brand green. That dot is the host, the same meaning
green carries everywhere else. There is no separate symbol.

- **`Logo`** is the wordmark. Size it by height (`h-7 w-auto`); never set a
  width, and never put the name beside it as text.
- **`LogoMark`** is the square companion (a serif S with the host dot, on an
  ink tile) for places with no room for the name. `public/favicon.svg` and
  `public/favicon.ico` are standalone copies of it; change all three together.
- Both are drawn as outlines, not live text, so the logo never waits on the
  webfont and the dot cannot drift off the i.
- Letters inherit `foreground`, the dot is `primary`, so both adapt to theme
  automatically.
- Below ~20px tall the dot of the wordmark starts to vanish. Use `LogoMark`
  instead.

---

## 3. Voice

Plain, warm, second person, British spelling. Say what a thing does, not how
advanced it is.

- **Sentence case everywhere**: headings, labels, buttons, card titles. Proper
  nouns keep their capitals (GitHub, Google Calendar, RSVP, Simple Events).
- **Name the consequence, not the mechanism.** "Guests won't need to type it.
  It's in the URL" beats "Embed credential in query fragment".
- **Never over-promise durability.** See the "on this device" rule in §1.
- **Never make a privacy claim the code cannot back.** The landing page briefly
  said "Nothing tracked". There is no analytics, no third-party script and no
  cookie in the app, but event names, guest names, locations and bring list
  items all sit in **plain text** in D1 (only `password_hash` is hashed), and
  Cloudflare keeps its own platform logs regardless. Prefer a specific,
  checkable fact: the copy now says events are auto-deleted 90 days after the
  event date, which matches `RETENTION_DAYS` in `cleanup-worker/src/index.ts`.
  Note that analytics can also be switched on in the Cloudflare dashboard
  without any change in this repo, so "no analytics" is not verifiable from
  code alone.
- Exclamation marks only at genuine moments of success, where the app already
  uses them ("Event created!", "RSVP submitted!", "Link copied!"). Never in
  errors, warnings or neutral notices, and never to manufacture enthusiasm.
  No "Oops!", no emoji in UI chrome.
- Buttons are verbs: *Create event*, *Copy link*, *Claim it*.
- Error toasts are titled with what failed, never "Error": *Couldn't save your
  changes*, *Couldn't add that item*. The server's message is the description.
- An ellipsis is the single character `…`, in placeholders too.

A fixed vocabulary, so one thing is never called two names:

| Use | Not |
| --- | --- |
| reply, in guest-facing text: *Send reply*, *Your reply*, *Change reply* | response; RSVP as a verb |
| RSVP, only as the noun, in host-facing text and on the landing page | re-RSVP |
| kids | children, child |
| Your events | My events |
| bring list, no hyphen, in labels read by screen readers too | bring-list |
| guest link, admin link, edit link | manage link |
| *Couldn't …* plus what failed | Error, Something went wrong (as a title) |

Dates and times go through one helper each, in the reader's locale:
`formatEventDate` in `src/lib/eventDate.ts` ("Wednesday 30 December 2026" in
Australia and Britain) and `formatTimeRange` in `src/lib/time.ts`, which
follows the reader's 12 or 24-hour preference. There is no switch to change
it.

---

## 4. Layout

- **Page shell:** `<main className="min-h-[100dvh] bg-background">` wrapping a
  centred container. Use `100dvh`, never `h-screen`: mobile browser chrome
  makes `vh` lie.
- **Two measures.** `page-reading` (672px) for the guest page, created, Your
  events, privacy and errors; `page-working` (768px) for the create form and
  the dashboard. Both carry the side gutter (16px, 24px from `sm`). The
  landing page keeps its wider frame as the deliberate exception.
- **The header matches the page.** `AppHeader` takes the same `measure`, so
  the logo lines up with the content's left edge.
- **One measure per page.** Mixing a narrow hero with a full-width section
  reads as unbalanced rather than intentionally asymmetric.
- **Each route names its tab** with `usePageTitle`: *New event · Simple
  Events*. A guest link keeps the bare event name, the same title the server
  writes into the page for link previews.
- **Mobile is the guest's default.** Every guest-facing view must be checked at
  390px before it ships.

### The landing page pattern

The landing page is not a pitch. It is the first step of the flow. It asks
*"What are you planning?"*, takes the event name inline, and hands it to
`/create?name=…`. An empty submit still opens the form rather than blocking on
validation the host hasn't seen.

Extend this idea rather than reverting to a marketing page: the fastest path to
a created event beats any amount of persuasion.

- **The question is the headline.** "What are you planning?" is the `h1` and the
  name field sits directly under it, centred. Nothing else in the first screen
  asks for input.
- **Open source is a trust signal, not the call to action.** It appears as the
  pill above the headline, the GitHub button in the header and one short
  section at the foot. Keep hosting details (Cloudflare, commands) out of the
  page; they belong in the README.
- **Optional email gets one line, below the steps,** and only when
  `useEmailConfig()` says this deployment can send. Never put an email field or
  an email claim beside the name field: it reads as a requirement.

---

## 5. Components

- **shadcn/ui in `src/components/ui/` is vendored.** Compose and pass
  `className`; don't fork a primitive to restyle it. If a variant is needed
  twice, add it to the component's `cva` config.
- **Icons: lucide-react only.** One icon set, no hand-rolled SVG paths. The
  logo is the sole exception, because a brand mark must be bespoke.
- **Forms: react-hook-form + zod.** The zod schema is the single source of
  truth for validation; don't add parallel checks in handlers.
- **Feedback: `useToast` for transient, inline text for field errors.** Never a
  browser `alert()`.
- **Loading is the shared `Skeleton`,** laid out like the page it precedes.
  Never a blank screen.

### Section

`src/components/Section.tsx` is the one surface. Don't build a card by hand.

```tsx
<Section title="Bring list" description="…" action={<Switch />}>
```

- **`plain`** (default): an `h2` in `type-section`, an optional one-line
  description, the content, and a single top rule above. No box.
- **`boxed`**: white card, 1px border, `rounded-lg`, 20px padding (24px from
  `sm`). Only for a form the person fills in or a link to copy.
- **`danger`**: boxed with a `destructive/30` border. Deleting only.
- `action` puts a control beside the heading; `collapsible` folds the body
  behind the heading.
- No section numbers and no icon chip beside the heading. Rows inside a
  section are separated by rules (`divide-y`), never by their own borders.

### Controls

- **Checkbox rows** use `ui/checkbox.tsx` inside a `label` that spans the row,
  at least 56px tall, separated by rules. Supporting text under the name
  (who is bringing it, "1 of 3") is `type-support`. A row that cannot be
  picked says so in words ("Full") at normal contrast; it is never faded.
- **Copy buttons** confirm in place: the icon becomes a tick and, with
  `showLabel`, the label reads "Copied". They do not also toast.
- **Dialogs** are inset 16px from the screen edges on a phone, `rounded-lg`,
  over a 50% black overlay, with a sans `type-section` title. The safe action
  comes first in the DOM and tab order, the destructive one last.
- **Required** fields say "(required)" in the label and carry
  `aria-required`; optional fields are not marked.
- Name fields set `autoComplete="name"` and `autoCapitalize="words"`; a lone
  password field sets `enterKeyHint="go"` and does not autofocus on touch
  (`useCoarsePointer`), where the keyboard would cover the explanation.

### The event form

Create and the dashboard render one `EventForm` (`src/components/EventForm.tsx`),
with its state in `useEventForm` and its rules in `eventFormSchema`
(`src/lib/eventForm.ts`). Don't add a field or a check to one page only: what
really differs is passed in (the email field, the saved bring list with its
claims, the stored banner, whether a password already exists).

- **Details** is the one box. **Photo** and **Bring list** are plain rows whose
  switch, named by the heading, opens a box; **Privacy** is a row that folds
  open onto a box. Labels are text only.
- Problems show under the field and focus moves to the first one. Never a
  toast for a missing field.
- **Submit row:** on a phone it is docked to the bottom edge (opaque, top
  rule, safe-area padding, the one button) and the page is padded by
  `DOCKED_SPACE` so nothing hides behind it; from `sm` it is the form's last
  row. On the dashboard it docks only while something is unsaved.
- Small text buttons (the time-zone line, "Add a link") take a 44px height
  with `min-h-11`; the `touch:` variant (`@media (pointer: coarse)`) grows
  toolbar and menu targets to 44px without changing the desktop layout.

---

## 6. Accessibility baseline

Non-negotiable, and cheaper to keep than to retrofit:

- Every input has a `<Label htmlFor>` or an `aria-label`.
- Visible focus states; never remove the ring without replacing it.
- Icon-only buttons carry an accessible name.
- Body text ≥ 14px; hit targets ≥ 44px on touch.
- Colour is never the only signal. Pair it with text or an icon.
- Decorative SVG gets `aria-hidden`; meaningful SVG gets `role="img"` and a
  label.

---

## 7. Redesign checkpoint (August 2026)

The app-wide review resolved the previous high-priority backlog:

- The create flow now leads with name and date, keeps optional settings behind
  **More options**, and keeps the primary action reachable in a sticky footer.
- Banner upload and the preset gallery share one secondary "Event photo" area,
  preserving the preset-picker work added in `47d5b1d`.
- Guest visibility is a compact select rather than three competing cards.
- The created-event handoff makes the guest link primary and treats the
  one-time admin link as private, important information.
- Headings use the available 400-weight display face; fonts load from document
  links rather than a blocking CSS import.
- Route-level lazy loading replaces the previous single JavaScript bundle.
- Shared controls now carry consistent 44px touch targets, focus treatment,
  and reduced-motion behaviour.

The December 2026 review (`docs/superpowers/specs/2026-12-10-ui-review-design.md`)
replaced the sticky footer and side rail with the docked submit bar, made the
create form and the dashboard one component, and reordered the dashboard
around sharing and replies.

Future work should be added here only after verifying it against the live UI at
320, 768, 1024, and 1440px, rather than inferred from component code alone.

---

## 8. Decision log

Why things are the way they are, so they don't get undone by accident.

| Decision | Reasoning |
| --- | --- |
| Table mark with a **filled** centre | The open ring read as a loading spinner at nav and favicon sizes. Two other logo directions were rejected for similar misreads: an outlined square with a tick read as a to-do checkbox, and a portrait card read as a phone. |
| Landing page is a name field, not a pitch | Fastest path to a created event. Three rounds of conventional marketing-page layouts were tried and rejected first. |
| Optional creation settings use progressive disclosure | Most hosts only need a name and date. Keeping photo, privacy, password and bring-list controls in one clearly labelled section preserves capability without making the default path feel like a form builder. |
| Preset banners and uploads share one event-photo area | They are two ways to make the same choice. Presenting them together avoids competing visual sections and keeps the merged preset gallery intact. |
| Headline serif, everything else sans | Existing brand pairing, retained deliberately. |
| Light only | Owner decision, 10 December 2026: no dark tokens, `color-scheme: light`. |
| Placeholder stock photography rejected | A live product is not a comp. No image beats a `picsum.photos` filler. |
| Banners are resized in the browser, not on upload | The band is 224–288 px tall, so storing a 4032 px original pays R2 for pixels nobody sees and makes guests download them on a phone. Doing it at pick time rather than at submit also means a host is never told their photo is too big after filling in the whole form. |
| Crop frame fixed at 2:1, and the copy says the edges can be trimmed | The banner band ranges from about 1.7:1 on a phone to over 5:1 on a wide desktop, so no crop is faithful everywhere. Promising WYSIWYG would be the lie; giving the host control of the *subject* is the real need. 2:1 also suits the link-preview card. |
| Banner dimensions and file size sit behind an info button | A host setting up a barbecue does not need a file size in their eyeline, and an always-visible caption made the field read like an upload tool. The detail stays reachable, because it is the only place the resize is visible to someone wondering why their photo looks softer than the original. Same instinct as `TimeZoneNote`: explain only once someone asks. The empty dropzone says nothing about sizes at all, and the wording inside the popover is deliberately light-hearted — both were owner calls, not accidents. |
| The crop shows the whole photo with the discarded part dimmed, and the frame is not resizable | Hiding the overflow, as the first version did, meant choosing a crop blind: you could not see the sky you were cutting off. Dimming instead is what iOS Photos, Instagram and X all do. Resizable corner handles were considered and rejected — the ratio is not the host's to choose, so a locked-ratio marquee is only a zoom control with worse ergonomics, and handles are a poor target for a thumb. Stage and frame stay a fixed size at every zoom level, so nothing in the layout moves; only what sits in the margins changes. |
| A GIF banner is uploaded untouched | A canvas only sees the first frame, so resizing one would quietly drop the animation that was the reason for choosing it. The crop control is hidden for GIFs for the same reason. |
| No 12/24-hour switch on the guest page | Owner decision, 10 December 2026. It existed for a browser whose locale is wrong, at the cost of a control nobody was told about (a dotted underline with a tooltip a phone never shows). The RSVP request still sends `hour12`, from `prefers12Hour()`, because the confirmation email prints the time. |
| No separate RSVP success screen | Owner decision, 10 December 2026. It was a second page that repeated the first and needed a button to get back. The "Your reply" block under the event details is the confirmation straight after sending, and the summary on every later visit, so the answer to "did I reply?" is always in the first screen. |
| One event form for Create and the dashboard | The two copies had drifted (different required markers, validation and password copy). One component, one hook and one zod schema mean a rule changes in one place; real differences are props. |
| Submit bar docked on phones, last row from `sm` | A floating translucent card hid fields behind it. A docked opaque bar with matching page padding keeps the one action in reach without covering anything. On the dashboard it appears only with unsaved changes, so its presence itself says "you have edits". |
| Dashboard order: share, replies, edit, delete | Hosts open it to send the link and see who is coming. The guest link and its copy button are in the first phone screen; totals sit once, in the Replies heading; stat tiles, the top banner and the section nav were removed as repetition. The nav was dropped at every width, not kept for `lg`: the page is short enough without it. |
| Reply actions in an overflow menu | Two unlabelled icons per row, one red, made every row look dangerous. The menu names both actions and removal still confirms. Who is bringing what is on the reply row, so the bring-list editor only shows counts. |
| Rich-text editor and zone picker load on demand | They were a 535 kB chunk loaded before the first field. The editor loads behind a same-size placeholder; the zone picker only when the time-zone line is opened. |
| Copy on the landing page is provisional | Written to fit the layout; not yet owner-approved wording. |
