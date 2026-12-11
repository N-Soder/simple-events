import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

import { Toaster } from "@/components/ui/toaster";
import AdminPage from "./AdminPage";

const { getAdminEvent, updateEvent, adminAddBringItem } = vi.hoisted(() => ({
  getAdminEvent: vi.fn(),
  updateEvent: vi.fn(),
  adminAddBringItem: vi.fn(),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");

  return {
    ...actual,
    getAdminEvent,
    updateEvent,
    adminAddBringItem,
    adminDeleteBringItem: vi.fn(),
    adminDeleteRsvp: vi.fn(),
    adminDeleteEvent: vi.fn(),
  };
});

vi.mock("@/lib/myEvents", async () => ({
  ...(await vi.importActual<typeof import("@/lib/myEvents")>("@/lib/myEvents")),
  getMyEvent: vi.fn(() => null),
  saveMyEvent: vi.fn(),
  setMyEventGuestLink: vi.fn(),
  removeMyEvent: vi.fn(),
}));

const eventData = {
  event: {
    id: "garden-dinner",
    name: "Midsummer garden dinner",
    description: "An evening outside with good food and old friends.",
    event_date: "2026-08-22",
    event_time: "18:30",
    event_end_time: "23:00",
    timezone: "Europe/Helsinki",
    location: "Kivinokka summer house",
    location_url: "https://example.com/map",
    banner_url: null,
    guest_visibility: "full" as const,
    bring_list_enabled: true,
    bring_list_mode: "open" as const,
    bring_list_message: "Bring something you love to share.",
    admin_token: "host-token",
    has_password: false,
  },
  rsvps: [
    { id: "r1", guest_name: "Aino Korhonen", adults: 1, kids: 1, manage_code: "a1" },
    { id: "r2", guest_name: "Marcus Lind", adults: 1, kids: 0, manage_code: "b2" },
    { id: "r3", guest_name: "Oliver Chen", adults: 1, kids: 2, manage_code: "c3", cancelled: true },
  ],
  bring_items: [
    {
      id: "i1",
      item_name: "Summer salad",
      target_quantity: 2,
      committed_quantity: 1,
      commitments: [{ guest_name: "Aino Korhonen", quantity: 1, note: "With strawberries" }],
    },
  ],
};

const renderAdmin = () =>
  render(
    <MemoryRouter initialEntries={["/admin/garden-dinner#token=host-token"]}>
      <Routes>
        <Route path="/admin/:id" element={<AdminPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("AdminPage", () => {
  it("names what failed in an error toast and keeps the server's reason", async () => {
    updateEvent.mockRejectedValue(new Error("Event date is too far away"));
    render(
      <MemoryRouter initialEntries={["/admin/garden-dinner#token=host-token"]}>
        <Toaster />
        <Routes>
          <Route path="/admin/:id" element={<AdminPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    fireEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    expect(await screen.findByText("Couldn't save your changes")).toBeInTheDocument();
    expect(screen.getByText("Event date is too far away")).toBeInTheDocument();
    expect(screen.queryByText("Error")).not.toBeInTheDocument();
  });


  beforeEach(() => {
    getAdminEvent.mockReset();
    getAdminEvent.mockResolvedValue(eventData);
    updateEvent.mockReset();
    adminAddBringItem.mockReset();
  });

  it("leads with the event, then sharing, replies and the form, with no overview tiles", async () => {
    renderAdmin();

    expect(await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" })).toBeInTheDocument();
    expect(screen.queryByText("Host dashboard")).not.toBeInTheDocument();
    expect(screen.queryByText(/people coming/)).not.toBeInTheDocument();
    expect(document.title).toBe("Midsummer garden dinner · Dashboard");
    expect(screen.getByText(/Kivinokka summer house/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Guest page/ })).toHaveAttribute("href", "/event/garden-dinner");
    expect(screen.queryByRole("navigation", { name: "Dashboard sections" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy guest link" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy admin link" })).toBeInTheDocument();

    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([
      "Share",
      "Replies · 3 coming (2 adults, 1 kid)",
      "Edit event",
      "Delete event",
    ]);
    expect(screen.getByText("1 cancelled")).toBeInTheDocument();
    expect(screen.getByText(/Deleted automatically on .+, 90 days after the event\./)).toBeInTheDocument();
  });

  it("edits the event through the same sections, in the same order, as the create page", async () => {
    renderAdmin();

    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(
      expect.arrayContaining(["Details", "Photo", "Bring list", "Privacy"]),
    );
  });

  it("shows each reply on one row with what they are bringing, and its actions in a menu", async () => {
    renderAdmin();

    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    const aino = screen.getByText("Aino Korhonen").closest("li")!;
    expect(aino).toHaveTextContent("Aino Korhonen · 1 adult, 1 kid · bringing Summer salad");
    expect(aino).toHaveTextContent("“With strawberries”");
    expect(screen.getByText("Oliver Chen").closest("li")).toHaveTextContent("Oliver Chen · cancelled");
    expect(screen.queryByRole("button", { name: /Remove the reply/ })).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button", { name: "Options for Marcus Lind" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove reply" }));
    expect(await screen.findByRole("alertdialog", { name: "Remove Marcus Lind’s reply?" })).toBeInTheDocument();
  });

  it("says so when nobody has replied yet", async () => {
    getAdminEvent.mockResolvedValue({ ...eventData, rsvps: [] });
    renderAdmin();

    expect(await screen.findByText("No replies yet")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Replies" })).toBeInTheDocument();
  });

  it("keeps the bring list collapsed while it is switched off", async () => {
    renderAdmin();

    const bringListSwitch = await screen.findByRole("switch", { name: "Bring list" });
    expect(screen.getByText("List type")).toBeInTheDocument();

    fireEvent.click(bringListSwitch);
    expect(screen.queryByText("List type")).not.toBeInTheDocument();
  });

  it("opens the banner section only for an event that has one", async () => {
    renderAdmin();

    const bannerSwitch = await screen.findByRole("switch", { name: "Photo" });
    expect(bannerSwitch).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByLabelText("Banner photo")).not.toBeInTheDocument();

    fireEvent.click(bannerSwitch);
    expect(screen.getByLabelText("Banner photo")).toBeInTheDocument();
  });

  it("keeps unsaved edits when the host adds a bring list item", async () => {
    renderAdmin();

    const nameInput = await screen.findByLabelText("Event name (required)");
    fireEvent.change(nameInput, { target: { value: "Renamed dinner" } });

    adminAddBringItem.mockResolvedValue({});
    fireEvent.change(screen.getByPlaceholderText("Salad, drinks, dessert"), { target: { value: "Bread" } });
    fireEvent.click(screen.getByRole("button", { name: "Add bring list item" }));

    await waitFor(() => expect(getAdminEvent).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Event name (required)")).toHaveValue("Renamed dinner");
  });

  it("keeps an edit made while a save is still running, unsaved", async () => {
    let finishSave: () => void = () => {};
    updateEvent.mockImplementation(() => new Promise<void>((resolve) => { finishSave = resolve; }));
    renderAdmin();

    const nameInput = await screen.findByLabelText("Event name (required)");
    fireEvent.change(nameInput, { target: { value: "Renamed dinner" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updateEvent).toHaveBeenCalledTimes(1));

    // The host keeps typing while the request is out.
    fireEvent.change(screen.getByLabelText(/^Location/), { target: { value: "The boathouse" } });
    getAdminEvent.mockResolvedValue({ ...eventData, event: { ...eventData.event, name: "Renamed dinner" } });
    await act(async () => finishSave());

    await waitFor(() => expect(getAdminEvent).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Event name (required)")).toHaveValue("Renamed dinner");
    expect(screen.getByLabelText(/^Location/)).toHaveValue("The boathouse");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updateEvent).toHaveBeenCalledTimes(2));
    expect(updateEvent.mock.calls[1][2]).toMatchObject({ location: "The boathouse" });
  });

  it("puts the site title back when the host leaves the dashboard", async () => {
    document.title = "Simple Events";
    const { unmount } = renderAdmin();
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    expect(document.title).toBe("Midsummer garden dinner · Dashboard");
    unmount();
    expect(document.title).toBe("Simple Events");
  });

  it("shows a missing name under the field, not in a toast, and saves nothing", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/garden-dinner#token=host-token"]}>
        <Toaster />
        <Routes>
          <Route path="/admin/:id" element={<AdminPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const name = await screen.findByLabelText("Event name (required)");
    expect(name).toHaveAttribute("aria-required", "true");
    fireEvent.change(name, { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Event name is required")).toBeInTheDocument();
    expect(screen.queryByText("Missing details")).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(updateEvent).not.toHaveBeenCalled();
  });

  it("docks the save button on phones only once something has changed", async () => {
    renderAdmin();

    const bar = () => screen.getByRole("button", { name: "Save changes" }).parentElement;
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    expect(bar()).toHaveClass("hidden", "sm:flex");
    expect(screen.getByText("Guests see your changes as soon as you save")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "Photo" }));
    await waitFor(() => expect(bar()).not.toHaveClass("hidden"));
    expect(bar()).toHaveClass("fixed", "bottom-0");

    fireEvent.click(screen.getByRole("switch", { name: "Photo" }));
    await waitFor(() => expect(bar()).toHaveClass("hidden"));
  });

  it("offers a retry, not 'this link doesn't work', when loading fails for another reason", async () => {
    getAdminEvent.mockRejectedValue(new TypeError("Failed to fetch"));
    renderAdmin();

    expect(await screen.findByRole("heading", { name: "We couldn't load your dashboard" })).toBeInTheDocument();
    getAdminEvent.mockResolvedValue(eventData);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" })).toBeInTheDocument();
  });

  it("won't save a switched-on password that was left blank or is too short", async () => {
    renderAdmin();

    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    fireEvent.click(screen.getByRole("button", { name: /Privacy/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Require a password" }));
    fireEvent.click(screen.getByRole("button", { name: /Save changes/ }));

    expect(await screen.findByText("Enter a password, or turn the password off.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    expect(await screen.findByText("Use at least 6 characters.")).toBeInTheDocument();
    expect(updateEvent).not.toHaveBeenCalled();
  });
});

// Against the real history, because what the address bar ends up holding is the point.
describe("AdminPage link", () => {
  const url = () => window.location.pathname + window.location.search + window.location.hash;
  const open = (path: string) => {
    window.history.replaceState(null, "", path);
    return render(
      <BrowserRouter>
        <Routes>
          <Route path="/admin/:id" element={<AdminPage />} />
        </Routes>
      </BrowserRouter>,
    );
  };
  const changeHash = async (hash: string) => {
    await act(async () => {
      window.location.hash = hash;
      // jsdom fires its navigation events asynchronously.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };

  beforeEach(() => {
    getAdminEvent.mockReset();
    getAdminEvent.mockResolvedValue(eventData);
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("reads the token from the fragment and leaves the URL alone", async () => {
    open("/admin/garden-dinner#token=host-token");
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    expect(getAdminEvent).toHaveBeenCalledWith("garden-dinner", "host-token");
    expect(url()).toBe("/admin/garden-dinner#token=host-token");
  });

  it("moves a legacy ?token= to the fragment, before the first request and without adding history", async () => {
    const urls: string[] = [];
    getAdminEvent.mockImplementation(async () => { urls.push(url()); return eventData; });
    const before = window.history.length;
    open("/admin/garden-dinner?token=host-token&utm=mail#sharing");
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });

    expect(urls).toEqual(["/admin/garden-dinner?utm=mail#token=host-token"]);
    expect(getAdminEvent).toHaveBeenCalledWith("garden-dinner", "host-token");
    expect(window.history.length).toBe(before);
  });

  it("prefers the fragment when a link has both", async () => {
    open("/admin/garden-dinner?token=old#token=host-token");
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });
    expect(getAdminEvent.mock.calls).toEqual([["garden-dinner", "host-token"]]);
    expect(url()).toBe("/admin/garden-dinner#token=host-token");
  });

  it("says the link doesn't work when there is no token", async () => {
    open("/admin/garden-dinner#sharing");
    expect(await screen.findByRole("heading", { name: "This admin link doesn't work" })).toBeInTheDocument();
    expect(getAdminEvent).not.toHaveBeenCalled();
  });

  it("puts the token back, and keeps unsaved edits, when the skip link replaces the fragment", async () => {
    open("/admin/garden-dinner#token=host-token");
    fireEvent.change(await screen.findByLabelText("Event name (required)"), { target: { value: "Renamed dinner" } });

    await changeHash("#main-content");

    await waitFor(() => expect(url()).toBe("/admin/garden-dinner#token=host-token"));
    expect(screen.getByLabelText("Event name (required)")).toHaveValue("Renamed dinner");
    expect(getAdminEvent).toHaveBeenCalledTimes(1);
  });

  it("starts afresh when the fragment changes to another token", async () => {
    open("/admin/garden-dinner#token=host-token");
    await screen.findByRole("heading", { level: 1, name: "Midsummer garden dinner" });

    const { ApiError } = await import("@/lib/api");
    getAdminEvent.mockRejectedValue(new ApiError("Invalid admin link", 403));
    await changeHash("#token=wrong");

    expect(await screen.findByRole("heading", { name: "This admin link doesn't work" })).toBeInTheDocument();
    expect(getAdminEvent).toHaveBeenLastCalledWith("garden-dinner", "wrong");
    expect(screen.queryByText("Midsummer garden dinner")).not.toBeInTheDocument();
  });
});
