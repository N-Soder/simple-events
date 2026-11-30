import { deleteUploadIfUnreferenced, uploadKeyOf } from "../../server/banners";
import { purgeOldSends } from "../../server/email/limits";
import { purgeRateLimits } from "../../server/rateLimit";

interface Env {
  DB: D1Database;
  R2: R2Bucket;
}

// Keep in step with RETENTION_DAYS in src/lib/myEvents.ts, which tells hosts
// when their event will be removed.
const RETENTION_DAYS = 90;

// Grace period before an unreferenced R2 object is considered orphaned. This
// protects banners uploaded moments before their event row is created.
const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runCleanup(env));
  },
};

async function runCleanup(env: Env): Promise<void> {
  // Each step runs whatever happened to the others: a failure deleting events or
  // listing R2 must not hold up the purges the privacy notice promises.
  const steps: Array<[name: string, run: () => Promise<void>]> = [
    ["delete expired events", () => deleteExpiredEvents(env)],
    ["sweep orphaned banners", () => sweepOrphanedBanners(env)],
    ["purge email send records", () => purgeEmailSends(env)],
    ["purge rate limit counters", () => purgeCounters(env)],
  ];
  const failed: string[] = [];
  const errors: unknown[] = [];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      console.error(`Cleanup step failed (${name}):`, error);
      failed.push(name);
      errors.push(error);
    }
  }
  // Rethrown so the cron run is recorded as failed.
  if (errors.length > 0) throw new AggregateError(errors, `Cleanup failed: ${failed.join(", ")}`);
}

async function purgeEmailSends(env: Env): Promise<void> {
  const purged = await purgeOldSends(env.DB);
  if (purged > 0) console.log(`Cleanup complete: purged ${purged} email send record(s).`);
}

async function purgeCounters(env: Env): Promise<void> {
  const counters = await purgeRateLimits(env.DB);
  if (counters > 0) console.log(`Cleanup complete: purged ${counters} rate limit counter(s).`);
}

async function deleteExpiredEvents(env: Env): Promise<void> {
  // date() is NULL for a month or day that is out of range ('2020-99-99'), so
  // those rows, written before dates were validated, are compared as text. Both
  // sides are YYYY-MM-DD, so one that reads as later than the cutoff is kept,
  // and anything not in that shape is left alone.
  const cutoff = `date('now', '-${RETENTION_DAYS} days')`;
  const { results } = await env.DB.prepare(
    `SELECT id, banner_url FROM events
     WHERE date(event_date) < ${cutoff}
        OR (date(event_date) IS NULL
            AND event_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
            AND event_date < ${cutoff})`
  ).all<{ id: string; banner_url: string | null }>();

  if (!results || results.length === 0) {
    console.log("Cleanup: no expired events found.");
    return;
  }

  // Batch deletes in groups of 100 to stay within D1 parameter limits. Children
  // are deleted explicitly (and atomically per batch) rather than relying on
  // ON DELETE CASCADE being enabled.
  const ids = results.map((e) => e.id);
  const BATCH_SIZE = 100;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = ids.slice(i, i + BATCH_SIZE);
    const placeholders = batch.map(() => "?").join(", ");
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM bring_commitments WHERE event_id IN (${placeholders})`).bind(...batch),
      env.DB.prepare(`DELETE FROM bring_list_items WHERE event_id IN (${placeholders})`).bind(...batch),
      env.DB.prepare(`DELETE FROM rsvps WHERE event_id IN (${placeholders})`).bind(...batch),
      env.DB.prepare(`DELETE FROM events WHERE id IN (${placeholders})`).bind(...batch),
    ]);
  }

  // Banners go after the rows, one event at a time, and only when no surviving
  // event still points at the same upload (see deleteUploadIfUnreferenced).
  for (const e of results) {
    await deleteUploadIfUnreferenced(env.DB, env.R2, e.banner_url, []);
  }

  console.log(`Cleanup complete: deleted ${ids.length} expired event(s).`);
}

// Remove R2 objects that no event references (e.g. banners uploaded during an
// abandoned "create event" flow), skipping anything uploaded very recently.
async function sweepOrphanedBanners(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT banner_url FROM events WHERE banner_url IS NOT NULL"
  ).all<{ banner_url: string }>();

  const referenced = new Set(
    (results ?? []).map((e) => uploadKeyOf(e.banner_url)).filter((k): k is string => k !== null)
  );

  const cutoff = Date.now() - ORPHAN_GRACE_MS;
  let cursor: string | undefined;
  let deleted = 0;

  do {
    const listing = await env.R2.list({ cursor });
    for (const obj of listing.objects) {
      if (referenced.has(obj.key)) continue;
      if (obj.uploaded.getTime() >= cutoff) continue; // too recent, may be mid-create
      try {
        await env.R2.delete(obj.key);
        deleted++;
      } catch (err) {
        console.error(`Orphan R2 delete failed for key ${obj.key}:`, err);
      }
    }
    cursor = listing.truncated ? listing.cursor : undefined;
  } while (cursor);

  if (deleted > 0) console.log(`Cleanup complete: removed ${deleted} orphaned banner(s).`);
}
