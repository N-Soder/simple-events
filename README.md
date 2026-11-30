# Simple Events

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

A lightweight web app for creating private event pages and coordinating RSVPs, no accounts required. Hosts share a link; guests RSVP by name and optionally claim items from a bring list.

## Features

**For hosts**
- Create an event with name, date, start and optional end time, location, and an optional
  Markdown description (with a live preview)
- Upload a banner image, with an optional crop. Any size photo can be picked: the
  browser resizes it to at most 1600 px wide and re-encodes it as WebP before it is
  uploaded, so a 12 MB phone photo is stored as roughly 100 KB
- Optional password protection, which can be added, changed or removed later
- Control guest list visibility: full names, count only, or hidden (bring list names and notes follow the same setting; guests always see their own notes)
- Optional bring list: define items with quantities so guests can claim what they'll bring
- Admin dashboard to view all RSVPs, manage bring list items, and delete entries
- Events are deleted 90 days after their date (see the retention worker below)
- Created events are remembered in the browser, so the admin link can be recovered from
  **Your events** if the tab is closed without saving it
- Optionally have the guest and admin links emailed to you. The address is used once
  and not stored

**For guests**
- No account needed, just enter your name
- RSVP with adult and kid counts
- Claim items from the bring list or add your own
- Edit or cancel your RSVP at any time via a personal manage link
- Add the event to a calendar: an `.ics` download or a Google Calendar link
- Optionally get a confirmation by email, with your edit link and a calendar file. The
  address is used once and not stored

## Link previews

Pasting a guest link into WhatsApp, iMessage, Slack, or similar shows that event's
own name and banner image rather than a generic Simple Events card.

Crawlers do not run JavaScript, so the metadata cannot come from React. Instead
`functions/event/[id].ts` intercepts `/event/:id` at the edge, looks the event up
in D1, and swaps the metadata block in `index.html` (delimited by the
`social-preview:start` / `social-preview:end` comments) for event-specific tags
before the HTML is served. No third-party service or image generator is involved.

Two things are deliberately left out of the preview:

- **The event description.** Descriptions are Markdown, can run long, and are
  detail a host may not want rendered into a group chat, so a fixed tagline is
  used instead.
- **Password-protected events.** These keep the generic preview. `GET /api/event`
  refuses to return a protected event's name or banner without the password, and
  an unauthenticated preview should not undercut that if a link gets forwarded.

Admin links (`/admin/:id#token=...`) are untouched and always preview generically.

## Banner images

Hosts pick whatever their camera produced, and the browser does the work before
anything is uploaded (`src/lib/bannerImage.ts`):

- The photo is scaled to fit **1600 × 1000** and re-encoded as **WebP** (JPEG on an
  engine that can't encode WebP). Downscaling happens in halving steps, because a
  single large `drawImage()` aliases fine detail. An 11 MB, 4032 × 3024 photo comes
  out around 90 KB.
- **Cropping is optional** (`BannerCropDialog`): a fixed 2:1 frame with drag, pinch,
  wheel and a zoom slider. The photo is drawn whole with the discarded part dimmed
  rather than hidden, and the stage is shaped to the source (`cropStageAspect`) so
  those margins hold picture instead of dead space. Every crop re-encodes from the
  original file, so adjusting a crop twice does not stack two generations of lossy
  encoding.
- **GIFs are uploaded untouched.** A canvas only sees a GIF's first frame, so
  re-encoding one would silently drop the animation. They answer to the server's
  size limit instead, and the crop control is hidden for them.

The server still validates type and size (`functions/api`), since none of the above
can be trusted from the client. It ignores the claimed MIME type: `POST /api/upload`
reads the leading bytes (`server/imageType.ts`), and the type they show decides the
stored extension and `Content-Type`, so a JPEG named `.png` is simply stored as a
JPEG. JPEG, PNG, GIF (87a/89a), WebP (`RIFF....WEBP`) and AVIF (an `ftyp` box naming
`avif`/`avis`) are recognised. Anything else, including SVG, a file cut short before
its signature, and HTML renamed to `.png`, gets a 415 (an empty file a 400) and nothing
is written to R2. Only the signature is checked, not that the rest of the file decodes.

## Event dates and times

`event_date` must be a real calendar date (no `2026-02-31`, no Feb 29 in a non-leap
year) between one year ago and three years ahead, with a day of slack each side for
timezones (UTC, `server/dates.ts`). `event_time` / `event_end_time` must be real
clock times (`00:00` to `23:59`). The date pickers use the same window
(`src/lib/eventDate.ts`). On `PUT /api/admin/update`, a value equal to what is
already stored is always accepted, so an old event can still have its other details
edited. Impossible dates matter because of SQLite's `date()` in the retention worker:
it is NULL when the month or day is out of range (`2026-99-99`). The worker compares
any such row left from before validation as text, so it is removed once it reads as
more than 90 days past and never while it reads as a future date. It also rolls a day the month lacks into the next one (`2026-02-31`
becomes `2026-03-03`), so that row would expire on a date nobody picked.

`MAX_UPLOAD_BYTES` in `src/lib/bannerImage.ts` and
`MAX_BANNER_BYTES` in `functions/api/[[route]].ts` are the same number on purpose.

## Optional email

Hosts and guests can each ask for one email: the host's links when an event is
created, and the guest's confirmation (edit link, `.ics` attachment, Google
Calendar link) when they reply. Both fields are optional, and both are hidden
unless the deployment is configured to send (see `GET /api/config`).

- **Addresses are not stored.** The address travels with the create or RSVP
  request, is handed to Resend, and is never written to D1. The one trace kept is
  a keyed hash in `email_sends`, used for the send caps and purged within 48 hours
  by the cleanup worker. Resend keeps its own delivery log for up to 30 days. The
  notice at `/privacy` says all of this in plain English; keep it in step with the
  code.
- **One attempt, reported honestly.** The email is sent inside the request
  (`server/email/`). The response carries `email: "sent" | "failed" | "limited"`
  and the page says which. There is no retry queue, because the links are always
  on screen as well. An event or RSVP is never lost because an email failed.
- **The event password is never emailed.** The host's email links to the plain
  guest link and says a password is needed.
- **Abuse protection.** An open email field would let anyone make this domain
  send mail to any address, so nothing is sent unless the request passes
  Cloudflare Turnstile and then reserves a slot under three 24-hour caps: 3 per
  address, 50 per event, and `EMAIL_DAILY_CAP` overall (default 80, which leaves
  headroom on Resend's free tier of 100 a day). A failed check or a full cap
  never blocks the event or RSVP: it is saved, only the email is skipped, and the
  page shows the links to copy instead. Each IP is also held to 20 emails a day
  (see "Rate limits" under Security notes). The Turnstile script is loaded only once
  someone types an address.
  The server also requires the check to name this
  site's hostname and the right action (`create` or `rsvp`); Cloudflare's
  documented always-pass test secret (`1x0000000000000000000000000000000AA`) returns
  placeholder values, so it alone skips the hostname and action comparison, for local
  development.
- **Emails are hardened against phishing.** Anyone can enter anyone's
  address, so the event name, location and guest and item names in an email are
  attacker text. Both subjects are fixed ("Your RSVP is saved", "Your event
  links"), the map link (`location_url`) is never in the guest email, its
  Google Calendar link or its `.ics` (the in-app calendar exports keep it), text
  is truncated, and a location holding `://` or `www.` is replaced with "See the
  event page". Link-like text is broken up to discourage mail clients from making it
  clickable: the text is normalised and stripped of invisible characters, then
  `://`, `@` between characters, dotted IPv4 addresses and any dot that could be in a
  domain name are bracketed (`evil[.]example`), in any script. "St.Mary's" without
  the space is bracketed too. This is best effort: mail clients each have their own
  link rules, phone numbers and street addresses may still be linked, and a reader
  can always retype an address. Each email says the details were written by the host.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 18 + TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Routing | React Router v6 |
| Data fetching | `fetch` wrappers in `src/lib/api.ts` |
| Backend | Cloudflare Pages Functions |
| Database | Cloudflare D1 (SQLite) |
| File storage | Cloudflare R2 (banner images) |
| Email (optional) | Resend, guarded by Cloudflare Turnstile |

Server code lives in three places: `functions/` (the Pages Functions: API, link
previews, banner serving), `cleanup-worker/` (the retention cron), and `server/`
(modules both of those import, such as the banner URL rules and password hashing).

## Local development

**Prerequisites:** Node.js and npm

```bash
git clone <your-git-url>
cd simple-events
npm install
npm run dev
```

The dev server runs at `http://localhost:8080`. API requests proxy to Cloudflare Workers via Vite.

Other scripts:

```bash
npm run build      # production build
npm run lint       # ESLint
npm run typecheck  # front end, plus functions/, server/ and cleanup-worker/ in strict mode
npm run test       # front-end tests, then the API tests
npm run test:api   # API tests only
```

The API tests (`test/api/`) run the real Pages Function inside workerd with a
local D1 and R2 and the migrations applied, via
`@cloudflare/vitest-pool-workers`. They cover access control, guest-visibility
redaction, passwords, rate limits, bring-list slot caps, the banner ownership rules, and optional email
(with Resend and Turnstile stubbed at `fetch`).

### Running the Pages Functions locally

`npm run dev` runs Vite alone, which does **not** execute anything in
`functions/`. Link previews, the API, and banner serving all live there, so use
the edge runtime instead:

```bash
npm run db:local   # apply migrations to the local D1 (once, and after any new migration)
npm run dev:edge   # build, then serve on http://localhost:8788 with D1 and R2 bound
```

This runs the same runtime Cloudflare does, with a local D1 under `.wrangler/`
that starts empty, so create an event through the UI to get something to test
against. `dev:edge` builds first and serves the built output, so re-run it after
changing anything in `src/`. Functions themselves are picked up without a
rebuild.

To try the email fields locally, copy `.dev.vars.example` to `.dev.vars` and add a
`RESEND_API_KEY`, and uncomment `TURNSTILE_SITE_KEY` in `wrangler.toml` with the
test key from that file. Without them the fields stay hidden.

To check a link preview, read the served HTML rather than pasting the link into
a chat app, which caches unfurls per URL:

```bash
curl -s http://localhost:8788/event/<event-id> | grep -E 'og:|twitter:|<title>'
```

An event with no password should come back with its own name in `og:title` and
its banner in `og:image`. A password-protected event is expected to keep the
generic card.

## Deployment

The app deploys to Cloudflare Pages with a D1 database and R2 bucket.

**1. Create the D1 database**

```bash
npx wrangler d1 create simple-events-db
```

Update `wrangler.toml` with the returned `database_id`.

**2. Apply the database migrations**

Migrations live in `migrations/d1/` and are tracked by Wrangler (see `migrations_dir`
in `wrangler.toml`), so applying them is idempotent: only unapplied files run.

```bash
npx wrangler d1 migrations apply simple-events-db --remote
```

**Re-run this whenever a change adds a migration, before deploying that change**,
and to the preview database too (see below). Deploying code
that references a column the database does not have yet makes the affected endpoints
fail with a generic `500 Internal error`; the real cause (`no such column`) only
appears in the Worker logs (`npx wrangler pages deployment tail`).

Applying a migration ahead of its deploy is safe when it only adds columns: the
running code selects and inserts explicit column lists and ignores anything new.
A migration that drops or renames a column (as `0005` did) is not: deploy the
code that stops using the column first, then apply the migration.

**Preview deployments have their own database and bucket.** `wrangler.toml`
binds `simple-events-preview` (D1) and `simple-events-banners-preview` (R2) under
`[env.preview]`, so a preview branch never reads or writes real events. Apply new
migrations to both:

```bash
npx wrangler d1 migrations apply simple-events-db --remote
npx wrangler d1 migrations apply simple-events-preview --remote --env preview
```

If you fork this project, create your own pair (`npx wrangler d1 create` and
`npx wrangler r2 bucket create`) and put their names and ID in that section.

Migration `0009` adds the rate limit tables. It must be applied to both, and the
cleanup worker redeployed (step 5) so the counters are purged. Until it is
applied the limits are off: the limiter logs the error and lets requests through.

**3. Create the R2 bucket** (optional, for banner images)

```bash
npx wrangler r2 bucket create simple-events-banners
```

**4. Deploy the app**

```bash
npm run build
npx wrangler pages deploy
```

**5. Deploy the retention cleanup worker**

A separate scheduled Worker (`cleanup-worker/`) deletes events 90 days after their
date, along with their RSVPs, bring list, and banner, and sweeps orphaned banner
uploads. Deploy it once; it then runs on its own cron schedule.

```bash
cd cleanup-worker && npx wrangler deploy
```

Redeploy it whenever `server/` or `cleanup-worker/` changes; CI does not deploy it.
Its `RETENTION_DAYS` must match the one in `src/lib/myEvents.ts`, which is what
hosts are told.

**6. Turn on email** (optional)

1. Verify a sending domain in [Resend](https://resend.com) and set `EMAIL_FROM` in
   `wrangler.toml` (both `[vars]` and `[env.preview.vars]`).
2. Create a Turnstile widget (Dashboard → Turnstile) for your hostnames and put its
   site key in `TURNSTILE_SITE_KEY` in the same two places.
3. Set the two secrets on the Pages project, for production and for preview:

   ```bash
   npx wrangler pages secret put RESEND_API_KEY
   npx wrangler pages secret put TURNSTILE_SECRET_KEY
   npx wrangler pages secret put RESEND_API_KEY --env preview
   npx wrangler pages secret put TURNSTILE_SECRET_KEY --env preview
   ```

4. Apply migration `0008` (step 2) and redeploy the cleanup worker (step 5), which
   purges the send-cap records.
5. Change the contact address in `src/pages/PrivacyPage.tsx` to one you read.

Leave any of the four unset and email stays off, with the fields hidden.

**7. Turn on logs and a cron alert**

Errors are only written with `console.error`, so turn on Workers Logs for both the
Pages project and `simple-events-cleanup` (Dashboard → Workers & Pages → the
project → Settings → Observability), and add a notification for failed cron
triggers on the cleanup worker. Without it, a broken cleanup fails silently.

## Security notes

- Response hardening headers (CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`)
  are served from `public/_headers` and apply to the production Pages deployment.
- The API is same-origin and sends no CORS headers. If you ever serve the front end
  from a different origin, add an explicit `Access-Control-Allow-Origin` allow-list in
  `functions/api/[[route]].ts`.
- The **Your events** list is `localStorage` only: it stores each event's admin token in
  the creating browser, where anyone using that browser can read it. Markdown descriptions
  are rendered without raw HTML, so an event's content cannot run script to reach it. It is a
  convenience, not a backup: clearing site data removes it, and Safari evicts local storage
  after roughly seven days without a visit.
- **Admin and manage links** carry their secret in the URL fragment
  (`/admin/:id#token=...`, `/event/:id#manage=...`), which browsers never send to a
  server. Reads send it in a header (`X-Admin-Token` on `GET /api/admin`,
  `X-Manage-Code` on `GET /api/rsvp/manage`) and writes in the body.
  `GET /api/admin` rejects a token in the query string with a 400, and API JSON is
  `no-store`. `GET /api/rsvp/manage` still accepts `code` in the query for now, so
  that tabs left open across the deploy don't lose their saved RSVP link.
  Admin links made before this change (`/admin/:id?token=...`) still work: the page
  moves the token to the fragment as soon as it loads. Opening one does send the
  token in that first page request, so replace old bookmarks with the new link.
- **Event passwords** are hashed with PBKDF2-SHA256 through WebCrypto
  (`server/password.ts`). The password is only ever sent to `POST /api/verify`,
  which returns an access token; every later request carries the token (in the
  `X-Event-Access` header or an `access_token` field), which costs one HMAC to
  check. That keeps protected events inside the Workers free plan's CPU budget,
  where bcrypt was ten times over it. The token is keyed on the stored hash, so
  changing or removing the password invalidates every token issued before.
  Events created before this change hold bcrypt hashes; each is upgraded to
  PBKDF2 the first time a guest enters the correct password.
  A new password needs at least 6 characters; events with a shorter one from
  before that rule keep working.
- **PBKDF2 stays at 30,000 iterations** because hashing has to fit the Workers free
  plan's CPU budget (10 ms per request). That is far below current guidance for
  account passwords. The rate limit below is what slows guessing through the API;
  the iteration count only matters to someone who already has a copy of the
  database, which holds the event itself unencrypted. A password reused from
  elsewhere would be the thing at risk, so hosts should pick one just for the event.
- **Guest access tokens do not expire**, and everyone who unlocks an event gets the
  same one. Removing a guest's RSVP does not revoke their access. To do that, change
  the event password and send the new one to the people who should have it.
- **Banner URLs** are only accepted in the exact form `POST /api/upload`
  returns, or as a bundled preset, and an upload is only deleted from R2 once no
  other event references it (`server/banners.ts`). Upload URLs are public, so
  without that check one host could delete another's banner by adopting its URL.
- **Rate limits** are enforced in code (`server/rateLimit.ts`), so they cover the
  `*.pages.dev` address as well as a custom domain. All are fixed windows, counted in
  D1. Over the limit is a `429` with `Retry-After`, except for email, where only the
  email is skipped.

  | Limit | Per | Allowed |
  |---|---|---|
  | Wrong passwords (`POST /api/verify`) | event and IP | 10 per 15 minutes |
  | Events created | IP | 20 per hour |
  | Banner uploads | IP | 20 per hour |
  | RSVPs | IP | 60 per 10 minutes |
  | Emails requested | IP | 20 per day (UTC) |

  - IP addresses are never stored. The counter key is an HMAC of the limit and the
    address (the /64, for IPv6) under a random salt that changes daily. The nightly
    cleanup deletes finished counters and old salts.
  - Guests on the same wifi share a count, which is why the RSVP limit is generous.
    Ten wrong passwords from one venue block the rest of that venue from *unlocking*
    the event until the window ends; guests who already have access are unaffected.
  - A password check holds one of the ten slots while it runs and gives it back if the
    password was right. Wrong guesses plus checks in progress therefore never exceed
    ten, even in parallel. A check that finds no slot free tries again for a little
    over a second before the `429`, so a group unlocking together normally gets
    through. A very large group at the same instant, or one on a network that has
    already used most of its wrong guesses, can still see a `429`.
  - There is no limit per event across all IPs, because anyone could use it to lock
    the guests out. Someone with many addresses can therefore keep guessing, so these
    limits are no substitute for a hard-to-guess password and a private link.
  - If the limiter itself fails, requests are let through and the error is logged.
  - The cleanup worker is only bound to the production database. Clear
    `rate_limits` and `rate_limit_salts` in the preview database by hand if you use
    it for anything real.

  Blocked requests still cost a Function invocation and a few D1 reads. With a custom
  domain, a [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/)
  (Security → WAF → Rate limiting rules) can stop a flood before it gets that far.
  The free plan allows one, counted per IP over 10 seconds:

  ```
  (http.request.method eq "POST" and http.request.uri.path in {"/api/verify" "/api/rsvp" "/api/upload" "/api/create"})
  ```

  with a limit of around 10 requests per 10 seconds, action Block. It does not apply
  to the `*.pages.dev` address.
- **Optional email** never stores an address, never emails an event password, and
  never logs addresses, tokens or Resend's response bodies. User-supplied text is
  escaped in the HTML part and collapsed to one line in the subject. See
  "Optional email" above for the bot check and send caps. The CSP in
  `public/_headers` allows `challenges.cloudflare.com` for the Turnstile script
  and frame, and nothing else third party runs script.

## Environment variables

| Variable | Description |
|---|---|
| `R2_PUBLIC_URL` | Optional. Public base URL for the R2 bucket (e.g. `https://pub-xxx.r2.dev`), set as a Pages environment variable (Settings → Variables), not a build variable: only the API reads it. If omitted, banners are served through the `/banners/[filename]` Pages Function. Uploaded banner URLs are validated against it, so changing it later means new uploads use the new base while existing events keep working until their banner is replaced. |
| `EMAIL_FROM` | Optional. The From header for emails, e.g. `Simple Events <events@updates.example.com>`, on a domain verified in Resend. Set in `wrangler.toml`. |
| `RESEND_API_KEY` | Optional secret. Resend API key. Also keys the send-cap hashes, so rotating it resets the caps. |
| `TURNSTILE_SITE_KEY` | Optional. Public Turnstile widget key. Set in `wrangler.toml`. |
| `TURNSTILE_SECRET_KEY` | Optional secret. Turnstile secret for server-side verification. |
| `EMAIL_DAILY_CAP` | Optional. Overall emails per 24 hours. Defaults to 80. |

Email is on only when `EMAIL_FROM`, `RESEND_API_KEY`, `TURNSTILE_SITE_KEY` and
`TURNSTILE_SECRET_KEY` are all set.

## License

Simple Events is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.
See the [`LICENSE`](./LICENSE) file for the full text, or read it online at
[gnu.org/licenses/agpl-3.0](https://www.gnu.org/licenses/agpl-3.0.en.html).

```
SPDX-License-Identifier: AGPL-3.0-only
```

In plain terms: you're free to view, modify, and self-host this code. The AGPL's key
condition is that if you run a modified version as a network service, you must make your
modified source code available to its users under the same license.

Copyright © 2026 Nick Söderholm
