"use client";

import { useSearchParams } from "next/navigation";

/**
 * "The demo isn't available" after a failed demo sign-in (/?demo=unavailable). Read in the
 * browser, so the home page itself stays a static page that Amplify's CDN can serve.
 */
export function DemoNotice() {
  const demo = useSearchParams().get("demo");
  if (demo !== "unavailable") return null;
  return (
    <p role="status" className="mt-4 text-sm font-medium text-destructive">
      The demo isn&apos;t available right now. Please try again in a few minutes.
    </p>
  );
}
