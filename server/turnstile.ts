const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
// The check runs before anything is saved, so a stalled one must not hang the request.
const TIMEOUT_MS = 5_000;

// Cloudflare's documented always-pass testing secrets. Their responses carry
// placeholder hostname and action values, so the two extra comparisons are
// skipped for them (local development only). Success is still required.
const ALWAYS_PASS_TEST_SECRETS = new Set([
  "1x0000000000000000000000000000000AA",
  "1x0000000000000000000000000000000AB",
]);

export interface TurnstileExpectation {
  /** The hostname the widget was served from: the request's own hostname. */
  hostname: string;
  /** The action the widget was rendered with ("create" or "rsvp"). */
  action: string;
}

/**
 * Check a Turnstile token. Fails closed: a missing secret, a missing token, a
 * network error, or a token issued for another hostname or action all count as
 * a failed check.
 */
export async function verifyTurnstile(
  secret: string | undefined,
  token: unknown,
  ip: string | null,
  expected: TurnstileExpectation,
): Promise<boolean> {
  if (!secret || typeof token !== "string" || token === "" || token.length > 2048) return false;

  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);

  try {
    const response = await fetch(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean; hostname?: string; action?: string };
    if (result.success !== true) return false;
    if (ALWAYS_PASS_TEST_SECRETS.has(secret)) return true;
    return (
      typeof result.hostname === "string" &&
      result.hostname.toLowerCase() === expected.hostname.toLowerCase() &&
      result.action === expected.action
    );
  } catch {
    return false;
  }
}
