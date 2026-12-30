/**
 * CSRF protection for mutating requests (Route Handlers).
 * Verifies that Origin (or Referer) matches the request's Host.
 * Requests without an Origin/Referer header are allowed (non-browser clients);
 * browsers always send Origin for cross-site POSTs, and same-origin requests
 * must match the Host.
 */

function sameOriginValue(value: string, host: string): boolean {
  try {
    return new URL(value).host === host;
  } catch {
    return false;
  }
}

/** Returns true when the request passes the Origin/Host check. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const host = new URL(request.url).host;

  if (origin) return sameOriginValue(origin, host);
  if (referer) return sameOriginValue(referer, host);
  return true;
}

/** Returns a ready-to-return 403 response when the Origin/Host check fails. */
export function csrfFailure(request: Request): boolean {
  return !isSameOrigin(request);
}
