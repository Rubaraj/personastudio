import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import {
  createServerAdmin,
  createServerAuth,
  defaultChainCredentialsProvider,
} from "@aws-amplifygen3/auth-js/server";
import type { Database } from "@/lib/db.types";

// The backend's address and publishable key. Local runs and every deployment set both.
// The publishable key only grants `anon` (or the signed-in user's role), so row level
// security in the database decides what each request may see.
function backendUrl() {
  const url = process.env.AMPLIFY_BACKEND_URL;
  if (!url) throw new Error("AMPLIFY_BACKEND_URL is not set");
  return url;
}

function publishableKey() {
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!key) throw new Error("AMPLIFY_BACKEND_PUBLISHABLE_KEY is not set");
  return key;
}

export type SessionCookie = {
  name: string;
  value: string;
  options: {
    httpOnly: boolean;
    secure: boolean;
    sameSite: "lax";
    path: string;
    maxAge?: number;
  };
};

/** True for the backend's session cookie under any of its names (local or deployed). */
export function isSessionCookieName(name: string) {
  return name.endsWith("amplifygen3.session_token");
}

/**
 * Posts to a backend auth endpoint that starts a session (sign-in or sign-up) and
 * returns the session cookie to set on our own response, or an error code.
 */
async function startSession(
  path: "/auth/sign-in/email" | "/auth/sign-up/email",
  body: Record<string, string>,
): Promise<{ cookie: SessionCookie } | { error: string }> {
  const url = backendUrl();
  let answer: Response;
  try {
    answer = await fetch(`${url}${path}`, {
      method: "POST",
      headers: {
        apikey: publishableKey(),
        "content-type": "application/json",
        origin: new URL(url).origin,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { error: "BACKEND_UNREACHABLE" };
  }

  if (!answer.ok) {
    const payload = (await answer.json().catch(() => ({}))) as { code?: string };
    return { error: String(payload.code ?? answer.status) };
  }

  for (const line of answer.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";");
    const name = pair.slice(0, pair.indexOf("=")).trim();
    const value = pair.slice(pair.indexOf("=") + 1);
    // A deployed backend first clears stale variants with an empty value: skip those.
    if (!isSessionCookieName(name) || !value) continue;
    const maxAge = attributes
      .find((a) => a.trim().toLowerCase().startsWith("max-age="))
      ?.split("=")[1];
    return {
      cookie: {
        name,
        // Next.js encodes cookie values again, so decode the backend's encoding first.
        value: decodeURIComponent(value),
        options: {
          httpOnly: true,
          secure: name.startsWith("__"),
          sameSite: "lax",
          path: "/",
          maxAge: Number(maxAge) || undefined,
        },
      },
    };
  }
  return { error: "NO_SESSION_COOKIE" };
}

export function signInOnServer(email: string, password: string) {
  return startSession("/auth/sign-in/email", { email, password });
}

export function signUpOnServer(name: string, email: string, password: string) {
  return startSession("/auth/sign-up/email", { name, email, password });
}

/** Posts to a backend auth endpoint that starts no session. Returns ok or an error code. */
async function postAuth(
  path: "/auth/request-password-reset" | "/auth/reset-password",
  body: Record<string, string>,
): Promise<{ ok: true } | { error: string }> {
  const url = backendUrl();
  let answer: Response;
  try {
    answer = await fetch(`${url}${path}`, {
      method: "POST",
      headers: {
        apikey: publishableKey(),
        "content-type": "application/json",
        origin: new URL(url).origin,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { error: "BACKEND_UNREACHABLE" };
  }
  if (answer.ok) return { ok: true };
  const payload = (await answer.json().catch(() => ({}))) as { code?: string };
  return { error: String(payload.code ?? answer.status) };
}

/**
 * Asks the backend to email a "Reset your password" link. The link opens `redirectTo`
 * (a page on a trusted origin) with `?token=` added. The backend answers the same way
 * for an unknown address, so this never reveals whether an account exists.
 */
export function requestPasswordResetOnServer(email: string, redirectTo: string) {
  return postAuth("/auth/request-password-reset", { email, redirectTo });
}

/** Sets a new password with the token from the emailed link. Ends the user's other sessions. */
export function resetPasswordOnServer(token: string, newPassword: string) {
  return postAuth("/auth/reset-password", { token, newPassword });
}

/**
 * Ends the session on the backend, for every session cookie the browser holds (after switching
 * accounts it can hold more than one). Best effort: the caller deletes the cookies either way.
 */
export async function signOutOnServer() {
  const store = await cookies();
  const sessions = store.getAll().filter((c) => isSessionCookieName(c.name) && c.value);
  if (sessions.length === 0) return;
  const url = backendUrl();
  await Promise.all(
    sessions.map((session) =>
      fetch(`${url}/auth/sign-out`, {
        method: "POST",
        headers: {
          apikey: publishableKey(),
          origin: new URL(url).origin,
          cookie: `${session.name}=${encodeURIComponent(session.value)}`,
        },
        cache: "no-store",
      }).catch(() => undefined),
    ),
  );
}

/**
 * Deletes a sign-in account for good, through the server-side admin API (signed like the
 * service client, never from the browser). Their sessions end with it. Our own rows are
 * removed first, by `delete_my_account_data`.
 */
export async function deleteSignInAccount(userId: string): Promise<{ ok: true } | { error: string }> {
  const admin = createServerAdmin({
    baseUrl: `${backendUrl()}/auth`,
    awsCredentialsProvider: defaultChainCredentialsProvider("personastudio-server"),
  });
  const { error } = await admin.deleteUser({ userId });
  return error ? { error: error.code ?? error.message ?? "unknown" } : { ok: true };
}

/** Sets the session cookie on the outgoing response (Server Functions and Route Handlers only). */
export async function setSessionCookie(cookie: SessionCookie) {
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

/** Deletes every variant of the session cookie (Server Functions and Route Handlers only). */
export async function clearSessionCookie() {
  const store = await cookies();
  for (const c of store.getAll()) {
    if (isSessionCookieName(c.name)) {
      store.set(c.name, "", {
        httpOnly: true,
        secure: c.name.startsWith("__"),
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }
  }
}

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  /** Short-lived JWT for querying the backend as this user. Never send it to the browser. */
  accessToken: string;
};

/** Reads the signed-in user from the request's session cookie, or null. */
export async function readCurrentUser(): Promise<CurrentUser | null> {
  // Reading a session checks the clock (token expiry), so it must wait for a real request.
  await connection();
  const store = await cookies();
  if (!store.getAll().some((c) => isSessionCookieName(c.name))) return null;
  return userFromCookies(store);
}

/** The user behind a session cookie we just received (sign-in or sign-up), or null. */
export function userFromSessionCookie(cookie: SessionCookie): Promise<CurrentUser | null> {
  return userFromCookies({ [cookie.name]: cookie.value });
}

async function userFromCookies(
  source: Parameters<typeof createServerAuth>[0]["cookies"],
): Promise<CurrentUser | null> {
  const auth = createServerAuth({
    baseUrl: `${backendUrl()}/auth`,
    publishableKey: publishableKey(),
    cookies: source,
  });
  const { data, error } = await auth.getSession();
  const session = data?.session;
  if (error || !session) return null;
  return {
    id: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "",
    accessToken: session.access_token,
  };
}

/** A database client that acts as the given user, so row level security applies. */
export function clientAs(user: CurrentUser) {
  return createClient<Database>(backendUrl(), publishableKey(), {
    webTokenProvider: () => user.accessToken,
  });
}

/**
 * A database client with no user (the `anon` role). `uncached` skips Next.js's own cache of
 * the HTTP request: needed inside a "use cache" function, which otherwise keeps the old answer
 * after the cached function itself has refreshed.
 */
export function anonClient({ uncached = false } = {}) {
  return createClient<Database>(
    backendUrl(),
    publishableKey(),
    uncached ? { global: { fetch: (input, init) => globalThis.fetch(input, { ...init, cache: "no-store" }) } } : undefined,
  );
}

let service: ReturnType<typeof createClient<Database>> | null = null;

/**
 * A database client as `service_role`, which BYPASSES row level security. It signs with the
 * server's AWS role (deployed) or placeholder credentials (local stack); there is no key.
 *
 * Only for writes nobody may make through the Data API (transcripts, scorecards) and for
 * reading a persona's hidden instructions to play it. Always prove access first with the
 * user's own client (`clientAs`), whose row level security says what the user may touch.
 */
export function serviceClient() {
  service ??= createClient<Database>(backendUrl(), {
    awsCredentialsProvider: defaultChainCredentialsProvider("personastudio-server"),
  });
  return service;
}
