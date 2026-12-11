import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Section from "./Section";

describe("Section", () => {
  it("is a region labelled by its heading, with its description and action", () => {
    render(
      <Section title="Bring list" titleId="bring-heading" description="Who brings what." action={<button type="button">Toggle</button>}>
        <p>Body</p>
      </Section>,
    );
    const region = screen.getByRole("region", { name: "Bring list" });
    expect(region).toHaveAttribute("aria-labelledby", "bring-heading");
    expect(screen.getByRole("heading", { level: 2, name: "Bring list" })).toHaveAttribute("id", "bring-heading");
    expect(screen.getByText("Who brings what.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle" })).toBeInTheDocument();
    expect(screen.getByText("Body")).toBeInTheDocument();
  });

  it("folds its body away behind the heading when collapsible", () => {
    const Harness = () => {
      const [open, setOpen] = useState(false);
      return (
        <Section title="Privacy" description="Who sees what." collapsible={{ open, onOpenChange: setOpen }}>
          <p>Hidden settings</p>
        </Section>
      );
    };
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Privacy" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAccessibleDescription("Who sees what.");
    expect(screen.queryByText("Hidden settings")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Hidden settings")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Privacy");
  });
});
