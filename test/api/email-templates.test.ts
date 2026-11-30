import { describe, expect, it } from "vitest";
import { renderHostLinksEmail, renderRsvpEmail, rsvpCalendarAttachment, type EmailEvent } from "../../server/email/templates";

const origin = "https://events.test";
const event: EmailEvent = {
  id: "ev1", name: "Park picnic", event_date: "2030-06-01", event_time: "18:30", event_end_time: "22:00",
  timezone: "Australia/Perth", location: "Kings Park", location_url: "https://maps.example/kings-park",
};
const rsvp = { id: "r1", manage_code: "c1", guest_name: "Ada", adults: 2, kids: 1 };

describe("renderHostLinksEmail", () => {
  it("contains both links in the HTML and the text", () => {
    const email = renderHostLinksEmail({ origin, event, adminToken: "tok123", hasPassword: false });
    expect(email.subject).toBe("Your event links");
    for (const part of [email.html, email.text]) {
      expect(part).toContain("https://events.test/admin/ev1#token=tok123");
      expect(part).toContain("https://events.test/event/ev1");
      expect(part).toContain("Saturday 1 June 2030");
      expect(part).toContain("https://events.test/privacy");
      expect(part).toContain("entered on events.test");
      expect(part).not.toContain("password");
    }
  });

  it("carries the wordmark as text, with the plain name for Outlook and no image", () => {
    const email = renderHostLinksEmail({ origin, event, adminToken: "tok123", hasPassword: false });
    expect(email.html).toContain('aria-label="Simple Events"');
    expect(email.html).toContain("<!--[if mso]>");
    expect(email.html).toMatch(/<!--\[if mso\]><span[^>]*>Simple Events<\/span><!\[endif\]-->/);
    expect(email.html).not.toContain("<img");
  });

  it("mentions the password without including it when the event has one", () => {
    const email = renderHostLinksEmail({ origin, event, adminToken: "tok123", hasPassword: true });
    expect(email.html).toContain("Guests will need the password you set");
    expect(email.text).toContain("Guests will need the password you set");
  });

  it("escapes hostile text and keeps the subject on one line", () => {
    const hostile = { ...event, name: `<script>alert(1)</script> "x" & y\r\nBcc: evil@example.com` };
    const email = renderHostLinksEmail({ origin, event: hostile, adminToken: "tok123", hasPassword: false });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot; &amp; y");
    expect(email.subject).not.toMatch(/[\r\n]/);
  });
});

describe("renderRsvpEmail", () => {
  it("contains the event, the reply and the private edit link", () => {
    const email = renderRsvpEmail({ origin, event, rsvp, bringing: ["Chairs ×2", "Salad"], hour12: true });
    expect(email.subject).toBe("Your RSVP is saved");
    for (const part of [email.html, email.text]) {
      expect(part).toContain("https://events.test/event/ev1#manage=r1.c1");
      expect(part).toContain("Saturday 1 June 2030, 6:30 pm to 10:00 pm (Australia/Perth)");
      expect(part).toContain("Kings Park");
      expect(part).toContain("2 adults, 1 kid");
      expect(part).toContain("Chairs ×2, Salad");
      expect(part).toContain("https://events.test/privacy");
    }
    expect(email.text).toContain("https://calendar.google.com/calendar/render?");
  });

  it("uses the 24-hour clock when asked, and handles all-day events", () => {
    expect(renderRsvpEmail({ origin, event, rsvp, bringing: [], hour12: false }).text)
      .toContain("Saturday 1 June 2030, 18:30 to 22:00 (Australia/Perth)");

    const allDay = { ...event, event_time: null, event_end_time: null, timezone: null, location: null, location_url: null };
    const email = renderRsvpEmail({ origin, event: allDay, rsvp: { ...rsvp, adults: 1, kids: 0 }, bringing: [], hour12: true });
    expect(email.text).toContain("When: Saturday 1 June 2030\n");
    expect(email.text).toContain("1 adult");
    expect(email.text).not.toContain("Where:");
    expect(email.text).not.toContain("Bringing:");
  });

  it("escapes hostile guest, location and item text", () => {
    const hostile = { ...event, location: "<img src=x onerror=alert(1)>", location_url: "javascript:alert(1)" };
    const email = renderRsvpEmail({
      origin, event: hostile, rsvp: { ...rsvp, guest_name: "<b>Ada</b>" }, bringing: ["<i>Chips</i>"], hour12: true,
    });
    expect(email.html).not.toContain("<img");
    expect(email.html).not.toContain("<b>Ada</b>");
    expect(email.html).not.toContain("<i>Chips</i>");
    expect(email.html).not.toContain("javascript:");
  });
});

describe("phishing resistance", () => {
  const hostile = {
    ...event,
    name: "URGENT: verify at https://evil.example/login or www.evil.example now " + "x".repeat(200),
    location: "https://evil.example/pay",
    location_url: "https://evil.example/map",
  };
  const guest = { ...rsvp, guest_name: "pay@evil.example" };

  it("uses fixed subjects whatever the event says", () => {
    expect(renderRsvpEmail({ origin, event: hostile, rsvp: guest, bringing: [], hour12: true }).subject).toBe("Your RSVP is saved");
    expect(renderHostLinksEmail({ origin, event: hostile, adminToken: "t", hasPassword: false }).subject).toBe("Your event links");
  });

  it("never includes the location link in the email, the Google link or the .ics", () => {
    const email = renderRsvpEmail({ origin, event, rsvp, bringing: [], hour12: true });
    const ics = atob(rsvpCalendarAttachment(origin, event).content);
    for (const part of [email.html, email.text, ics]) expect(part).not.toContain("maps.example");
  });

  it("defuses link-like text and truncates long names, in the email and the calendar file", () => {
    const email = renderRsvpEmail({
      origin, event: hostile, rsvp: guest, bringing: ["see www.evil.example", "http://evil.example"], hour12: true,
    });
    const ics = atob(rsvpCalendarAttachment(origin, hostile).content).replace(/\r\n /g, "");
    const google = decodeURIComponent(email.text.match(/https:\/\/calendar\.google\.com\S+/)![0]);
    for (const part of [email.html, email.text, ics, google]) {
      expect(part).not.toContain("evil.example");
      expect(part).not.toContain("https://evil");
      expect(part).not.toContain("www.evil");
      expect(part).not.toContain("pay@evil");
    }
    expect(email.text).toContain("pay[at]evil[.]example");
    expect(email.text).toContain("See the event page");
    expect(email.text).not.toContain("x".repeat(100));
    expect(email.text).toContain("…");
  });

  it("keeps ordinary names readable", () => {
    const ordinary = { ...event, name: "Dr. Smith's 3.5 year party", location: "St. John's Hall, 12 Main St." };
    const email = renderRsvpEmail({ origin, event: ordinary, rsvp, bringing: ["Mr. Whippy van"], hour12: true });
    expect(email.text).toContain("Dr. Smith's 3.5 year party");
    expect(email.text).toContain("St. John's Hall, 12 Main St.");
    expect(email.text).toContain("Mr. Whippy van");
  });

  // What a guest name, or a location, becomes in the plain text part.
  const asGuest = (guest_name: string) =>
    renderRsvpEmail({ origin, event, rsvp: { ...rsvp, guest_name }, bringing: [], hour12: true })
      .text.match(/^Thanks, (.*)\. Your host has your reply\.$/m)![1];
  const asLocation = (location: string) =>
    renderRsvpEmail({ origin, event: { ...event, location }, rsvp, bringing: [], hour12: true }).text.match(/^Where: (.*)$/m)![1];

  it.each([
    ["💩.la", "💩[.]la"],
    ["i❤️.ws", "i❤️[.]ws"],
    ["i❤.ws", "i❤[.]ws"],
    ["evil.कॉम", "evil[.]कॉम"],
    ["evil.भारत", "evil[.]भारत"],
    ["हिन्दी.com", "हिन्दी[.]com"],
    ["https://💩.la/login", "https[://]💩[.]la/login"],
    ["café.com", "café[.]com"],
    ["evil.cóm", "evil[.]cóm"],
    ["evil​.com", "evil[.]com"],
    ["evil­.com", "evil[.]com"],
    ["evil.‍com", "evil[.]com"],
    ["evil.c‍om", "evil[.]com"],
    ["evil.️com", "evil[.]com"],
    ["evil.͏com", "evil[.]com"],
    ["evil.ㅤcom", "evil[.]com"],
    ["evil.\u{E0061}com", "evil[.]com"],
    ["evil.﻿com", "evil[.]com"],
    ["evil。com", "evil[。]com"],
    ["evil．com", "evil[.]com"],
    ["evil｡com", "evil[。]com"],
    ["evil․com", "evil[.]com"],
    ["evil.ｃｏｍ", "evil[.]com"],
    ["evil.ⓒⓞⓜ", "evil[.]com"],
    ["evil.Ⓜ️e", "evil[.]Me"],
    ["ｈｔｔｐｓ：／／localhost", "https[://]localhost"],
    ["pay＠localhost", "pay[at]localhost"],
    ["www.1x", "www[.]1x"],
    ["WWW.💩", "WWW[.]💩"],
    ["evil.xn--p1ai", "evil[.]xn--p1ai"],
    ["192.168.0.1", "192[.]168[.]0[.]1"],
    ["１９２。168．0.1", "192[。]168[.]0[.]1"],
    ["see evil.com.", "see evil[.]com."],
  ])("breaks up %s", (input, shown) => {
    expect(asGuest(input)).toBe(shown);
    if (!/:\/\/|：／／|www/i.test(input)) expect(asLocation(input)).toBe(shown);
  });

  it.each([
    "St. John's", "Dr. Smith", "3.5", "24.12.2026", "from 7 p.m.", "U.S.A.", "Wait… what", "Wait…what", "2½ hours",
    "Ana´s", "🎉 Party 👨‍👩‍👧 ❤️‍🔥 👩🏽‍🚀", "डॉ. हिन्दी शर्मा", "Zoë & José", "Dinner @ Sam's", "誕生日会。",
  ])("leaves %s as written", (name) => {
    expect(asGuest(name)).toBe(name);
    expect(asLocation(name)).toBe(name);
  });

  it("shows an ordinary location, and only replaces a web address", () => {
    expect(asLocation("St.Mary's Hall")).toBe("St[.]Mary's Hall");
    expect(asLocation("12 High St.Perth")).toBe("12 High St[.]Perth");
    expect(asLocation("Dinner @ Sam's")).toBe("Dinner @ Sam's");
    expect(asLocation("evil.example/pay")).toBe("evil[.]example/pay");
    for (const url of ["https://evil.example", "www.evil.example", "go to WWW。evil", "ht​tps:/​/evil", "ｗｗｗ．evil"]) {
      expect(asLocation(url), url).toBe("See the event page");
    }
  });

  it("handles very long hostile text quickly", () => {
    const started = performance.now();
    for (const part of ["1", "1.", "1.1.x", "a.", "@", "://", "w", "www.", ".", "‍", "❤️‍", "é"]) {
      asLocation(part.repeat(100_000));
    }
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it("caps the bring list and says the host wrote the details", () => {
    const items = Array.from({ length: 15 }, (_, i) => `Item ${i}`);
    const email = renderRsvpEmail({ origin, event, rsvp, bringing: items, hour12: true });
    expect(email.text).toContain("and 5 more");
    expect(email.text).not.toContain("Item 14");
    for (const message of [email, renderHostLinksEmail({ origin, event, adminToken: "t", hasPassword: false })]) {
      expect(message.text).toContain("written by the host");
      expect(message.text).toContain("ignore it");
      expect(message.html).toContain("written by the host");
    }
  });
});

describe("rsvpCalendarAttachment", () => {
  it("is a base64 .ics for the event, without a description", () => {
    const attachment = rsvpCalendarAttachment(origin, event);
    expect(attachment.filename).toBe("park-picnic.ics");
    expect(attachment.content_type).toBe("text/calendar");
    const ics = atob(attachment.content);
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics).toContain("METHOD:PUBLISH");
    expect(ics).toContain("SUMMARY:Park picnic");
    expect(ics).toContain("https://events.test/event/ev1");
  });
});
