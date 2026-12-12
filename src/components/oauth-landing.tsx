"use client";

import { useEffect, useSyncExternalStore } from "react";
import { githubAuthClient } from "@/lib/browser-auth";

const LANDING = ["amplifygen3_resume", "amplifygen3_code"];

function isLanding() {
  const params = new URLSearchParams(window.location.search);
  return LANDING.some((name) => params.has(name));
}

const noSubscription = () => () => {};

/**
 * After GitHub, the backend sends the browser back to our home page with a one-time handle.
 * Creating the client here finishes the sign-in and moves on to `/api/auth/github`.
 */
export function OAuthLanding() {
  // False on the server and on normal visits; true only on the page GitHub sent back to.
  const finishing = useSyncExternalStore(noSubscription, isLanding, () => false);

  useEffect(() => {
    if (!finishing) return;
    if (!githubAuthClient()) {
      window.location.replace("/signin?notice=github_failed");
      return;
    }
    // If the client couldn't go on by itself (a refused or expired handle), don't leave the user stuck.
    const fallback = window.setTimeout(() => window.location.replace("/signin?notice=github_failed"), 15000);
    return () => window.clearTimeout(fallback);
  }, [finishing]);

  if (!finishing) return null;
  return (
    <div
      role="status"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 text-sm text-muted-foreground"
    >
      Finishing GitHub sign-in…
    </div>
  );
}
