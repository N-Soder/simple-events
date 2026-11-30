import { vi } from "vitest";

describe("rate limited requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("passes our own message on, and has one for a 429 that isn't JSON", async () => {
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Try again in 5 minutes." }), { status: 429 }))
      .mockImplementation(async () => new Response("<html>1015</html>", { status: 429 })));
    const { submitRsvp, uploadBanner } = await import("./api");
    const rsvp = { event_id: "e", guest_name: "Ada", adults: 1, kids: 0 };

    await expect(submitRsvp(rsvp)).rejects.toMatchObject({ status: 429, message: "Try again in 5 minutes." });
    await expect(submitRsvp(rsvp)).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/^Too many requests/) });
    await expect(uploadBanner(new File(["x"], "b.webp"))).rejects.toThrow(/^Too many requests/);
  });
});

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
