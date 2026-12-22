"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "cn";

type SessionState = { signedIn: boolean; demo: boolean };

// One request per page load, shared by every link that asks.
let pending: Promise<SessionState> | null = null;
function readSession() {
  pending ??= fetch("/api/auth/session", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<SessionState>) : { signedIn: false, demo: false }))
    .catch(() => ({ signedIn: false, demo: false }));
  return pending;
}

/** Whether this browser is signed in, or null while we don't know yet (shows "Sign in" until then). */
export function useSession() {
  const [state, setState] = useState<SessionState | null>(null);
  useEffect(() => {
    let live = true;
    readSession().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);
  return state;
}

/**
 * "Sign in" on the public pages, or "Dashboard" for someone already signed in. Without this the
 * logo looked like it signed people out: the public pages always offered "Sign in".
 */
export function AccountLink({
  className,
  onClick,
}: {
  className?: string;
  onClick?: () => void;
}) {
  const session = useSession();
  const signedIn = session?.signedIn ?? false;
  return (
    <Link href={signedIn ? "/app" : "/signin"} onClick={onClick} className={cn(className)}>
      {signedIn ? "Dashboard" : "Sign in"}
    </Link>
  );
}

/** Under the demo buttons: opening the demo swaps a signed-in visitor's own session for the demo's. */
export function DemoSwitchNote() {
  const session = useSession();
  if (!session?.signedIn || session.demo) return null;
  return (
    <p role="note" className="mt-4 text-sm text-muted-foreground">
      You&apos;re signed in to your own account. Trying the demo signs you out of it;{" "}
      <Link href="/app" className="font-medium text-foreground underline underline-offset-4">
        go to your dashboard
      </Link>{" "}
      instead.
    </p>
  );
}
