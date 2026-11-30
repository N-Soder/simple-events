// Shared by the API tests. Dates are relative to now so fixtures do not drift
// out of the accepted window (a year back to three years ahead) as time passes.

export function isoDate(offsetDays: number, from: Date = new Date()): string {
  return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + offsetDays)).toISOString().slice(0, 10);
}

/** A comfortable, always-valid event date: about a year from now. */
export const futureDate = (extraDays = 0) => isoDate(365 + extraDays);

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

const pad = (n: number) => new Array<number>(n).fill(0);

/** Minimal byte prefixes that carry each format's real signature. */
export const SAMPLE_IMAGES = {
  "image/jpeg": bytes([0xff, 0xd8, 0xff, 0xe0], pad(12)),
  "image/png": bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], pad(16)),
  "image/gif": bytes("GIF89a", pad(10)),
  "image/webp": bytes("RIFF", [0, 0, 0, 0], "WEBP", "VP8 ", pad(8)),
  "image/avif": bytes([0, 0, 0, 24], "ftyp", "avif", pad(4), "mif1", "avif"),
} as const;

/** "Saturday 1 June 2030", the way the emails print a date. */
export function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })} ${part({ month: "long" })} ${part({ year: "numeric" })}`;
}

export const GIF87A = bytes("GIF87a", pad(10));
/** avif only as a compatible brand (major brand is mif1). */
export const AVIF_COMPATIBLE = bytes([0, 0, 0, 20], "ftyp", "mif1", pad(4), "avis");
/** The word avif sits after the declared 16-byte ftyp box, so it does not count. */
export const AVIF_OUTSIDE_BOX = bytes([0, 0, 0, 16], "ftyp", "mif1", pad(4), "avif", pad(4));
