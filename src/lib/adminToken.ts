import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * The admin token lives in the URL fragment, which browsers never send to a
 * server, so it stays out of request logs and Referer headers.
 */
export function adminTokenHash(token: string): string {
  return `#token=${encodeURIComponent(token)}`;
}

export function adminPath(id: string, token: string): string {
  return `/admin/${id}${adminTokenHash(token)}`;
}

const tokenIn = (params: string) => new URLSearchParams(params).get("token") ?? "";

/**
 * Read the admin token from the URL: the fragment first, then `?token=`, which
 * is where links made before the fragment existed carry it. A legacy URL is
 * rewritten to the fragment form straight away.
 *
 * In-page anchors (the skip link in index.html) replace the fragment while the
 * page stays mounted. The last token seen for this `eventId` is kept and put
 * back, so a later reload or bookmark still works.
 *
 * `migrating` is true until a legacy URL has been rewritten. Hold back any
 * request until then, or it carries the token in its Referer.
 */
export function useAdminToken(eventId: string): { token: string; migrating: boolean } {
  const location = useLocation();
  const navigate = useNavigate();

  const hashToken = tokenIn(location.hash.slice(1));
  const urlToken = hashToken || tokenIn(location.search);

  const [held, setHeld] = useState({ eventId, token: urlToken });
  if (urlToken && (held.eventId !== eventId || held.token !== urlToken)) {
    setHeld({ eventId, token: urlToken });
  }
  const token = urlToken || (held.eventId === eventId ? held.token : "");

  const migrating = !!token && new URLSearchParams(location.search).has("token");

  useEffect(() => {
    if (!token || (hashToken && !migrating)) return;
    const search = new URLSearchParams(location.search);
    search.delete("token");
    navigate(
      { pathname: location.pathname, search: search.toString(), hash: adminTokenHash(token) },
      { replace: true, state: location.state },
    );
  }, [token, hashToken, migrating, location, navigate]);

  return { token, migrating };
}
