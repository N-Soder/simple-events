import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";

import EventCreated from "./EventCreated";
import { rememberEmailNotice, type EmailNotice } from "@/lib/email";

const renderCreated = (notice: EmailNotice | null, state: unknown = null) => {
  rememberEmailNotice("e1", notice);
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: "/created", search: "?id=e1", hash: "#token=t1", state }]}
    >
      <EventCreated />
    </MemoryRouter>,
  );
};

describe("EventCreated email notice", () => {
  it("confirms where the links were emailed", () => {
    renderCreated({ address: "ada@example.com", status: "sent" });
    expect(screen.getByRole("status")).toHaveTextContent("We’ve emailed these links to ada@example.com.");
  });

  it("says so plainly when the email could not be sent", () => {
    for (const status of ["failed", "limited"] as const) {
      const { unmount } = renderCreated({ address: "ada@example.com", status });
      expect(screen.getByRole("status")).toHaveTextContent("We couldn’t send the email. Copy the links below instead.");
      unmount();
    }
  });

  it("shows nothing about email when none was requested", () => {
    renderCreated(null);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("ignores a notice left over from a different event, and one in history state", () => {
    rememberEmailNotice("another-event", { address: "ada@example.com", status: "sent" });
    render(
      <MemoryRouter
        initialEntries={[{ pathname: "/created", search: "?id=e1", hash: "#token=t1", state: { email: { address: "ada@example.com", status: "sent" } } }]}
      >
        <EventCreated />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("EventCreated links", () => {
  it("confirms once, and makes copying the guest link the main action", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderCreated(null);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your event is ready");
    expect(screen.queryByText("Event created")).not.toBeInTheDocument();
    const copy = screen.getByRole("button", { name: "Copy guest link" });
    expect(copy).not.toHaveClass("border");
    fireEvent.click(copy);
    await waitFor(() => expect(copy).toHaveTextContent("Copied"));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/event\/e1$/));
    expect(screen.getByRole("button", { name: "Copy admin link" })).toHaveClass("border");
  });

  it("offers the share sheet only where the browser has one", () => {
    const { unmount } = renderCreated(null);
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    unmount();

    Object.assign(navigator, { share: vi.fn().mockResolvedValue(undefined) });
    renderCreated(null);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(navigator.share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/\/event\/e1$/) }));
    delete (navigator as { share?: unknown }).share;
  });
});

describe("EventCreated admin link", () => {
  const Location = () => {
    const { search, hash } = useLocation();
    return <output data-testid="url">{search + hash}</output>;
  };
  const open = (search: string, hash: string) =>
    render(
      <MemoryRouter
        initialEntries={[{ pathname: "/created", search, hash, state: { password: "hunter2", embed: true } }]}
      >
        <EventCreated />
        <Location />
      </MemoryRouter>,
    );

  // A reload opens the same URL with the same history state, so these also
  // cover refreshing the page.
  it.each([
    ["the fragment", "?id=e1", "#token=t1"],
    ["a legacy query", "?id=e1&token=t1", ""],
  ])("takes the token from %s and keeps the password handed over in state", async (_from, search, hash) => {
    open(search, hash);
    await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent(/^\?id=e1#token=t1$/));
    expect(screen.getByRole("link", { name: /Open dashboard/ })).toHaveAttribute("href", "/admin/e1#token=t1");
    expect(screen.getByText(/\/event\/e1#hunter2$/)).toBeInTheDocument();
  });

  it("reports an incomplete link without a token", () => {
    open("?id=e1", "");
    expect(screen.getByRole("heading", { name: "This link is incomplete" })).toBeInTheDocument();
  });
});
