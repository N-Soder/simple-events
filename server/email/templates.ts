// The two emails Simple Events sends. Pure functions: everything they need is
// passed in, and every piece of user-supplied text is escaped on the way out.

import { buildIcs, googleCalendarUrl, icsFilename, type CalendarEvent } from "../../src/lib/ics";
import type { EmailAttachment } from "./resend";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailEvent {
  id: string;
  name: string;
  event_date: string;
  event_time: string | null;
  event_end_time: string | null;
  timezone: string | null;
  location: string | null;
  location_url: string | null;
}

// The light theme tokens from src/index.css as hex, since email clients need
// inline colours. Fonts fall back to Georgia and Helvetica where DM is absent.
const C = { bg: "#FCFAF8", card: "#FFFFFF", ink: "#1D212B", muted: "#6A7181", line: "#E7E4DF", panel: "#F5F3F0", primary: "#358C61" };
const SANS = "'DM Sans',Helvetica,Arial,sans-serif";
const SERIF = "'DM Serif Display',Georgia,'Times New Roman',serif";

// The wordmark from src/components/Logo.tsx, rebuilt from text so the email
// carries no image: nothing to block, and nothing fetched when it is opened.
// A dotless i sits under a green dot; the short line-height pulls the two
// together without the negative margins Gmail strips. Outlook's Word engine
// can't stack them, so it gets the plain name.
const WORDMARK_STYLE = `font-family:${SERIF};font-size:24px;line-height:1;color:${C.ink};white-space:nowrap;`;
const WORDMARK = `<!--[if mso]><span style="${WORDMARK_STYLE}">Simple Events</span><![endif]--><!--[if !mso]><!--><span role="img" aria-label="Simple Events" style="${WORDMARK_STYLE}">S<span style="display:inline-block;text-align:center;"><span style="display:block;width:5px;height:5px;margin:0 auto;border-radius:50%;background:${C.primary};line-height:0;font-size:0;"></span><span style="display:block;line-height:.38em;">&#305;</span></span>mple Events</span><!--<![endif]-->`;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Collapse line breaks and control characters into single spaces. */
const oneLine = (value: string) => value.replace(/[\p{Cc}\s]+/gu, " ").trim();

// Anyone can enter anyone's address, so every piece of event text in an email
// (name, location, guest and item names) is written by a possible attacker.
// These helpers keep it short and stop mail clients turning it into links.
const MAX_NAME = 80;
const MAX_LOCATION = 100;
const MAX_GUEST = 40;
const MAX_ITEM = 40;
const MAX_ITEMS = 10;
const NO_LINK_LOCATION = "See the event page";

// Compatibility forms that can't be part of a domain name (IDNA disallows them)
// and read badly once expanded: "½" to "1⁄2", "…" to "...", "´" to " ́".
const KEEP_FORM = /[\s⁄]|\.\./u;
// Characters that show as nothing, so "evil<soft hyphen>.com" is still a link.
// Emoji are the exception: the variation selector after one and the joiner
// between two are kept, as neither can sit between a dot and the letter after it.
// Elsewhere joins are dropped, so a few Indic and Persian words lose a ligature.
const INVISIBLE = /((?<=\p{Extended_Pictographic})️|(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}️])‍(?=\p{Extended_Pictographic}))|[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** The characters a reader (or a link detector) would end up with, on one line. */
function plain(value: string): string {
  const text = value
    .replace(/[^\p{ASCII}]/gu, (char) => {
      const form = char.normalize("NFKC");
      return KEEP_FORM.test(form) ? char : form;
    })
    .replace(INVISIBLE, "$1")
    .normalize("NFC");
  return oneLine(text);
}

// A dot that could be inside a domain name: something other than a space before
// it and a letter or mark after it, whatever the script. NFKC has already folded
// "．" and "｡" into "." and "。", which browsers treat alike. A lone ASCII letter
// after the dot ("7 p.m.", "U.S.") is left, since no top-level domain is that
// short. After "www." or "ftp." any character will do. Every lookaround has a
// fixed length, so this and the rules below are linear.
const DOMAIN_DOT = /(?<=\S)[.。](?=[\p{L}\p{M}])(?![A-Za-z](?![\p{L}\p{M}\p{N}_-]))|(?<=www|ftp)[.。](?=\S)/giu;
/** Four or more dotted numbers: 192.168.0.1, but not 3.5 or 24.12.2026. */
const DOTTED_NUMBERS = /(?<!\p{Nd})\p{Nd}+(?:[.。]\p{Nd}+){3,}/gu;
/** Text that is plainly a web address rather than a place. */
const WEB_ADDRESS = /:\/\/|(?<![\p{L}\p{N}])www[.。]\S/iu;

function truncate(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

/**
 * Break up link-like tokens so they stay readable but are not clickable:
 * "http://evil.example" becomes "http[://]evil[.]example". Expects plain() text.
 */
function defuse(value: string): string {
  return value
    .replace(/:\/\//g, "[://]")
    .replace(/(?<=\S)@(?=\S)/g, "[at]")
    .replace(DOTTED_NUMBERS, (number) => number.replace(/[.。]/g, "[$&]"))
    .replace(DOMAIN_DOT, "[$&]");
}

/** Attacker-written text: one line, a sensible length, nothing clickable. */
const safeText = (value: string, max: number) => defuse(truncate(plain(value), max));

/** A location that is a web address is not shown: the event page has it. */
const safeLocation = (value: string) =>
  WEB_ADDRESS.test(plain(value)) ? NO_LINK_LOCATION : safeText(value, MAX_LOCATION);

const HOST_WROTE = "The event details above were written by the host, not by Simple Events. If you weren’t expecting this email, you can ignore it.";

// Names are spelled out by hand rather than through Intl, because the Workers
// runtime does not carry locale data for anything but en-US.
function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(utc.getTime())) return date;
  return `${WEEKDAYS[utc.getUTCDay()]} ${day} ${MONTHS[month - 1]} ${year}`;
}

function formatTime(time: string, hour12: boolean): string {
  const [hour, minute] = time.split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return time;
  const mm = String(minute).padStart(2, "0");
  return hour12 ? `${hour % 12 || 12}:${mm} ${hour >= 12 ? "pm" : "am"}` : `${String(hour).padStart(2, "0")}:${mm}`;
}

function formatWhen(event: EmailEvent, hour12: boolean): string {
  const date = formatDate(event.event_date);
  if (!event.event_time) return date;
  const start = formatTime(event.event_time, hour12);
  const range = event.event_end_time ? `${start} to ${formatTime(event.event_end_time, hour12)}` : start;
  return `${date}, ${range}${event.timezone ? ` (${event.timezone.replace(/_/g, " ")})` : ""}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Row { label: string; value: string; href?: string }
interface Layout {
  origin: string;
  subject: string;
  eyebrow: string;
  heading: string;
  intro: string;
  rows: Row[];
  button: { label: string; href: string };
  /** A second link, shown in full under the button. */
  secondary: { label: string; href: string };
  notes: string[];
}

function render(layout: Layout): RenderedEmail {
  const host = new URL(layout.origin).host;
  const privacy = `${layout.origin}/privacy`;
  const why = `You’re getting this because this address was entered on ${host}. It was used once and isn’t stored, so you won’t hear from us again.`;
  const e = escapeHtml;

  const rows = layout.rows.map((row) => {
    const value = row.href
      ? `<a href="${e(row.href)}" style="color:${C.primary};">${e(row.value)}</a>`
      : e(row.value);
    return `<tr><td style="padding:3px 16px 3px 0;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.muted};white-space:nowrap;vertical-align:top;">${e(row.label)}</td><td style="padding:3px 0;font-size:15px;line-height:1.5;color:${C.ink};">${value}</td></tr>`;
  }).join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${e(layout.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;">${e(layout.intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.card};border:1px solid ${C.line};border-radius:12px;">
<tr><td style="padding:28px 28px 0;">${WORDMARK}</td></tr>
<tr><td style="padding:24px 28px 0;font-family:${SANS};">
<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.primary};">${e(layout.eyebrow)}</p>
<h1 style="margin:0 0 14px;font-family:${SERIF};font-weight:400;font-size:28px;line-height:1.2;color:${C.ink};">${e(layout.heading)}</h1>
<p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:${C.ink};">${e(layout.intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.panel};border-radius:8px;"><tr><td style="padding:14px 18px;"><table role="presentation" cellpadding="0" cellspacing="0">${rows}</table></td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 12px;"><tr><td style="border-radius:8px;background:${C.primary};"><a href="${e(layout.button.href)}" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:8px;">${e(layout.button.label)}</a></td></tr></table>
<p style="margin:0 0 18px;font-size:13px;line-height:1.5;color:${C.muted};">Or paste this into your browser:<br><a href="${e(layout.button.href)}" style="color:${C.primary};word-break:break-all;">${e(layout.button.href)}</a></p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:${C.ink};"><strong>${e(layout.secondary.label)}</strong><br><a href="${e(layout.secondary.href)}" style="color:${C.primary};word-break:break-all;">${e(layout.secondary.href)}</a></p>
${layout.notes.map((note) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${C.muted};">${e(note)}</p>`).join("\n")}
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid ${C.line};font-family:${SANS};font-size:13px;line-height:1.5;color:${C.muted};">
<p style="margin:0 0 8px;">${e(why)}</p>
<p style="margin:0;"><a href="${e(privacy)}" style="color:${C.muted};">Privacy</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  const text = [
    layout.heading, "", layout.intro, "",
    ...layout.rows.map((row) => `${row.label}: ${row.value}${row.href ? ` (${row.href})` : ""}`),
    "", `${layout.button.label}:`, layout.button.href,
    "", `${layout.secondary.label}:`, layout.secondary.href,
    "", ...layout.notes,
    "", why, `Privacy: ${privacy}`, "",
  ].join("\n");

  return { subject: layout.subject, html, text };
}

/** Sent to a host who asked for their links when creating an event. */
export function renderHostLinksEmail(input: {
  origin: string;
  event: Pick<EmailEvent, "id" | "name" | "event_date">;
  adminToken: string;
  hasPassword: boolean;
}): RenderedEmail {
  const { origin, event } = input;
  const name = safeText(event.name, MAX_NAME);
  return render({
    origin,
    subject: "Your event links",
    eyebrow: "Event created",
    heading: `${name} is ready to share`,
    intro: "Here are the two links for your event. Send the guest link to the people you’re inviting, and keep the admin link to yourself.",
    rows: [
      { label: "Event", value: name },
      { label: "Date", value: formatDate(event.event_date) },
    ],
    button: { label: "Open event dashboard", href: `${origin}/admin/${event.id}#token=${encodeURIComponent(input.adminToken)}` },
    secondary: { label: "Guest link to share", href: `${origin}/event/${event.id}` },
    notes: [
      // The password is deliberately not in this email.
      ...(input.hasPassword ? ["Guests will need the password you set. It isn’t included in this email."] : []),
      "Anyone with the dashboard link can edit the event and see every reply, so don’t forward this email.",
      HOST_WROTE,
    ],
  });
}

function calendarEvent(origin: string, event: EmailEvent): CalendarEvent {
  // No description: it can be long, and a host may not want it travelling by
  // email. No location_url either: a link of the host's choosing has no place
  // in mail sent to someone who may never have heard of the event. The link
  // back to the event page carries the detail.
  return {
    ...event,
    name: safeText(event.name, MAX_NAME),
    location: event.location ? safeLocation(event.location) : null,
    location_url: null,
    url: `${origin}/event/${event.id}`,
  };
}

/** Sent to a guest who asked for a confirmation when they replied. */
export function renderRsvpEmail(input: {
  origin: string;
  event: EmailEvent;
  rsvp: { id: string; manage_code: string; guest_name: string; adults: number; kids: number };
  bringing: string[];
  hour12: boolean;
}): RenderedEmail {
  const { origin, event, rsvp } = input;
  const name = safeText(event.name, MAX_NAME);
  const guest = safeText(rsvp.guest_name, MAX_GUEST);

  const rows: Row[] = [{ label: "When", value: formatWhen(event, input.hour12) }];
  // The map link (location_url) is never shown here: see calendarEvent.
  if (event.location) rows.push({ label: "Where", value: safeLocation(event.location) });
  rows.push({ label: "Guests", value: `${plural(rsvp.adults, "adult")}${rsvp.kids > 0 ? `, ${plural(rsvp.kids, "kid")}` : ""}` });
  if (input.bringing.length > 0) {
    const items = input.bringing.slice(0, MAX_ITEMS).map((item) => safeText(item, MAX_ITEM));
    const more = input.bringing.length - items.length;
    rows.push({ label: "Bringing", value: items.join(", ") + (more > 0 ? ` and ${more} more` : "") });
  }

  return render({
    origin,
    subject: "Your RSVP is saved",
    eyebrow: "Reply saved",
    heading: `You’re going to ${name}`,
    intro: `Thanks, ${guest}. Your host has your reply.`,
    rows,
    button: { label: "View or change my RSVP", href: `${origin}/event/${event.id}#manage=${rsvp.id}.${rsvp.manage_code}` },
    secondary: { label: "Add to Google Calendar", href: googleCalendarUrl(calendarEvent(origin, event)) },
    notes: [
      "A calendar file is attached for Apple Calendar, Outlook and other apps.",
      "The RSVP link lets anyone change your reply, so keep this email to yourself.",
      HOST_WROTE,
    ],
  });
}

/** The event as a base64 .ics file, for the RSVP confirmation. */
export function rsvpCalendarAttachment(origin: string, event: EmailEvent): EmailAttachment {
  let binary = "";
  for (const byte of new TextEncoder().encode(buildIcs(calendarEvent(origin, event)))) binary += String.fromCharCode(byte);
  return { filename: icsFilename(safeText(event.name, MAX_NAME)), content: btoa(binary), content_type: "text/calendar" };
}
