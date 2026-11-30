import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import cleanupWorker from "../../cleanup-worker/src/index";
import { describe, expect, it } from "vitest";
import { onRequest } from "../../functions/api/[[route]]";
import { checkEventDate, checkEventTime, dateWindow, parseCalendarDate } from "../../server/dates";
import { detectImageType } from "../../server/imageType";
import { AVIF_COMPATIBLE, AVIF_OUTSIDE_BOX, GIF87A, SAMPLE_IMAGES, futureDate, isoDate } from "./helpers";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: string, path: string, body?: unknown) {
  const request = new Request(`https://events.test/api/${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await onRequest({ request, env } as unknown as Parameters<typeof onRequest>[0]);
  return { status: response.status, body: (await response.json()) as Json };
}

async function upload(bytes: string | Uint8Array, type: string, name = "banner") {
  const form = new FormData();
  form.append("file", new File([bytes], name, { type }));
  const request = new Request("https://events.test/api/upload", { method: "POST", body: form });
  const response = await onRequest({ request, env } as unknown as Parameters<typeof onRequest>[0]);
  return { status: response.status, body: (await response.json()) as Json };
}

const r2Keys = async () => (await env.R2.list()).objects.map((o) => o.key);

describe("POST /api/upload content sniffing", () => {
  it("rejects HTML claiming to be a PNG and stores nothing", async () => {
    const before = await r2Keys();
    const res = await upload("<html><script>alert(1)</script></html>", "image/png", "x.png");
    expect(res.status).toBe(415);
    expect(res.body.error).toMatch(/not a valid/i);
    expect(await r2Keys()).toEqual(before);
  });

  it("stores a mislabelled image under the type its bytes show", async () => {
    for (const [bytes, claimed, actual, ext] of [
      [SAMPLE_IMAGES["image/jpeg"], "image/png", "image/jpeg", "jpg"],
      [SAMPLE_IMAGES["image/png"], "image/jpeg", "image/png", "png"],
      [SAMPLE_IMAGES["image/webp"], "", "image/webp", "webp"],
      [SAMPLE_IMAGES["image/gif"], "text/html", "image/gif", "gif"],
    ] as const) {
      const res = await upload(bytes, claimed, "banner.html");
      expect(res.status, claimed).toBe(200);
      expect(res.body.url).toMatch(new RegExp(`^/banners/[0-9a-f-]{36}\\.${ext}$`));
      const object = await env.R2.get(res.body.url.slice("/banners/".length));
      expect(object!.httpMetadata!.contentType).toBe(actual);
      expect(new Uint8Array(await object!.arrayBuffer())).toEqual(new Uint8Array(bytes));
    }
  });

  it("accepts each supported signature under its own type", async () => {
    for (const [type, bytes] of Object.entries(SAMPLE_IMAGES)) {
      const res = await upload(bytes, type);
      expect(res.status, type).toBe(200);
      expect(res.body.url, type).toMatch(/[0-9a-f-]{36}\./);
    }
    expect((await upload(GIF87A, "image/gif")).status).toBe(200);
    expect((await upload(AVIF_COMPATIBLE, "image/avif")).status).toBe(200);
  });

  it("rejects an AVIF brand that sits outside the declared ftyp box", async () => {
    expect((await upload(AVIF_OUTSIDE_BOX, "image/avif")).status).toBe(415);
  });

  it("rejects empty and truncated files, and SVG", async () => {
    const before = await r2Keys();
    expect((await upload(new Uint8Array(0), "image/png")).status).toBe(400);
    expect((await upload(SAMPLE_IMAGES["image/png"].slice(0, 4), "image/png")).status).toBe(415);
    expect((await upload(SAMPLE_IMAGES["image/webp"].slice(0, 10), "image/webp")).status).toBe(415);
    expect((await upload(SAMPLE_IMAGES["image/avif"].slice(0, 12), "image/avif")).status).toBe(415);
    expect((await upload("<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml")).status).toBe(415);
    expect(await r2Keys()).toEqual(before);
  });
});

describe("detectImageType", () => {
  it("maps signatures to types and ignores everything else", () => {
    for (const [type, bytes] of Object.entries(SAMPLE_IMAGES)) expect(detectImageType(bytes)).toBe(type);
    expect(detectImageType(GIF87A)).toBe("image/gif");
    expect(detectImageType(new TextEncoder().encode("hello world, not an image"))).toBeNull();
    expect(detectImageType(new Uint8Array(0))).toBeNull();
  });

  it("bounds checks an ftyp box that claims more bytes than exist", () => {
    const bytes = Uint8Array.from(SAMPLE_IMAGES["image/avif"]);
    bytes[3] = 200;
    expect(detectImageType(bytes)).toBeNull();
  });
});

describe("calendar dates", () => {
  const now = new Date(Date.UTC(2026, 5, 15));

  it("knows real days from impossible ones, including leap days", () => {
    expect(parseCalendarDate("2028-02-29")).not.toBeNull();
    expect(parseCalendarDate("2026-02-29")).toBeNull();
    expect(parseCalendarDate("2100-02-29")).toBeNull();
    expect(parseCalendarDate("2000-02-29")).not.toBeNull();
    for (const bad of ["2026-99-99", "2026-02-31", "2026-04-31", "2026-00-10", "2026-01-00", "2026-13-01"]) {
      expect(parseCalendarDate(bad), bad).toBeNull();
    }
  });

  it("uses a window of a year back to three years ahead, plus a day each side", () => {
    expect(dateWindow(now)).toEqual({ min: "2025-06-14", max: "2029-06-16" });
    expect(checkEventDate("2025-06-14", null, now)).toBeNull();
    expect(checkEventDate("2025-06-13", null, now)).toMatch(/past/);
    expect(checkEventDate("2029-06-16", null, now)).toBeNull();
    expect(checkEventDate("2029-06-17", null, now)).toMatch(/years/);
  });

  it("handles a window edge that falls on a leap day", () => {
    const leap = new Date(Date.UTC(2028, 1, 29));
    expect(dateWindow(leap)).toEqual({ min: "2027-02-28", max: "2031-03-02" });
  });

  it("accepts a date equal to the stored one even when it is outside the window", () => {
    expect(checkEventDate("2001-01-01", "2001-01-01", now)).toBeNull();
    expect(checkEventDate("2001-01-02", "2001-01-01", now)).toMatch(/past/);
  });

  it("checks real hours and minutes", () => {
    for (const ok of ["00:00", "09:05", "23:59"]) expect(checkEventTime("event_time", ok)).toBeNull();
    for (const bad of ["99:99", "24:00", "12:60", "1:30", "ab:cd"]) expect(checkEventTime("event_time", bad), bad).not.toBeNull();
    expect(checkEventTime("event_time", "99:99", "99:99")).toBeNull();
  });
});

describe("SQLite date()", () => {
  it("is NULL for an out of range month or day, but rolls over a day the month lacks", async () => {
    const row = await env.DB.prepare("SELECT date('2026-99-99') AS bad, date('2026-02-31') AS rolled").first();
    expect(row).toEqual({ bad: null, rolled: "2026-03-03" });
  });
});

describe("retention of events with impossible dates", () => {
  it("deletes them once long past, and never while they read as a future date", async () => {
    const thisYear = new Date().getUTCFullYear();
    const gone = ["2020-99-99", "2020-13-45", isoDate(-100)];
    const kept = [`${thisYear + 1}-99-99`, `${thisYear}-99-99`, "9999-99-99", "9999-12-31", isoDate(-30), isoDate(0), futureDate(), "not a date", ""];
    const insert = env.DB.prepare("INSERT INTO events (id, name, event_date, admin_token) VALUES (?, 'x', ?, ?)");
    await env.DB.batch([...gone, ...kept].map((d) => insert.bind(`ret:${d}`, d, crypto.randomUUID())));
    await env.DB.prepare("INSERT INTO rsvps (id, event_id, guest_name, adults, kids, manage_code) VALUES ('ret-r', 'ret:2020-99-99', 'Ada', 1, 0, 'ret-m')").run();

    const ctx = createExecutionContext();
    await cleanupWorker.scheduled(createScheduledController() as unknown as ScheduledEvent, env, ctx);
    await waitOnExecutionContext(ctx);

    const { results } = await env.DB.prepare("SELECT event_date FROM events WHERE id LIKE 'ret:%'").all<{ event_date: string }>();
    expect(results.map((r) => r.event_date).sort()).toEqual([...kept].sort());
    expect(await env.DB.prepare("SELECT 1 FROM rsvps WHERE id = 'ret-r'").first()).toBeNull();
  });
});

describe("event_date and times on create", () => {
  const create = (overrides: Json) => call("POST", "create", { name: "Party", event_date: futureDate(), ...overrides });

  it("rejects impossible dates, non-leap Feb 29 and far-away dates", async () => {
    const nonLeapYear = [2027, 2029, 2031].find((y) => y % 4 !== 0)!;
    for (const event_date of ["2026-99-99", "2026-02-31", `${nonLeapYear}-02-29`, isoDate(-400), isoDate(365 * 3 + 30), "0001-01-01", "9999-12-31"]) {
      const res = await create({ event_date });
      expect(res.status, event_date).toBe(400);
      expect(res.body.error).toMatch(/event_date/);
    }
  });

  it("accepts today, yesterday, tomorrow and a leap day inside the window", async () => {
    for (const event_date of [isoDate(0), isoDate(-1), isoDate(1), isoDate(-300), isoDate(365 * 3 - 5)]) {
      expect((await create({ event_date })).status, event_date).toBe(200);
    }
    // Next Feb 29 within the window, if any.
    const { min, max } = dateWindow();
    for (let y = Number(min.slice(0, 4)); y <= Number(max.slice(0, 4)); y++) {
      const leap = `${y}-02-29`;
      if (parseCalendarDate(leap) !== null && leap > min && leap < max) expect((await create({ event_date: leap })).status).toBe(200);
    }
  });

  it("rejects times that are not real clock times", async () => {
    expect((await create({ event_time: "99:99" })).status).toBe(400);
    expect((await create({ event_time: "18:00", event_end_time: "24:00" })).status).toBe(400);
    expect((await create({ event_time: "23:59", event_end_time: "00:00" })).status).toBe(200);
  });
});

describe("event_date and times on admin/update", () => {
  async function make(overrides: Json = {}) {
    const res = await call("POST", "create", { name: "Party", event_date: futureDate(), ...overrides });
    expect(res.status).toBe(200);
    return { event_id: res.body.id as string, admin_token: res.body.admin_token as string };
  }
  const update = (auth: Json, fields: Json) => call("PUT", "admin/update", { ...auth, ...fields });

  it("rejects bad and far dates and times, and accepts a good one", async () => {
    const auth = await make({ event_time: "10:00" });
    for (const event_date of ["2026-99-99", "2026-02-31", isoDate(-500), isoDate(365 * 4)]) {
      expect((await update(auth, { event_date })).status, event_date).toBe(400);
    }
    expect((await update(auth, { event_time: "99:99" })).status).toBe(400);
    expect((await update(auth, { event_end_time: "12:75" })).status).toBe(400);
    expect((await update(auth, { event_date: isoDate(30), event_time: "11:15" })).status).toBe(200);
  });

  it("lets a host with a legacy out-of-window date keep it while editing other things", async () => {
    const auth = await make();
    const legacyDate = "2015-03-04";
    await env.DB.prepare("UPDATE events SET event_date = ?, event_time = '88:88', event_end_time = '77:77' WHERE id = ?")
      .bind(legacyDate, auth.event_id).run();

    // Resending the stored values (what the admin form does) is fine.
    const same = await update(auth, { name: "Renamed", event_date: legacyDate, event_time: "88:88", event_end_time: "77:77" });
    expect(same.status).toBe(200);
    const row = await env.DB.prepare("SELECT name, event_date, event_time FROM events WHERE id = ?").bind(auth.event_id).first<Json>();
    expect(row).toMatchObject({ name: "Renamed", event_date: legacyDate, event_time: "88:88" });

    // But changing them to another bad value is not.
    expect((await update(auth, { event_date: "2015-03-05" })).status).toBe(400);
    expect((await update(auth, { event_time: "88:89" })).status).toBe(400);
    // And moving into the window works.
    expect((await update(auth, { event_date: futureDate(), event_time: "09:00", event_end_time: "10:00" })).status).toBe(200);
  });

  it("lets a legacy impossible date stay as-is too", async () => {
    const auth = await make();
    await env.DB.prepare("UPDATE events SET event_date = '2026-99-99' WHERE id = ?").bind(auth.event_id).run();
    expect((await update(auth, { name: "Still editable", event_date: "2026-99-99" })).status).toBe(200);
  });
});
