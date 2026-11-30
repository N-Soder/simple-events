-- Fixed-window counters for the abuse limits in server/rateLimit.ts. `key` is a
-- keyed HMAC of the limit, the window and the caller's network, so no IP address
-- is ever stored. WITHOUT ROWID and no extra index, so each counted request is
-- one row written and a blocked one is none.
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL -- Unix seconds
) WITHOUT ROWID;

-- The random HMAC key for each UTC day. Once the nightly cleanup deletes it, that
-- day's counter keys can no longer be matched to an address.
CREATE TABLE rate_limit_salts (
  day TEXT PRIMARY KEY, -- YYYY-MM-DD, UTC
  salt TEXT NOT NULL
) WITHOUT ROWID;
