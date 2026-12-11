import { eventDateBounds } from "@/lib/eventDate";
import { emptyEventForm, eventFormSchema, EMAIL_INVALID, PASSWORD_MISSING } from "./eventForm";
import { PASSWORD_TOO_SHORT } from "./password";

const nextYear = eventDateBounds().max.replace(/^(\d+)/, (y) => String(Number(y) - 2));
const valid = (overrides = {}) => emptyEventForm({ name: "Picnic", event_date: nextYear, ...overrides });
const problems = (values: ReturnType<typeof emptyEventForm>) => {
  const result = eventFormSchema.safeParse(values);
  return result.success ? {} : Object.fromEntries(result.error.issues.map((issue) => [issue.path.join("."), issue.message]));
};

describe("eventFormSchema", () => {
  it("needs a name and a date and nothing else", () => {
    expect(problems(valid())).toEqual({});
    expect(Object.keys(problems(emptyEventForm()))).toEqual(["name", "event_date"]);
  });

  it("refuses a date outside the window unless it is the one already saved", () => {
    const old = "2001-01-01";
    expect(problems(valid({ event_date: old }))).toHaveProperty("event_date");
    expect(problems(valid({ event_date: old, stored_date: old }))).toEqual({});
  });

  it("asks for a start time before an end time", () => {
    expect(problems(valid({ event_end_time: "22:00" }))).toEqual({ event_end_time: "Set a start time first" });
  });

  it("asks for a password when one is switched on, unless the event already has one", () => {
    expect(problems(valid({ require_password: true }))).toEqual({ password: PASSWORD_MISSING });
    expect(problems(valid({ require_password: true, has_password: true }))).toEqual({});
    expect(problems(valid({ require_password: true, has_password: true, password: "abc" }))).toEqual({ password: PASSWORD_TOO_SHORT });
    expect(problems(valid({ require_password: false, password: "abc" }))).toEqual({});
  });

  it("accepts an empty email address but not a malformed one", () => {
    expect(problems(valid({ email: "  " }))).toEqual({});
    expect(problems(valid({ email: "not-an-address" }))).toEqual({ email: EMAIL_INVALID });
  });
});
