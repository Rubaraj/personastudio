"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BrandLoader } from "@/components/ui/loader";
import { githubAuthClient } from "@/lib/browser-auth";
import { landingKind, type Landing } from "@/lib/github-auth";

const readLanding = () => landingKind(window.location.search);
const noSubscription = () => () => {};
const failed = () => window.location.replace("/signin?notice=github_failed");

/**
 * After GitHub, the backend sends the browser back to our home page with a one-time handle.
 * Creating the client here finishes the sign-in and moves on to `/api/auth/github`.
 */
export function OAuthLanding() {
  // "none" on the server and on normal visits. The client removes its parameters from the
  // address bar as soon as it starts, so what this page load was is kept once seen: the overlay
  // and the fallback below must outlive that.
  const seen = useSyncExternalStore(noSubscription, readLanding, () => "none" as const);
  const [landing, setLanding] = useState<Landing>("none");
  if (seen !== "none" && landing === "none") setLanding(seen);

  useEffect(() => {
    if (landing === "none") return;
    if (landing === "failed" || !githubAuthClient()) {
      failed();
      return;
    }
    // If the client couldn't go on by itself (a refused or expired handle), don't leave the user stuck.
    const fallback = window.setTimeout(failed, 15000);
    return () => window.clearTimeout(fallback);
  }, [landing]);

  if (landing === "none") return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/90 px-4 backdrop-blur-sm">
      <BrandLoader
        label="Finishing GitHub sign-in…"
        hint="Verifying your session securely."
        className="w-full max-w-sm bg-card shadow-lg"
      />
    </div>
  );
}
