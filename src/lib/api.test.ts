import { vi } from "vitest";

describe("getConfig", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("treats a failed request as email off, and asks again next time", async () => {
    vi.resetModules();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(new Response(JSON.stringify({ emailEnabled: true, turnstileSiteKey: "site-key" })));
    vi.stubGlobal("fetch", fetchMock);
    const { getConfig } = await import("./api");

    expect(await getConfig()).toEqual({ emailEnabled: false, turnstileSiteKey: null });
    expect(await getConfig()).toEqual({ emailEnabled: true, turnstileSiteKey: "site-key" });
    // A good answer is kept for the rest of the page's life.
    expect(await getConfig()).toEqual({ emailEnabled: true, turnstileSiteKey: "site-key" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("secrets from links", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("go in headers, not the URL", async () => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const { getAdminEvent, getRsvpByManageCode } = await import("./api");

    await getAdminEvent("e1", "tok");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin?id=e1", expect.objectContaining({
      headers: expect.objectContaining({ "X-Admin-Token": "tok" }),
    }));
    await getRsvpByManageCode("e1", "r1", "code");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/rsvp/manage?event_id=e1&rsvp_id=r1", expect.objectContaining({
      headers: expect.objectContaining({ "X-Manage-Code": "code" }),
    }));
  });

  it("are rejected as an invalid link when they cannot be a header", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { getAdminEvent } = await import("./api");
    await expect(getAdminEvent("e1", "abc\u2026")).rejects.toMatchObject({ status: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });
});
