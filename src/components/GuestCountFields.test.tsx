import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import GuestCountFields from "./GuestCountFields";

const TestHarness = ({ initialAdults = 1, initialKids = 0 }) => {
  const [adults, setAdults] = useState(initialAdults);
  const [kids, setKids] = useState(initialKids);

  return (
    <>
      <GuestCountFields
        adults={adults}
        kids={kids}
        onAdultsChange={setAdults}
        onKidsChange={setKids}
      />
      <output aria-label="Party size">{adults} adults, {kids} kids</output>
    </>
  );
};

describe("GuestCountFields", () => {
  it("starts with one adult and no kids, with both counters visible", () => {
    render(<TestHarness />);

    expect(screen.getByRole("spinbutton", { name: "Adults" })).toHaveValue("1");
    expect(screen.getByRole("spinbutton", { name: "Kids" })).toHaveValue("0");
    expect(screen.getByRole("button", { name: "Remove one adult" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove one kid" })).toBeDisabled();
  });

  it("lets guests add kids and reduce the count back to zero", () => {
    render(<TestHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Add one kid" }));
    expect(screen.getByLabelText("Party size")).toHaveTextContent("1 adults, 1 kids");

    fireEvent.click(screen.getByRole("button", { name: "Remove one kid" }));
    expect(screen.getByRole("spinbutton", { name: "Kids" })).toHaveValue("0");
    expect(screen.getByLabelText("Party size")).toHaveTextContent("1 adults, 0 kids");
  });

  it("allows clearing and replacing a count without snapping back while typing", () => {
    render(<TestHarness initialAdults={4} initialKids={2} />);
    const kidsField = screen.getByRole("spinbutton", { name: /kids/i });

    fireEvent.change(kidsField, { target: { value: "" } });
    expect(kidsField).toHaveValue("");
    expect(screen.getByLabelText("Party size")).toHaveTextContent("4 adults, 0 kids");

    fireEvent.change(kidsField, { target: { value: "3" } });
    fireEvent.blur(kidsField);
    expect(kidsField).toHaveValue("3");
    expect(screen.getByLabelText("Party size")).toHaveTextContent("4 adults, 3 kids");
  });

  it("normalizes empty fields on blur and keeps party sizes valid", () => {
    render(<TestHarness initialAdults={4} initialKids={2} />);
    const adults = screen.getByRole("spinbutton", { name: "Adults" });
    const kidsField = screen.getByRole("spinbutton", { name: /kids/i });

    fireEvent.change(adults, { target: { value: "" } });
    fireEvent.blur(adults);
    fireEvent.change(kidsField, { target: { value: "" } });
    fireEvent.blur(kidsField);

    expect(adults).toHaveValue("1");
    expect(kidsField).toHaveValue("0");
    expect(screen.getByLabelText("Party size")).toHaveTextContent("1 adults, 0 kids");
  });

  it("supports keyboard steps and caps typed and stepped counts at 50", () => {
    render(<TestHarness initialAdults={49} />);
    const adults = screen.getByRole("spinbutton", { name: "Adults" });
    const kidsField = screen.getByRole("spinbutton", { name: /kids/i });

    fireEvent.keyDown(adults, { key: "ArrowUp" });
    expect(adults).toHaveValue("50");
    expect(screen.getByRole("button", { name: "Add one adult" })).toBeDisabled();
    fireEvent.keyDown(adults, { key: "ArrowUp" });
    expect(adults).toHaveValue("50");
    fireEvent.keyDown(kidsField, { key: "ArrowDown" });
    expect(kidsField).toHaveValue("0");

    fireEvent.change(kidsField, { target: { value: "99" } });
    fireEvent.blur(kidsField);
    expect(kidsField).toHaveValue("50");
    fireEvent.change(kidsField, { target: { value: "-2" } });
    expect(kidsField).toHaveValue("50");
  });
});
