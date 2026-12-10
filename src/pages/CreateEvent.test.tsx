import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import CreateEvent from "./CreateEvent";

const renderCreate = () =>
  render(
    <MemoryRouter>
      <CreateEvent />
    </MemoryRouter>,
  );

describe("CreateEvent sections", () => {
  it("presents the creation flow as four named sections in order", () => {
    renderCreate();

    expect(screen.getByRole("heading", { level: 1, name: "New event" })).toBeInTheDocument();
    const sectionHeadings = screen.getAllByRole("heading", { level: 2 });
    expect(sectionHeadings.map((heading) => heading.textContent)).toEqual([
      "Details",
      "Photo",
      "Bring list",
      "Privacy",
    ]);
    expect(screen.queryByText("More options")).not.toBeInTheDocument();
  });

  it("keeps each optional section independently discoverable", () => {
    renderCreate();

    expect(screen.queryByLabelText("Banner photo")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Photo" }));
    expect(screen.getByLabelText("Banner photo")).toBeInTheDocument();

    expect(screen.queryByText("Message for guests")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Bring list" }));
    expect(screen.getByText("Message for guests")).toBeInTheDocument();

    expect(screen.queryByText("Guest list")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Privacy/ }));
    expect(screen.getByText("Guest list")).toBeInTheDocument();
  });

  it("marks the two required fields in words and to assistive tech", () => {
    renderCreate();

    expect(screen.getByLabelText("Event name (required)")).toHaveAttribute("aria-required", "true");
    expect(screen.getByLabelText("Date (required)")).toHaveAttribute("aria-required", "true");
    expect(screen.getByLabelText("Location")).not.toHaveAttribute("aria-required");
  });

  it("explains an empty submit under each field and moves focus to the first", async () => {
    renderCreate();

    fireEvent.click(screen.getByRole("button", { name: "Create event" }));

    expect(await screen.findByText("Event name is required")).toBeInTheDocument();
    expect(screen.getByText("Date is required")).toBeInTheDocument();
    const name = screen.getByLabelText("Event name (required)");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAttribute("aria-describedby", "name-error");
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  it("docks the create button on phones and makes it the last row of the form from sm", () => {
    renderCreate();

    const actionBar = screen.getByRole("button", { name: "Create event" }).parentElement;
    expect(actionBar).toHaveClass("fixed", "bottom-0", "inset-x-0", "bg-background", "border-t", "sm:static");
    expect(actionBar).not.toHaveClass("hidden");
    expect(actionBar?.className).toContain("env(safe-area-inset-bottom)");
    expect(screen.getByText(/one guest link to share and one private link/)).toBeInTheDocument();
  });
});
