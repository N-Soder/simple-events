// Per-IP abuse limits, counted in D1. They live in code because a Cloudflare WAF
// rule only covers hostnames in our own zone, and the API also answers on
// *.pages.dev.

export interface Limit {
  bucket: string;
  max: number;
  /** Must divide a UTC day evenly: the HMAC key changes at midnight UTC. */
  windowSeconds: number;
  /** What was done too often, to finish "Too many ...". */
  what: string;
}

// Many guests can share one address (a venue's wifi, a mobile carrier), so the
// RSVP limit is set for a crowd rather than a person.
export const LIMITS = {
  // Counted per event and IP, and only when the password is wrong. There is
  // deliberately no limit per event across all IPs: it would slow down an
  // attacker with many addresses, but it would also let anyone lock every guest
  // out of an event just by guessing wrong on purpose.
  verify: { bucket: "verify", max: 10, windowSeconds: 15 * 60, what: "wrong passwords from your network" },
  create: { bucket: "create", max: 20, windowSeconds: 60 * 60, what: "events created from your network" },
  upload: { bucket: "upload", max: 20, windowSeconds: 60 * 60, what: "images uploaded from your network" },
  rsvp: { bucket: "rsvp", max: 60, windowSeconds: 10 * 60, what: "replies from your network" },
  email: { bucket: "email", max: 20, windowSeconds: 24 * 60 * 60, what: "emails requested from your network" },
} satisfies Record<string, Limit>;

/**
 * How long a password check waits for a slot before giving up, between seven
 * tries in all: 1.1 s, plus up to 30% jitter. See POST /api/verify.
 */
export const VERIFY_RETRY_MS = [75, 100, 150, 200, 275, 300];

export interface Slot {
  allowed: boolean;
  /** Seconds until the window ends. */
  retryAfter: number;
  /** What to tell someone who is over the limit. */
  message: string;
  /** Give the slot back, for an attempt that should not count after all. */
  refund(): Promise<void>;
}

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function parseIpv4(ip: string): number[] | null {
  const octets = IPV4_RE.exec(ip)?.slice(1).map(Number);
  return octets && octets.every((n) => n <= 255) ? octets : null;
}

/** The eight 16-bit groups of an IPv6 address, or null if it is not one. */
function parseIpv6(ip: string): number[] | null {
  let text = ip;
  // A dotted IPv4 tail (::ffff:192.0.2.1) is the last two groups.
  const tail = text.slice(text.lastIndexOf(":") + 1);
  if (tail.includes(".")) {
    const v4 = parseIpv4(tail);
    if (!v4) return null;
    text = `${text.slice(0, -tail.length)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const [head, rest = []] = halves.map((half) => (half ? half.split(":") : []));
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(missing).fill("0"), ...rest];
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

/**
 * The network a request is counted against: an IPv4 address, or the /64 of an
 * IPv6 one, since a single home or phone is usually handed a whole /64. A
 * missing or unreadable address falls into one shared "unknown" bucket, so it
 * is limited rather than let through.
 */
export function clientNetwork(ip: string | null): string {
  const text = ip?.trim() ?? "";
  const v4 = parseIpv4(text);
  if (v4) return v4.join(".");
  const v6 = parseIpv6(text);
  if (!v6) return "unknown";
  // IPv4-mapped (::ffff:0:0/96) is an IPv4 address in IPv6 notation.
  if (v6.slice(0, 5).every((g) => g === 0) && v6[5] === 0xffff) {
    return [v6[6] >> 8, v6[6] & 255, v6[7] >> 8, v6[7] & 255].join(".");
  }
  return `${v6.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;
}

const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function saltFor(db: D1Database, day: string): Promise<string> {
  const read = () => db.prepare("SELECT salt FROM rate_limit_salts WHERE day = ?").bind(day).first<string>("salt");
  const existing = await read();
  if (existing) return existing;
  // First request of the day. If several race, the first insert wins and they
  // all read that one back.
  await db.prepare("INSERT INTO rate_limit_salts (day, salt) VALUES (?, ?) ON CONFLICT (day) DO NOTHING")
    .bind(day, toHex(crypto.getRandomValues(new Uint8Array(32)))).run();
  const salt = await read();
  if (!salt) throw new Error("rate limit salt missing");
  return salt;
}

async function counterKey(salt: string, parts: Array<string | number>): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(JSON.stringify(parts)))));
}

function waitText(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? "in a minute" : `in ${minutes} minutes`;
}

// Limits are a guard, not a feature: if they break (say the migration has not
// been applied yet) the app must keep working. The log line has no address,
// event or key in it; D1 errors do not quote bound values.
function logFailure(limit: Limit, e: unknown) {
  console.error(`Rate limiter unavailable (${limit.bucket}), continuing without it:`, e instanceof Error ? e.message : "unknown error");
}

/**
 * Count one request against a limit. The check and the increment are a single
 * statement, so parallel requests cannot share the last slot, and a request over
 * the limit changes no row (D1 has a daily write budget). `scope` narrows the
 * count, e.g. to one event. `retryDelays` are waits before trying again when the
 * limit is full, for callers whose slots may be refunded shortly. Never throws.
 */
export async function takeSlot(db: D1Database, request: Request, limit: Limit, scope = "", retryDelays: number[] = []): Promise<Slot> {
  const now = Date.now();
  const windowMs = limit.windowSeconds * 1000;
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const expiresAt = windowStart / 1000 + limit.windowSeconds;
  const retryAfter = Math.max(1, Math.ceil(expiresAt - now / 1000));
  const slot: Slot = {
    allowed: true,
    retryAfter,
    message: `Too many ${limit.what}. Try again ${waitText(retryAfter)}.`,
    refund: async () => {},
  };

  try {
    const network = clientNetwork(request.headers.get("CF-Connecting-IP"));
    const salt = await saltFor(db, utcDay(windowStart));
    const key = await counterKey(salt, [limit.bucket, scope, windowStart, network]);
    const take = () => db.prepare(
      `INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2)
       ON CONFLICT (key) DO UPDATE SET count = count + 1 WHERE count < ?3`
    ).bind(key, expiresAt, limit.max).run();
    let taken = (await take()).meta.changes > 0;
    for (const delay of taken ? [] : retryDelays) {
      await new Promise((resolve) => setTimeout(resolve, delay * (1 + Math.random() * 0.3)));
      taken = (await take()).meta.changes > 0;
      if (taken) break;
    }
    if (!taken) return { ...slot, allowed: false };

    slot.refund = async () => {
      try {
        await db.prepare("UPDATE rate_limits SET count = count - 1 WHERE key = ? AND count > 0").bind(key).run();
      } catch (e) {
        logFailure(limit, e);
      }
    };
  } catch (e) {
    logFailure(limit, e);
  }
  return slot;
}

/**
 * Drop finished windows and past days' salts. Run nightly by the cleanup
 * worker. No window is longer than a day, so a counter is gone well within 48
 * hours, which is what the privacy notice says.
 */
export async function purgeRateLimits(db: D1Database): Promise<number> {
  const now = Date.now();
  const [counters] = await db.batch([
    db.prepare("DELETE FROM rate_limits WHERE expires_at <= ?").bind(Math.floor(now / 1000)),
    db.prepare("DELETE FROM rate_limit_salts WHERE day < ?").bind(utcDay(now)),
  ]);
  return counters.meta.changes;
}
