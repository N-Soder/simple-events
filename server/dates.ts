// Event date and time validation. Everything is UTC and the window is
// deliberately a day wider on each side so a host in any timezone can pick
// "today" or the last day of the window without being told no.
//
// Why validate at all: SQLite's date() is NULL for a month or day that is out of
// range ('2026-99-99'), so the retention worker has to compare such a row as text,
// and only removes it once it reads as long past. A day from 29 to 31 that the month
// lacks is rolled over instead ('2026-02-31' is 2026-03-03), so the row expires on
// a date the host never picked. A shape check (`\d{4}-\d{2}-\d{2}`) is not enough.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const PAST_YEARS = 1;
export const FUTURE_YEARS = 3;

/** Milliseconds for a real calendar date, or null for 2026-02-31 and friends. */
export function parseCalendarDate(value: string): number | null {
  const match = DATE_RE.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(year, month - 1, day);
  const back = new Date(ms);
  // Date.UTC rolls 02-31 over to March, so a round trip catches it. Years
  // 0000-0099 also map to 1900+, which the same check rejects.
  if (back.getUTCFullYear() !== year || back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day) return null;
  return ms;
}

export function dateWindow(now: Date = new Date()): { min: string; max: string } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return {
    min: iso(Date.UTC(y - PAST_YEARS, m, d - 1)),
    max: iso(Date.UTC(y + FUTURE_YEARS, m, d + 1)),
  };
}

/**
 * Returns an error message for a bad event date, or null when it is fine. A
 * date equal to `stored` is always accepted so a host whose event has drifted
 * outside the window (or was saved before this check) can still edit the rest.
 */
export function checkEventDate(value: string, stored?: string | null, now?: Date): string | null {
  if (stored !== undefined && stored !== null && value === stored) return null;
  if (!DATE_RE.test(value)) return "event_date must be in YYYY-MM-DD format";
  if (parseCalendarDate(value) === null) return "event_date must be a real calendar date";
  const { min, max } = dateWindow(now);
  if (value < min) return "event_date can be at most a year in the past";
  if (value > max) return `event_date can be at most ${FUTURE_YEARS} years from now`;
  return null;
}

/** Returns an error message for a bad HH:MM time, or null. Equal-to-stored is accepted. */
export function checkEventTime(field: string, value: string, stored?: string | null): string | null {
  if (stored !== undefined && stored !== null && value === stored) return null;
  if (!TIME_RE.test(value)) return `${field} must be a real time in HH:MM format (00:00 to 23:59)`;
  return null;
}
