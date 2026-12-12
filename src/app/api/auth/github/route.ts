import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionCookieName, setSessionCookie, userFromSessionCookie, type SessionCookie } from "@/lib/backend";
import { GITHUB_STORAGE_KEY, safeNext } from "@/lib/github-auth";

// GET /api/auth/github?next=/app
// The last step of "Continue with GitHub". The browser client finished the sign-in and left the
// session in a page-readable cookie on our site. Here the server checks it with the backend, moves
// it into the same HTTP-only cookie email sign-in uses, and deletes the page-readable copy.
export async function GET(request: Request) {
  const here = new URL(request.url);
  const next = safeNext(here.searchParams.get("next"));
  const store = await cookies();

  const jarNames = findJarCookies(store.getAll().map((c) => c.name));
  const encoded = jarNames.map((name) => store.get(name)?.value ?? "").join("");
  const session = sessionFromJar(encoded);

  // Always remove the page-readable copy, whatever happens next.
  for (const name of jarNames) {
    store.set(name, "", { path: "/", sameSite: "lax", secure: name.startsWith("__"), maxAge: 0 });
  }

  const user = session ? await userFromSessionCookie(session) : null;
  if (!session || !user) {
    return NextResponse.redirect(new URL("/signin?notice=github_failed", request.url), 303);
  }

  await setSessionCookie(session);
  return NextResponse.redirect(new URL(next, request.url), 303);
}

/** The browser client's session cookie: `__Host-ps-github.session`, or split into `.0`, `.1`, ... */
function findJarCookies(names: string[]) {
  for (const base of [`__Host-${GITHUB_STORAGE_KEY}.session`, `${GITHUB_STORAGE_KEY}.session`]) {
    if (names.includes(base)) return [base];
    const chunks: string[] = [];
    for (let i = 0; i < 10 && names.includes(`${base}.${i}`); i++) chunks.push(`${base}.${i}`);
    if (chunks.length > 0) return chunks;
  }
  return [];
}

type JarEntry = { value: string; expires?: number };

/** Reads the backend's session cookie out of the browser client's jar (base64url JSON). */
function sessionFromJar(encoded: string): SessionCookie | null {
  if (!encoded) return null;
  let jar: Record<string, JarEntry>;
  try {
    jar = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const now = Date.now();
  for (const [name, entry] of Object.entries(jar ?? {})) {
    if (!isSessionCookieName(name) || typeof entry?.value !== "string" || !entry.value) continue;
    if (entry.expires !== undefined && entry.expires <= now) continue;
    let value = entry.value;
    try {
      value = decodeURIComponent(value);
    } catch {
      // Keep the value as it came.
    }
    return {
      name,
      value,
      options: {
        httpOnly: true,
        secure: name.startsWith("__"),
        sameSite: "lax",
        path: "/",
        maxAge: entry.expires ? Math.floor((entry.expires - now) / 1000) : undefined,
      },
    };
  }
  return null;
}
