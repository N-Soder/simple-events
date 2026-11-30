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
