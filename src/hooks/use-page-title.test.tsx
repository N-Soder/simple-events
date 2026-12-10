import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { usePageTitle, withSiteName } from "./use-page-title";

describe("usePageTitle", () => {
  afterEach(() => {
    document.title = "Simple Events";
  });

  it("sets the title while mounted and restores the previous one after", () => {
    document.title = "Simple Events";
    const { unmount } = renderHook(() => usePageTitle(withSiteName("Your events")));
    expect(document.title).toBe("Your events · Simple Events");
    unmount();
    expect(document.title).toBe("Simple Events");
  });

  it("leaves a server-written title alone until there is something to replace it with", () => {
    document.title = "Park picnic";
    const { rerender } = renderHook(({ title }) => usePageTitle(title), {
      initialProps: { title: undefined as string | undefined },
    });
    expect(document.title).toBe("Park picnic");
    rerender({ title: "Park  picnic\n" });
    expect(document.title).toBe("Park picnic");
  });
});
