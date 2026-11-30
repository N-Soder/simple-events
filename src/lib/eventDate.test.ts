import { describe, expect, it } from "vitest";
import { eventDateBounds, eventDateProblem } from "./eventDate";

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
