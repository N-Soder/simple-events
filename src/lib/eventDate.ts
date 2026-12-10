// The server only accepts event dates from a year ago to three years ahead
// (`server/dates.ts`, UTC, a day of slack each side). These bounds are the same
// window in the browser's own calendar, so the date picker greys out what the
// server would refuse. Keep PAST_YEARS and FUTURE_YEARS in step with the server.

const PAST_YEARS = 1;
const FUTURE_YEARS = 3;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function eventDateBounds(now: Date = new Date()): { min: string; max: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  return { min: iso(new Date(y - PAST_YEARS, m, d)), max: iso(new Date(y + FUTURE_YEARS, m, d)) };
}

/** A friendly message when the date is outside the window, otherwise null. */
export function eventDateProblem(value: string, now?: Date): string | null {
  if (!value) return null;
  const { min, max } = eventDateBounds(now);
  if (value < min) return "Pick a date within the last year or the next 3 years.";
  if (value > max) return "Pick a date within the next 3 years.";
  return null;
}

/**
 * An event date ("YYYY-MM-DD") as the reader's locale writes it in full, such
 * as "Wednesday 30 December 2026" in Australia or Britain and "Wednesday,
 * December 30, 2026" in the US. Every page that shows a date goes through here
 * so the same event never reads two ways.
 *
 * Older Intl data puts a comma after the weekday in en-GB ("Wednesday, 30
 * December 2026"), which British and Australian style guides drop, so English
 * day-first dates are joined without it. Anything that isn't a valid date is
 * returned unchanged rather than as "Invalid Date".
 */
export function formatEventDate(
  value: string,
  { weekday = true, locale }: { weekday?: boolean; locale?: string } = {},
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime()) || iso(date) !== value) return value;

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat(locale, {
      ...(weekday ? { weekday: "long" as const } : {}),
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return value;
  }
  const parts = formatter.formatToParts(date);
  const english = formatter.resolvedOptions().locale.toLowerCase().startsWith("en");
  const types = parts.map((part) => part.type);
  const dayFirst = types.indexOf("day") < types.indexOf("month");
  if (!english || !dayFirst) return formatter.format(date);
  return parts
    .map((part, index) => (part.type === "literal" && parts[index - 1]?.type === "weekday" ? " " : part.value))
    .join("");
}
