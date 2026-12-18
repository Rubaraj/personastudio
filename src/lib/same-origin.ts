// Is this POST coming from another website? Browsers say where a request came from in
// Sec-Fetch-Site (modern browsers) and Origin (every POST). A form on another site that posts
// to us would show "cross-site" or a foreign Origin, so we refuse it. Requests with neither
// header (curl, server-to-server) aren't from a browser, so they can't carry a visitor along.
// Pure (no Next.js imports), so scripts/ can test it.

export function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return true;
  return false;
}
