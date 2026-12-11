import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import MyEventsPage from "./MyEventsPage";
import { getMyEvents, saveMyEvent } from "@/lib/myEvents";

const renderPage = () =>
  render(
    <MemoryRouter>
      <MyEventsPage />
    </MemoryRouter>,
  );

const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
const recentPast = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);

describe("MyEventsPage", () => {
  beforeEach(() => localStorage.clear());

  it("says where the list lives in the sentence under a title that is only the title", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Your events$/);
    expect(screen.getByText(/saved on this device only/)).toBeInTheDocument();
    expect(screen.getByText("Nothing saved here yet")).toBeInTheDocument();
  });

  it("lists each event with Open dashboard and Copy guest link, and no admin link field", () => {
    saveMyEvent({ id: "e1", name: "Garden party", event_date: future, admin_token: "tok1", guest_link: "https://x.test/event/e1" });
    renderPage();

    const row = screen.getByRole("heading", { level: 2, name: "Garden party" }).closest("li") as HTMLElement;
    expect(within(row).getByRole("link", { name: /Open dashboard/ })).toHaveAttribute("href", expect.stringContaining("/admin/e1"));
    expect(within(row).getByRole("button", { name: /Copy guest link/ })).toBeInTheDocument();
    expect(screen.queryByText(/Copy admin link/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/past/)).not.toBeInTheDocument();
  });

  it("marks a past event in words", () => {
    saveMyEvent({ id: "e2", name: "Last week", event_date: recentPast, admin_token: "tok2", guest_link: "https://x.test/event/e2" });
    renderPage();
    expect(screen.getByText(/· past/)).toBeInTheDocument();
  });

  it("removes an event from the list only after confirming", async () => {
    saveMyEvent({ id: "e1", name: "Garden party", event_date: future, admin_token: "tok1", guest_link: "https://x.test/event/e1" });
    renderPage();

    fireEvent.keyDown(screen.getByRole("button", { name: "Options for Garden party" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Remove from this list/ }));
    expect(getMyEvents()).toHaveLength(1);

    fireEvent.click(await screen.findByRole("button", { name: "Remove from list" }));
    expect(getMyEvents()).toHaveLength(0);
    expect(screen.getByText("Nothing saved here yet")).toBeInTheDocument();
  });
});
