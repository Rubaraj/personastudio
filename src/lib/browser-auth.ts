"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";
import { GITHUB_STORAGE_KEY } from "@/lib/github-auth";

let client: ReturnType<typeof createClient> | null = null;

/**
 * The browser client used only for GitHub sign-in. It runs in token mode and keeps the session in
 * a cookie on our own site, which our server reads once and replaces with an HTTP-only cookie.
 * Created on first use: creating it on a page that GitHub sent back to finishes the sign-in.
 */
export function githubAuthClient() {
  const url = process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL;
  const key = process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  client ??= createClient(url, key, {
    auth: { authMode: "token", sessionStore: "cookie", storageKey: GITHUB_STORAGE_KEY },
  });
  return client;
}
