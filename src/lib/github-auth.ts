// Shared by the browser (starting and finishing a GitHub sign-in) and the server (reading the result).

/**
 * The storage key of the browser client that runs the GitHub sign-in. The client keeps the
 * session it gets in a short-lived cookie under this name, and our server moves it into the
 * HTTP-only session cookie straight away (`/api/auth/github`).
 */
export const GITHUB_STORAGE_KEY = "ps-github";

// Every query parameter the backend client may land on our home page with: a one-time code or
// resume handle, and the markers that travel with them (or arrive alone, when the sign-in was
// cancelled before a code was given).
const HANDLES = ["amplifygen3_resume", "amplifygen3_code"];
const MARKERS = ["amplifygen3_mode", "amplifygen3_challenge", "amplifygen3_return"];

export type Landing = "none" | "finish" | "failed";

/** What a home-page load is: a normal visit, a sign-in to finish, or one that already failed. */
export function landingKind(search: string): Landing {
  const params = new URLSearchParams(search);
  const handle = HANDLES.some((name) => params.has(name));
  if (!handle && !MARKERS.some((name) => params.has(name))) return "none";
  // Cancelled at GitHub, or refused before a code was given: nothing to finish.
  if (!handle && params.has("error")) return "failed";
  return "finish";
}

/** Our route that finishes the sign-in on the server. `next` is where the user goes after it. */
export function githubFinishUrl(origin: string, next: string) {
  const url = new URL("/api/auth/github", origin);
  url.searchParams.set("next", safeNext(next));
  return url.toString();
}

/** Only a path on our own site, so the sign-in can never send someone to another website. */
export function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) {
    return "/app";
  }
  return next;
}
