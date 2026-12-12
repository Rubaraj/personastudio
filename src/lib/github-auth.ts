// Shared by the browser (starting and finishing a GitHub sign-in) and the server (reading the result).

/**
 * The storage key of the browser client that runs the GitHub sign-in. The client keeps the
 * session it gets in a short-lived cookie under this name, and our server moves it into the
 * HTTP-only session cookie straight away (`/api/auth/github`).
 */
export const GITHUB_STORAGE_KEY = "ps-github";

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
