import { describe, expect, it } from "vitest";
import { eventDateBounds, eventDateProblem, formatEventDate } from "./eventDate";

const now = new Date(2026, 5, 15);

describe("eventDateBounds", () => {
  it("spans a year back to three years ahead", () => {
    expect(eventDateBounds(now)).toEqual({ min: "2025-06-15", max: "2029-06-15" });
  });
});

describe("eventDateProblem", () => {
  it("accepts dates inside the window and blanks", () => {
    expect(eventDateProblem("2027-01-01", now)).toBeNull();
    expect(eventDateProblem("", now)).toBeNull();
  });
  it("words each side of the window", () => {
    expect(eventDateProblem("2024-01-01", now)).toMatch(/last year/);
    expect(eventDateProblem("2031-01-01", now)).toMatch(/3 years/);
  });
});

describe("formatEventDate", () => {
  it("writes the full date without a weekday comma in Australia and Britain", () => {
    expect(formatEventDate("2026-12-30", { locale: "en-AU" })).toBe("Wednesday 30 December 2026");
    expect(formatEventDate("2026-12-30", { locale: "en-GB" })).toBe("Wednesday 30 December 2026");
  });
  it("follows the reader's locale elsewhere", () => {
    expect(formatEventDate("2026-12-30", { locale: "en-US" })).toBe("Wednesday, December 30, 2026");
    expect(formatEventDate("2026-12-30", { locale: "de-DE" })).toBe("Mittwoch, 30. Dezember 2026");
  });
  it("can leave the weekday out", () => {
    expect(formatEventDate("2027-03-30", { weekday: false, locale: "en-GB" })).toBe("30 March 2027");
  });
  it("returns anything that isn't a real date unchanged", () => {
    expect(formatEventDate("", { locale: "en-GB" })).toBe("");
    expect(formatEventDate("2026-02-30", { locale: "en-GB" })).toBe("2026-02-30");
    expect(formatEventDate("soon", { locale: "en-GB" })).toBe("soon");
  });
});
