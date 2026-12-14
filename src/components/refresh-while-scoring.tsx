"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * On the "Scoring your conversation…" screen: asks the server again every few seconds, so
 * the scorecard appears by itself when it's ready (the server may be scoring a voice call
 * that ended a moment ago). Gives up after two minutes; "Check again" still works.
 */
export function RefreshWhileScoring({ every = 3000, forMs = 120_000 }: { every?: number; forMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started > forMs) window.clearInterval(timer);
      else router.refresh();
    }, every);
    return () => window.clearInterval(timer);
  }, [router, every, forMs]);
  return null;
}
