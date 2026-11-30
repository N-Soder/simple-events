import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import cleanupWorker from "../../cleanup-worker/src/index";
import { onRequest } from "../../functions/api/[[route]]";
import { hashPassword } from "../../server/password";
import { clientNetwork, LIMITS, purgeRateLimits, takeSlot, VERIFY_RETRY_MS } from "../../server/rateLimit";
import { futureDate } from "./helpers";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const IP = "203.0.113.7";
const OTHER_IP = "198.51.100.9";
// Five minutes into a 15-minute window, so no test straddles a boundary.
const NOW = Date.UTC(2030, 0, 15, 12, 5);
const MINUTE = 60_000;

async function send(path: string, init: { method?: string; body?: BodyInit; ip?: string | null; extraEnv?: Json } = {}) {
  const { method = "POST", body, ip = IP, extraEnv = {} } = init;
  const request = new Request(`https://events.test/api/${path}`, {
    method, body, headers: ip === null ? {} : { "CF-Connecting-IP": ip },
  });
  const response = await onRequest({ request, env: { ...env, ...extraEnv } } as unknown as Parameters<typeof onRequest>[0]);
  return { status: response.status, headers: response.headers, body: (await response.json()) as Json };
}

const post = (path: string, body: unknown, ip: string | null = IP, extraEnv: Json = {}) =>
  send(path, { body: JSON.stringify(body), ip, extraEnv });

/** Straight into the database, so a test's setup never counts against a limit. */
async function insertEvent(password?: string) {
  const id = crypto.randomUUID();
  const admin_token = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO events (id, name, event_date, admin_token, password_hash) VALUES (?, 'Picnic', '2030-06-01', ?, ?)")
    .bind(id, admin_token, password ? await hashPassword(password) : null).run();
  return { id, admin_token };
}

const guess = (event_id: string, password: string, ip: string | null = IP) => post("verify", { event_id, password }, ip);
const rows = async (table: string) => (await env.DB.prepare(`SELECT * FROM ${table}`).all<Json>()).results;
const total = async () => (await rows("rate_limits")).reduce((sum, row) => sum + row.count, 0);
const requestFrom = (ip: string) => new Request("https://events.test/", { headers: { "CF-Connecting-IP": ip } });

/** The real database, but every statement against the limiter's tables fails. */
const brokenLimiterDb = () => new Proxy(env.DB, {
  get(target, prop) {
    if (prop === "prepare") {
      return (sql: string) => target.prepare(sql.replace(/rate_limit/g, "not_migrated"));
    }
    const value = Reflect.get(target, prop);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

let clock = NOW;
beforeEach(async () => {
  clock = NOW;
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  await env.DB.batch(["rate_limits", "rate_limit_salts", "email_sends", "bring_commitments", "bring_list_items", "rsvps", "events"]
    .map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});
afterEach(() => vi.restoreAllMocks());

/** Blocked password checks still retry, but without the waiting. */
function skipRetryWaits() {
  const real = globalThis.setTimeout;
  return vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => real(fn, 0)) as typeof setTimeout);
}

describe("password guessing", () => {
  it("blocks a brute force after ten wrong guesses, even with the right password", async () => {
    skipRetryWaits();
    const { id } = await insertEvent("hunter22");
    const statuses: number[] = [];
    for (let i = 0; i < 40; i++) statuses.push((await guess(id, `wrong-${i}`)).status);
    expect(statuses).toEqual([...Array<number>(10).fill(200), ...Array<number>(30).fill(429)]);

    const blocked = await guess(id, "hunter22");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("600");
    expect(blocked.body).toEqual({ error: "Too many wrong passwords from your network. Try again in 10 minutes." });

    clock += 10 * MINUTE;
    expect((await guess(id, "hunter22")).body.valid).toBe(true);
  });

  it("does not let a parallel burst past the limit", async () => {
    const { id } = await insertEvent("hunter22");
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => guess(id, `wrong-${i}`)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(10);
    expect(results.filter((r) => r.status === 429)).toHaveLength(30);
    expect(await total()).toBe(10);
  });

  it("lets a crowd unlock at the same moment from one network", async () => {
    const { id } = await insertEvent("hunter22");
    const results = await Promise.all(Array.from({ length: 30 }, () => guess(id, "hunter22")));
    expect(results.map((r) => r.status)).toEqual(Array<number>(30).fill(200));
    expect(results.every((r) => r.body.valid)).toBe(true);
    expect(await total()).toBe(0);
  });

  it("checks at most ten wrong guesses when right ones run alongside", async () => {
    const { id } = await insertEvent("hunter22");
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => guess(id, i % 2 ? "hunter22" : `wrong-${i}`)));
    expect(results.filter((r) => r.status === 200 && !r.body.valid).length).toBeLessThanOrEqual(10);
    expect(await total()).toBe(results.filter((r) => r.status === 200 && !r.body.valid).length);
  });

  it("waits a bounded, jittered time for a slot", async () => {
    const { id } = await insertEvent("hunter22");
    for (let i = 0; i < 10; i++) await guess(id, "wrong");
    const timer = skipRetryWaits();
    expect((await guess(id, "hunter22")).status).toBe(429);
    const waits = timer.mock.calls.map(([, ms]) => ms ?? 0).filter((ms) => ms >= 75);
    expect(waits).toHaveLength(VERIFY_RETRY_MS.length);
    waits.forEach((ms, i) => {
      expect(ms).toBeGreaterThanOrEqual(VERIFY_RETRY_MS[i]);
      expect(ms).toBeLessThanOrEqual(VERIFY_RETRY_MS[i] * 1.3);
    });
  });

  it("takes a slot that is given back while it waits", async () => {
    const { id } = await insertEvent("hunter22");
    for (let i = 0; i < 9; i++) await guess(id, "wrong");
    const held = await takeSlot(env.DB, requestFrom(IP), LIMITS.verify, id);
    expect(held.allowed).toBe(true);
    const waiting = guess(id, "hunter22");
    setTimeout(() => void held.refund(), 50);
    expect((await waiting).body.valid).toBe(true);
  });

  it("does not count successes", async () => {
    skipRetryWaits();
    const { id } = await insertEvent("hunter22");
    for (let i = 0; i < 15; i++) expect((await guess(id, "hunter22")).body.valid).toBe(true);
    expect(await total()).toBe(0);

    for (let i = 0; i < 9; i++) await guess(id, "wrong");
    expect((await guess(id, "hunter22")).body.valid).toBe(true);
    expect((await guess(id, "wrong")).status).toBe(200);
    expect((await guess(id, "wrong")).status).toBe(429);
  });

  it("leaves other addresses and other events alone", async () => {
    skipRetryWaits();
    const { id } = await insertEvent("hunter22");
    const other = await insertEvent("hunter22");
    for (let i = 0; i < 11; i++) await guess(id, "wrong");
    expect((await guess(id, "hunter22")).status).toBe(429);
    expect((await guess(id, "hunter22", OTHER_IP)).body.valid).toBe(true);
    expect((await guess(other.id, "hunter22")).body.valid).toBe(true);
  });

  it("counts one IPv6 /64 as one network", async () => {
    skipRetryWaits();
    const { id } = await insertEvent("hunter22");
    for (let i = 1; i <= 10; i++) expect((await guess(id, "wrong", `2001:db8:1:2::${i}`)).status).toBe(200);
    expect((await guess(id, "wrong", "2001:db8:1:2:ffff::1")).status).toBe(429);
    expect((await guess(id, "wrong", "2001:db8:1:3::1")).status).toBe(200);
  });

  it("shares one count between requests with no address", async () => {
    skipRetryWaits();
    const { id } = await insertEvent("hunter22");
    for (let i = 0; i < 10; i++) expect((await guess(id, "wrong", null)).status).toBe(200);
    expect((await guess(id, "wrong", null)).status).toBe(429);
    expect((await guess(id, "wrong")).status).toBe(200);
  });

  it("never counts an event without a password, or an event that does not exist", async () => {
    const { id } = await insertEvent();
    for (let i = 0; i < 12; i++) {
      expect((await guess(id, "anything")).body).toEqual({ valid: true, access_token: null });
      expect((await guess("nope", "anything")).status).toBe(404);
    }
    expect(await rows("rate_limits")).toHaveLength(0);
  });
});

describe("password length", () => {
  it("needs six characters for a new password, on create and update", async () => {
    const create = (password: string) => post("create", { name: "Picnic", event_date: futureDate(), password });
    expect(await create("12345")).toMatchObject({ status: 400, body: { error: "password must be at least 6 characters" } });
    expect((await create("  123  ")).status).toBe(400);
    expect((await create("123456")).status).toBe(200);
    expect((await create("")).status).toBe(200);

    const { id, admin_token } = await insertEvent("hunter22");
    const update = (password: string | null) =>
      send("admin/update", { method: "PUT", body: JSON.stringify({ event_id: id, admin_token, password }) });
    expect((await update("12345")).status).toBe(400);
    expect((await guess(id, "hunter22")).body.valid).toBe(true);
    expect((await update("123456")).status).toBe(200);
    expect((await guess(id, "123456")).body.valid).toBe(true);
    expect((await update(null)).status).toBe(200);
  });

  it("still accepts a shorter password set before the rule", async () => {
    const { id } = await insertEvent("abc");
    expect((await guess(id, "abc")).body).toEqual({ valid: true, access_token: expect.any(String) });
  });
});

describe("per-IP limits", () => {
  const create = (ip = IP) => post("create", { name: "Picnic", event_date: futureDate() }, ip);
  const upload = (ip = IP) => {
    const form = new FormData();
    // A whole minimal WebP header, in case the bytes are ever checked.
    const bytes = new TextEncoder().encode("RIFF\x1a\0\0\0WEBPVP8L\x0d\0\0\0\x2f\0\0\0\x10\x07\x10\x11\x11\0\0");
    form.append("file", new File([bytes], "b.webp", { type: "image/webp" }));
    return send("upload", { body: form, ip });
  };

  it("allows 20 events an hour", async () => {
    for (let i = 0; i < 20; i++) expect((await create()).status).toBe(200);
    const blocked = await create();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("3300");
    expect(blocked.body.error).toBe("Too many events created from your network. Try again in 55 minutes.");
    expect(await rows("events")).toHaveLength(20);

    expect((await create(OTHER_IP)).status).toBe(200);
    clock += 55 * MINUTE;
    expect((await create()).status).toBe(200);
  });

  it("allows 20 uploads an hour, and stores nothing past that", async () => {
    for (let i = 0; i < 20; i++) expect((await upload()).status).toBe(200);
    const stored = (await env.R2.list()).objects.length;
    const blocked = await upload();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("3300");
    expect((await env.R2.list()).objects).toHaveLength(stored);
    expect((await upload(OTHER_IP)).status).toBe(200);
  });

  it("allows 60 replies in ten minutes", async () => {
    const { id } = await insertEvent();
    const reply = (ip = IP) => post("rsvp", { event_id: id, guest_name: "Ada" }, ip);
    for (let i = 0; i < 60; i++) expect((await reply()).status).toBe(200);
    const blocked = await reply();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("300");
    expect(await rows("rsvps")).toHaveLength(60);
    expect((await reply(OTHER_IP)).status).toBe(200);
  });

  it("does not limit admin routes", async () => {
    const { id, admin_token } = await insertEvent();
    for (let i = 0; i < 30; i++) {
      await send("admin/update", { method: "PUT", body: JSON.stringify({ event_id: id, admin_token, name: `Picnic ${i}` }) });
    }
    expect(await rows("rate_limits")).toHaveLength(0);
  });

  it("writes nothing for a blocked request", async () => {
    const limit = { ...LIMITS.create, max: 1 };
    await takeSlot(env.DB, requestFrom(IP), limit);
    const before = [await rows("rate_limits"), await rows("rate_limit_salts")];

    const writes: number[] = [];
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop !== "prepare") return Reflect.get(target, prop);
        return (sql: string) => {
          const bound = (...values: unknown[]) => {
            const statement = target.prepare(sql).bind(...values);
            return {
              first: (column: string) => statement.first(column),
              run: async () => {
                const result = await statement.run();
                writes.push(result.meta.rows_written);
                return result;
              },
            };
          };
          return { bind: bound };
        };
      },
    });
    expect((await takeSlot(db, requestFrom(IP), limit)).allowed).toBe(false);
    expect(writes).toEqual([0]);
    expect([await rows("rate_limits"), await rows("rate_limit_salts")]).toEqual(before);
  });
});

describe("email limit", () => {
  const EMAIL_ENV = {
    RESEND_API_KEY: "re_test", EMAIL_FROM: "Simple Events <events@test.example>",
    TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET_KEY: "secret-key",
  };
  let sent = 0;
  // What the widget on the page being used would report.
  let action = "rsvp";
  const stub = (turnstile: boolean) => {
    sent = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input instanceof Request ? input.url : input).startsWith("https://challenges.cloudflare.com/")) {
        return Response.json({ success: turnstile, hostname: "events.test", action });
      }
      sent++;
      return Response.json({ id: "email_1" });
    });
  };
  const reply = (event_id: string, i: number, ip = IP) =>
    post("rsvp", { event_id, guest_name: "Ada", email: `guest${i}@example.com`, turnstile_token: "tok" }, ip, EMAIL_ENV);

  it("sends 20 a day per IP, and past that still saves the reply or event", async () => {
    stub(true);
    const { id } = await insertEvent();
    for (let i = 0; i < 20; i++) expect((await reply(id, i)).body.email).toBe("sent");

    const limited = await reply(id, 20);
    expect(limited).toMatchObject({ status: 200, body: { email: "limited", manage_code: expect.any(String) } });
    action = "create";
    const event = await post("create", { name: "Picnic", event_date: futureDate(), email: "host@example.com", turnstile_token: "tok" }, IP, EMAIL_ENV);
    expect(event).toMatchObject({ status: 200, body: { email: "limited", id: expect.any(String) } });

    action = "rsvp";
    expect(sent).toBe(20);
    expect(await rows("email_sends")).toHaveLength(20);
    expect(await rows("rsvps")).toHaveLength(21);
    expect((await reply(id, 21, OTHER_IP)).body.email).toBe("sent");
  });

  it("is not used up by failed bot checks", async () => {
    stub(false);
    const { id } = await insertEvent();
    for (let i = 0; i < 25; i++) expect((await reply(id, i)).body.email).toBe("failed");
    stub(true);
    expect((await reply(id, 25)).body.email).toBe("sent");
  });
});

describe("what is stored", () => {
  it("never holds a raw address or event id, and keys change daily", async () => {
    const { id } = await insertEvent("hunter22");
    const ipv6 = "2001:db8:aaaa:bbbb::1";
    await guess(id, "wrong");
    await guess(id, "wrong", ipv6);
    await post("create", { name: "Picnic", event_date: futureDate() });

    const counters = await rows("rate_limits");
    expect(counters).toHaveLength(3);
    for (const row of counters) expect(row.key).toMatch(/^[0-9a-f]{64}$/);
    const dump = JSON.stringify([counters, await rows("rate_limit_salts")]);
    for (const secret of [IP, ipv6, "2001:db8:aaaa:bbbb", id]) expect(dump).not.toContain(secret);

    await takeSlot(env.DB, requestFrom(IP), LIMITS.email);
    clock += 24 * 60 * MINUTE;
    await takeSlot(env.DB, requestFrom(IP), LIMITS.email);
    const salts = await rows("rate_limit_salts");
    expect(salts.map((s) => s.day)).toEqual(["2030-01-15", "2030-01-16"]);
    expect(salts[0].salt).not.toBe(salts[1].salt);
    expect(salts[0].salt).toMatch(/^[0-9a-f]{64}$/);
  });

  it("agrees on one salt when the day's first requests race", async () => {
    await Promise.all(Array.from({ length: 10 }, () => takeSlot(env.DB, requestFrom(IP), LIMITS.rsvp)));
    expect(await rows("rate_limit_salts")).toHaveLength(1);
    expect((await rows("rate_limits")).map((r) => r.count)).toEqual([10]);
  });

  it("uses windows that fit in a UTC day, since the salt changes at midnight", () => {
    for (const limit of Object.values(LIMITS)) expect(86_400 % limit.windowSeconds, limit.bucket).toBe(0);
  });
});

describe("clientNetwork", () => {
  it("keeps an IPv4 address whole and cuts IPv6 to its /64", () => {
    for (const [ip, network] of [
      ["203.0.113.7", "203.0.113.7"],
      ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
      ["2001:0DB8:0001:0002::", "2001:db8:1:2::/64"],
      ["2001:db8::1", "2001:db8:0:0::/64"],
      ["2001:db8:1::2:3:4:5", "2001:db8:1:0::/64"],
      ["::1", "0:0:0:0::/64"],
      ["::", "0:0:0:0::/64"],
      ["::ffff:203.0.113.7", "203.0.113.7"],
      ["::FFFF:cb00:7107", "203.0.113.7"],
      ["0:0:0:0:0:ffff:cb00:7107", "203.0.113.7"],
      ["64:ff9b::203.0.113.7", "64:ff9b:0:0::/64"],
    ]) expect(clientNetwork(ip), ip).toBe(network);
  });

  it("puts anything missing or unreadable in one bucket", () => {
    for (const ip of [null, "", "  ", "nonsense", "256.1.1.1", "1.2.3", "1::2::3", "1:2:3:4:5:6:7", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7:8::", "g::1", "::1.2.3"]) {
      expect(clientNetwork(ip), String(ip)).toBe("unknown");
    }
  });
});

describe("when the limiter is broken", () => {
  it("lets every request through, and logs no identifiers", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await insertEvent("hunter22");
    const open = await insertEvent();
    const broken = { DB: brokenLimiterDb() };

    for (let i = 0; i < 12; i++) {
      expect((await post("verify", { event_id: id, password: "wrong" }, IP, broken)).body).toEqual({ valid: false });
    }
    expect((await post("verify", { event_id: id, password: "hunter22" }, IP, broken)).body.valid).toBe(true);
    expect((await post("create", { name: "x", event_date: futureDate() }, IP, broken)).status).toBe(200);
    expect((await post("rsvp", { event_id: open.id, guest_name: "Ada" }, IP, broken)).status).toBe(200);

    expect(log).toHaveBeenCalledTimes(15);
    const logged = log.mock.calls.flat().map(String).join("\n");
    expect(logged).toContain("no such table");
    for (const secret of [IP, id, open.id]) expect(logged).not.toContain(secret);
  });
});

describe("purgeRateLimits", () => {
  it("drops finished windows and past salts, and keeps the current ones", async () => {
    await takeSlot(env.DB, requestFrom(IP), LIMITS.email);
    clock += 24 * 60 * MINUTE;
    await takeSlot(env.DB, requestFrom(IP), LIMITS.verify);
    await takeSlot(env.DB, requestFrom(IP), LIMITS.email);
    clock += 15 * MINUTE;

    expect(await purgeRateLimits(env.DB)).toBe(2);
    expect(await rows("rate_limits")).toHaveLength(1);
    expect((await rows("rate_limit_salts")).map((s) => s.day)).toEqual(["2030-01-16"]);
  });

  it("runs as part of the nightly cleanup", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await takeSlot(env.DB, requestFrom(IP), LIMITS.email);
    clock += 24 * 60 * MINUTE;

    const ctx = createExecutionContext();
    await cleanupWorker.scheduled(createScheduledController() as unknown as ScheduledEvent, env, ctx);
    await waitOnExecutionContext(ctx);
    expect(await rows("rate_limits")).toHaveLength(0);
    expect(await rows("rate_limit_salts")).toHaveLength(0);
  });

  // Statements containing `match` fail; everything else is the real database.
  const failingDb = (match: string) => new Proxy(env.DB, {
    get(target, prop) {
      if (prop === "prepare") {
        return (sql: string) => target.prepare(sql.includes(match) ? "SELECT * FROM broken_on_purpose" : sql);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const brokenBucket = { list: () => Promise.reject(new Error("R2 is down")) } as unknown as R2Bucket;

  it.each([
    ["expired events", { DB: failingDb("SELECT id, banner_url FROM events") }, "delete expired events"],
    ["the banner sweep", { R2: brokenBucket }, "sweep orphaned banners"],
    ["the email purge", { DB: failingDb("DELETE FROM email_sends") }, "purge email send records"],
    ["two steps", { DB: failingDb("FROM events"), R2: brokenBucket }, "delete expired events, sweep orphaned banners"],
  ])("runs the other cleanup steps, then fails, when %s cannot be done", async (_, broken, failed) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await takeSlot(env.DB, requestFrom(IP), LIMITS.email);
    await env.DB.prepare("INSERT INTO email_sends (id, address_hash, event_id, sent_at) VALUES ('old', 'h', 'e', '2000-01-01 00:00:00')").run();
    await env.DB.prepare("INSERT INTO events (id, name, event_date, admin_token) VALUES ('old', 'Old', '2000-01-01', 't')").run();
    clock += 24 * 60 * MINUTE;

    const waited: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waited.push(p) } as unknown as ExecutionContext;
    await cleanupWorker.scheduled(createScheduledController() as unknown as ScheduledEvent, { ...env, ...broken }, ctx);
    await expect(waited[0]).rejects.toThrow(`Cleanup failed: ${failed}`);

    const steps = failed.split(", ");
    expect(log.mock.calls.map(([message]) => message)).toEqual(steps.map((step) => `Cleanup step failed (${step}):`));
    expect(await rows("rate_limits")).toHaveLength(0);
    expect(await rows("email_sends")).toHaveLength(steps.includes("purge email send records") ? 1 : 0);
    expect(await rows("events")).toHaveLength(steps.includes("delete expired events") ? 1 : 0);
  });
});
