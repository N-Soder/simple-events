import { z } from "zod";
import type { BannerChoice } from "@/components/BannerField";
import { OPEN_LIST_MESSAGE, type BringListMode } from "@/lib/bringList";
import { isValidEmail } from "@/lib/email";
import { eventDateProblem } from "@/lib/eventDate";
import { isPasswordTooShort, PASSWORD_TOO_SHORT } from "@/lib/password";
import { detectTimeZone } from "@/lib/timezone";

/**
 * The event form's values and the one schema that validates them.
 *
 * Creating an event and editing it later go through the same rules, so a name,
 * date or password that one page accepts the other accepts too. The two facts
 * that differ between them, whether the event already has a password and which
 * date is already stored, travel with the values rather than in a second schema.
 */

export interface DraftBringItem {
  name: string;
  quantity: number;
}

export const PASSWORD_MISSING = "Enter a password, or turn the password off.";
export const EMAIL_INVALID = "Enter a valid email address, or leave it empty.";

export const eventFormSchema = z.object({
  name: z.string().trim().min(1, "Event name is required").max(200),
  description: z.string().trim().max(2000),
  event_date: z.string().min(1, "Date is required"),
  event_time: z.string(),
  event_end_time: z.string(),
  timezone: z.string(),
  location: z.string().trim().max(500),
  location_url: z.string(),
  guest_visibility: z.enum(["full", "count_only", "hidden"]),
  banner_enabled: z.boolean(),
  /** undefined leaves a stored banner alone; null means no banner. */
  banner: z.custom<BannerChoice | null | undefined>(),
  bring_list_enabled: z.boolean(),
  bring_list_mode: z.enum(["open", "signup"]),
  bring_list_message: z.string(),
  /** Suggestions held in the form until the event exists; an existing event saves each one as it is added. */
  bring_items: z.array(z.object({ name: z.string(), quantity: z.number() })),
  require_password: z.boolean(),
  /** A new password. Blank keeps the current one, when there is one. */
  password: z.string().max(100),
  embed_password: z.boolean(),
  email: z.string().trim(),
  has_password: z.boolean(),
  /** The date already saved, which is always accepted even if it has drifted out of the window. */
  stored_date: z.string(),
}).superRefine((values, ctx) => {
  if (values.event_date && values.event_date !== values.stored_date && eventDateProblem(values.event_date)) {
    ctx.addIssue({ code: "custom", path: ["event_date"], message: "Pick a date within the next 3 years (or the last year)." });
  }
  if (values.event_end_time && !values.event_time) {
    ctx.addIssue({ code: "custom", path: ["event_end_time"], message: "Set a start time first" });
  }
  // A switched-on password with nothing typed would otherwise save an open
  // event without saying so.
  if (values.require_password) {
    if (!values.password.trim()) {
      if (!values.has_password) ctx.addIssue({ code: "custom", path: ["password"], message: PASSWORD_MISSING });
    } else if (isPasswordTooShort(values.password)) {
      ctx.addIssue({ code: "custom", path: ["password"], message: PASSWORD_TOO_SHORT });
    }
  }
  if (values.email && !isValidEmail(values.email)) {
    ctx.addIssue({ code: "custom", path: ["email"], message: EMAIL_INVALID });
  }
});

export type EventFormValues = z.input<typeof eventFormSchema>;
export type EventFormOutput = z.output<typeof eventFormSchema>;

/** Every field in the order a reader meets it, so focus goes to the first problem on screen. */
export const FIELD_ORDER: Array<keyof EventFormValues> = [
  "name",
  "event_date",
  "event_time",
  "event_end_time",
  "location",
  "description",
  "email",
  "password",
];

/** Fields that live in the privacy section, which has to be open for them to be seen. */
export const PRIVACY_FIELDS: Array<keyof EventFormValues> = ["password", "guest_visibility"];

export const emptyEventForm = (overrides: Partial<EventFormValues> = {}): EventFormValues => ({
  name: "",
  description: "",
  event_date: "",
  event_time: "",
  event_end_time: "",
  timezone: detectTimeZone(),
  location: "",
  location_url: "",
  guest_visibility: "full",
  banner_enabled: false,
  banner: undefined,
  bring_list_enabled: false,
  bring_list_mode: "open" as BringListMode,
  bring_list_message: OPEN_LIST_MESSAGE,
  bring_items: [],
  require_password: false,
  password: "",
  embed_password: true,
  email: "",
  has_password: false,
  stored_date: "",
  ...overrides,
});

/**
 * Bottom padding for a phone page while the form's submit row is docked to the
 * screen, so the last thing on the page can scroll clear of it: the page's own
 * 40px, then the bar's 12px padding twice and its 48px button, plus up to two 24px lines
 * when it has a caption. Pages switch it off from sm, where nothing is docked.
 */
export const DOCKED_SPACE = "pb-[calc(7rem+env(safe-area-inset-bottom))]";
export const DOCKED_SPACE_WITH_CAPTION = "pb-[calc(10.5rem+env(safe-area-inset-bottom))]";
