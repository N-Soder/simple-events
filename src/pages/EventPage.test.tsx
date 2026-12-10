import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

import EventPage from "./EventPage";
import { Toaster } from "@/components/ui/toaster";
import { ApiError } from "@/lib/api";
import { prefers12Hour } from "@/lib/time";

const api = vi.hoisted(() => ({
  getEvent: vi.fn(),
  verifyPassword: vi.fn(),
  getRsvpByManageCode: vi.fn(),
  submitRsvp: vi.fn(),
  updateRsvp: vi.fn(),
  getConfig: vi.fn(),
}));

vi.mock("@/lib/api", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")),
  ...api,
}));

const turnstile = vi.hoisted(() => ({ loadTurnstile: vi.fn(), actions: [] as string[] }));
vi.mock("@/lib/turnstile", () => turnstile);

const eventData = {
  event: {
    id: "picnic",
    name: "Park picnic",
    description: null,
    event_date: "2030-06-01",
    event_time: null,
    event_end_time: null,
    timezone: null,
    location: null,
    location_url: null,
    banner_url: null,
    guest_visibility: "full" as const,
    bring_list_enabled: true,
    bring_list_mode: "signup" as const,
    bring_list_message: null,
  },
  rsvps: [],
  rsvp_counts: { count: 1, adults: 1, kids: 0 },
  bring_items: [
    {
      id: "chairs",
      item_name: "Chairs",
      target_quantity: 2,
      committed_quantity: 2,
      commitments: [{ guest_name: "Ada", quantity: 2, note: null }],
    },
  ],
};

const renderEvent = () =>
  render(
    <MemoryRouter initialEntries={["/event/picnic"]}>
      <Routes>
        <Route path="/event/:id" element={<EventPage />} />
      </Routes>
      <Toaster />
    </MemoryRouter>,
  );

const savedReply = (overrides: Record<string, unknown> = {}) => {
  localStorage.setItem("rsvp_manage_picnic", JSON.stringify({ rsvp_id: "r1", manage_code: "c1" }));
  api.getRsvpByManageCode.mockResolvedValue({
    rsvp: { id: "r1", manage_code: "c1", guest_name: "Ada", adults: 2, kids: 1, cancelled: false, ...overrides },
    claimed_items: [{ id: "k1", item_id: "chairs", item_name: "Chairs", quantity: 2 }],
  });
};

const yourReply = () => screen.getByRole("region", { name: /Your reply|You’re on the list/ });

describe("EventPage", () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    localStorage.clear();
    window.location.hash = "";
    api.getConfig.mockResolvedValue({ emailEnabled: false, turnstileSiteKey: null });
    // Like Turnstile, a reset issues a fresh token through the same callback.
    let issued = 0;
    let callback: (token: string) => void = () => {};
    turnstile.actions.length = 0;
    turnstile.loadTurnstile.mockReset().mockResolvedValue({
      render: (_el: HTMLElement, options: { action: string; callback(token: string): void }) => {
        turnstile.actions.push(options.action);
        callback = options.callback;
        callback(`tok-${++issued}`);
        return "widget-1";
      },
      reset: vi.fn(() => callback(`tok-${++issued}`)),
      remove: vi.fn(),
    });
  });

  it("asks for the password, then opens the event with the access token it gets back", async () => {
    api.getEvent.mockImplementation(async (_id: string, token?: string) => {
      if (token !== "tok") throw new ApiError("Invalid password", 403);
      return eventData;
    });
    api.verifyPassword.mockImplementation(async (_id: string, pw: string) =>
      pw === "hunter2" ? { valid: true, access_token: "tok" } : { valid: false },
    );
    renderEvent();

    const input = await screen.findByLabelText("Password");
    fireEvent.change(input, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Open event" }));
    expect(await screen.findByText(/That password didn't work/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "hunter2" } });
    fireEvent.click(screen.getByRole("button", { name: "Open event" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Park picnic" })).toBeInTheDocument();
    expect(localStorage.getItem("event_access_picnic")).toBe("tok");
    expect(document.title).toBe("Park picnic");
  });

  it("says how long to wait, not that the password is wrong, after too many guesses", async () => {
    const message = "Too many wrong passwords from your network. Try again in 12 minutes.";
    api.getEvent.mockRejectedValue(new ApiError("Invalid password", 403));
    api.verifyPassword.mockRejectedValue(new ApiError(message, 429));
    renderEvent();

    fireEvent.change(await screen.findByLabelText("Password"), { target: { value: "hunter2" } });
    fireEvent.click(screen.getByRole("button", { name: "Open event" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/didn't work/)).not.toBeInTheDocument();
  });

  it("shows the wait message when a password in the link is over the limit", async () => {
    const message = "Too many wrong passwords from your network. Try again in 12 minutes.";
    window.location.hash = "hunter2";
    api.verifyPassword.mockRejectedValue(new ApiError(message, 429));
    renderEvent();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("shows a retry when the event can't be loaded, and recovers", async () => {
    api.getEvent.mockRejectedValueOnce(new ApiError("Internal error", 500)).mockResolvedValue(eventData);
    renderEvent();

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Park picnic" })).toBeInTheDocument();
  });

  it("lets a guest editing their RSVP keep the slots they already hold", async () => {
    api.getEvent.mockResolvedValue(eventData);
    localStorage.setItem("rsvp_manage_picnic", JSON.stringify({ rsvp_id: "r1", manage_code: "c1" }));
    api.getRsvpByManageCode.mockResolvedValue({
      rsvp: { id: "r1", manage_code: "c1", guest_name: "Ada", adults: 1, kids: 0, cancelled: false },
      claimed_items: [{ id: "k1", item_id: "chairs", item_name: "Chairs", quantity: 2 }],
    });
    renderEvent();

    fireEvent.click(await within(await screen.findByRole("region", { name: "Your reply" })).findByRole("button", { name: "Change reply" }));
    // Ada holds both slots, so the item must read as hers, not as full.
    expect(screen.queryByText("Full")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bring one more Chairs" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Bring one fewer Chairs" }));
    expect(screen.getByRole("button", { name: "Bring one more Chairs" })).toBeEnabled();
  });

  it("shows that an item is taken without a name when the host hides the guest list", async () => {
    api.getEvent.mockResolvedValue({
      ...eventData,
      event: { ...eventData.event, guest_visibility: "hidden" },
      rsvps: undefined,
      rsvp_counts: undefined,
      bring_items: [{ ...eventData.bring_items[0], commitments: [
        { guest_name: null, quantity: 1, note: null },
        { guest_name: null, quantity: 1, note: "folding ones" },
      ] }],
    });
    renderEvent();

    expect(await screen.findByText("Someone")).toBeInTheDocument();
    expect(screen.getByText(/Someone: “folding ones”/)).toBeInTheDocument();
  });

  it("has no email field when the deployment can't send email", async () => {
    api.getEvent.mockResolvedValue(eventData);
    renderEvent();
    await screen.findByLabelText(/Your name/);
    expect(screen.queryByLabelText(/Email me a confirmation/)).not.toBeInTheDocument();
  });

  it("sends the guest's address with a bot-check token and confirms where it went", async () => {
    api.getConfig.mockResolvedValue({ emailEnabled: true, turnstileSiteKey: "site-key" });
    api.getEvent.mockResolvedValue(eventData);
    api.submitRsvp.mockResolvedValue({ id: "r1", manage_code: "c1", reserved: [], email: "sent" });
    renderEvent();

    fireEvent.change(await screen.findByLabelText(/Your name/), { target: { value: "Ada" } });
    fireEvent.change(await screen.findByLabelText(/Email me a confirmation/), { target: { value: "ada@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));

    expect(await screen.findByRole("status")).toHaveTextContent("We’ve emailed your confirmation to ada@example.com.");
    expect(api.submitRsvp.mock.calls[0][0]).toMatchObject({
      guest_name: "Ada", email: "ada@example.com", turnstile_token: "tok-1", hour12: prefers12Hour(),
    });
    expect(turnstile.actions).toEqual(["rsvp"]);
  });

  it("tells the guest when the confirmation could not be sent", async () => {
    api.getConfig.mockResolvedValue({ emailEnabled: true, turnstileSiteKey: "site-key" });
    api.getEvent.mockResolvedValue(eventData);
    api.submitRsvp.mockResolvedValue({ id: "r1", manage_code: "c1", reserved: [], email: "limited" });
    renderEvent();

    fireEvent.change(await screen.findByLabelText(/Your name/), { target: { value: "Ada" } });
    fireEvent.change(await screen.findByLabelText(/Email me a confirmation/), { target: { value: "ada@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));

    expect(await screen.findByRole("status")).toHaveTextContent("We couldn’t send the email. Save the link below instead.");
  });

  it("stops a malformed address, and lets the guest retry after a failed request", async () => {
    api.getConfig.mockResolvedValue({ emailEnabled: true, turnstileSiteKey: "site-key" });
    api.getEvent.mockResolvedValue(eventData);
    api.submitRsvp
      .mockRejectedValueOnce(new ApiError("Verification failed. Please try again.", 403))
      .mockResolvedValue({ id: "r1", manage_code: "c1", reserved: [], email: "sent" });
    renderEvent();

    fireEvent.change(await screen.findByLabelText(/Your name/), { target: { value: "Ada" } });
    const email = await screen.findByLabelText(/Email me a confirmation/);
    fireEvent.change(email, { target: { value: "not-an-address" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(await screen.findByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(api.submitRsvp).not.toHaveBeenCalled();

    fireEvent.change(email, { target: { value: "ada@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await waitFor(() => expect(api.submitRsvp).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send reply" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(await screen.findByText(/We’ve emailed your confirmation to/)).toBeInTheDocument();
    expect(api.submitRsvp).toHaveBeenCalledTimes(2);
  });

  it("confirms a sent reply on the event page itself, with the edit link and calendar", async () => {
    api.getEvent.mockResolvedValue({ ...eventData, bring_items: [{ ...eventData.bring_items[0], id: "salad", item_name: "Salad", committed_quantity: 0, commitments: [] }] });
    api.submitRsvp.mockResolvedValue({ id: "r1", manage_code: "c1", reserved: [{ item_name: "Salad", quantity: 1 }] });
    // The page reloads the saved reply once it is sent.
    api.getRsvpByManageCode.mockResolvedValue({
      rsvp: { id: "r1", manage_code: "c1", guest_name: "Ada", adults: 1, kids: 0, cancelled: false },
      claimed_items: [{ id: "k1", item_id: "salad", item_name: "Salad", quantity: 1 }],
    });
    renderEvent();

    fireEvent.change(await screen.findByLabelText(/Your name/), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Salad/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));

    const heading = await screen.findByRole("heading", { name: "You’re on the list, Ada" });
    await waitFor(() => expect(heading).toHaveFocus());
    // Still the event page, not a separate screen with a way back.
    expect(screen.getByRole("heading", { level: 1, name: "Park picnic" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /View event details/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reply" })).not.toBeInTheDocument();

    const block = yourReply();
    expect(within(block).getByText("1 adult")).toBeInTheDocument();
    expect(within(block).getByText("Salad")).toBeInTheDocument();
    expect(within(block).getByText(/#manage=r1\.c1$/)).toBeInTheDocument();
    expect(within(block).getByRole("button", { name: "Copy your edit link" })).toBeInTheDocument();
    expect(within(block).getByRole("button", { name: "Add to calendar" })).toBeInTheDocument();
    expect(localStorage.getItem("rsvp_manage_picnic")).toBe(JSON.stringify({ rsvp_id: "r1", manage_code: "c1" }));
  });

  it("says so when something the guest picked was taken before the reply landed", async () => {
    api.getEvent.mockResolvedValue({ ...eventData, bring_items: [{ ...eventData.bring_items[0], id: "salad", item_name: "Salad", committed_quantity: 0, commitments: [] }] });
    api.submitRsvp.mockResolvedValue({ id: "r1", manage_code: "c1", reserved: [] });
    renderEvent();

    fireEvent.change(await screen.findByLabelText(/Your name/), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Salad/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));

    expect(await screen.findByText("Some items were just taken")).toBeInTheDocument();
    expect(within(yourReply()).queryByText("Salad")).not.toBeInTheDocument();
  });

  it("puts a returning guest's reply above the host's note, with a way to change or cancel it", async () => {
    api.getEvent.mockResolvedValue({ ...eventData, event: { ...eventData.event, description: "Bring a jumper" } });
    savedReply();
    api.updateRsvp.mockResolvedValue({});
    renderEvent();

    const block = await screen.findByRole("region", { name: "Your reply" });
    expect(within(block).getByText("Ada")).toBeInTheDocument();
    expect(within(block).getByText("2 adults, 1 kid")).toBeInTheDocument();
    expect(within(block).getByText("Chairs ×2")).toBeInTheDocument();
    expect(within(block).getByRole("button", { name: "Copy your edit link" })).toBeInTheDocument();
    // The reply comes before the note, so "did I reply?" is answered first.
    expect(block.compareDocumentPosition(screen.getByText("Bring a jumper")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send reply" })).not.toBeInTheDocument();

    fireEvent.click(within(block).getByRole("button", { name: "Can’t make it" }));
    const dialog = await screen.findByRole("alertdialog");
    const buttons = within(dialog).getAllByRole("button").map((b) => b.textContent);
    // The safe choice comes first in the tab order, the destructive one last.
    expect(buttons).toEqual(["Keep my reply", "Cancel reply"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel reply" }));
    await waitFor(() => expect(api.updateRsvp).toHaveBeenCalledWith(expect.objectContaining({ rsvp_id: "r1", cancelled: true })));
  });

  it("offers a cancelled reply back", async () => {
    api.getEvent.mockResolvedValue(eventData);
    savedReply({ cancelled: true });
    api.updateRsvp.mockResolvedValue({});
    renderEvent();

    const block = await screen.findByRole("region", { name: "Your reply" });
    expect(within(block).getByText(/You cancelled your reply/)).toBeInTheDocument();
    fireEvent.click(within(block).getByRole("button", { name: "Reply again" }));
    await waitFor(() => expect(api.updateRsvp).toHaveBeenCalledWith(expect.objectContaining({ cancelled: false })));
  });

  it("moves to the form and its name field from the reply button at the top", async () => {
    api.getEvent.mockResolvedValue(eventData);
    renderEvent();

    fireEvent.click(await screen.findByRole("button", { name: "Reply" }));
    const name = screen.getByLabelText(/Your name/);
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-required", "true");
    expect(name).toHaveAttribute("autocomplete", "name");
    expect(name).toHaveAttribute("autocapitalize", "words");
  });

  it("opens the form with the guest's answers from the top button on a return visit", async () => {
    api.getEvent.mockResolvedValue(eventData);
    savedReply();
    renderEvent();

    const top = (await screen.findAllByRole("button", { name: "Change reply" }))[0];
    expect(top.closest("header")).not.toBeNull();
    fireEvent.click(top);
    const name = await screen.findByLabelText(/Your name/);
    expect(name).toHaveValue("Ada");
    await waitFor(() => expect(name).toHaveFocus());
  });

  it("shows times in the reader's own format, with no switch to change it", async () => {
    api.getEvent.mockResolvedValue({ ...eventData, event: { ...eventData.event, event_time: "17:00", event_end_time: "22:30" } });
    renderEvent();

    expect(await screen.findByText(prefers12Hour() ? "5:00 PM – 10:30 PM" : "17:00 – 22:30")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Switch to/ })).not.toBeInTheDocument();
  });

  it("lists a full item as full, with nothing to tick, and open items as checkboxes", async () => {
    api.getEvent.mockResolvedValue({
      ...eventData,
      bring_items: [
        eventData.bring_items[0],
        { id: "cake", item_name: "Cake", target_quantity: 3, committed_quantity: 1, commitments: [{ guest_name: "Tom", quantity: 1, note: null }] },
      ],
    });
    renderEvent();

    expect(await screen.findByText("Full")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Chairs/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Fixed slot list|Open list/)).not.toBeInTheDocument();

    const cake = screen.getByRole("checkbox", { name: /Cake/ });
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    fireEvent.click(cake);
    expect(cake).toBeChecked();
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bring one more Cake" }));
    expect(screen.getByText("3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bring one more Cake" })).toBeDisabled();
  });

  it("puts the head count in the guest list heading", async () => {
    api.getEvent.mockResolvedValue({
      ...eventData,
      rsvps: [{ id: "a", guest_name: "Priya", adults: 2, kids: 1 }],
      rsvp_counts: { count: 1, adults: 2, kids: 1 },
    });
    renderEvent();

    expect(await screen.findByRole("heading", { name: "Who’s coming · 3" })).toBeInTheDocument();
  });
});
