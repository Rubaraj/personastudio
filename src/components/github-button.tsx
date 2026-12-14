"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";
import { githubAuthClient } from "@/lib/browser-auth";
import { githubFinishUrl } from "@/lib/github-auth";

/**
 * "Continue with GitHub". Shown only when the backend has GitHub sign-in turned on (it is on the
 * preview and production sites, not on a developer's laptop). `next` is the page to land on after.
 */
export function GitHubButton({ next = "/app", label = "Continue with GitHub" }: { next?: string; label?: string }) {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    githubAuthClient()
      ?.auth.getMethods()
      .then(({ data }) => {
        if (live) setAvailable(Boolean(data?.social.some((p) => p.id === "github")));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!available) return null;

  async function start() {
    setBusy(true);
    setError(null);
    const client = githubAuthClient();
    const result = await client?.auth.signIn.social({
      provider: "github",
      callbackURL: githubFinishUrl(window.location.origin, next),
    });
    if (result?.data.url) {
      window.location.assign(result.data.url);
      return;
    }
    setBusy(false);
    setError("GitHub sign-in isn't available right now. Please use your email instead.");
  }

  return (
    <div className="grid gap-3">
      <Button type="button" variant="outline" onClick={start} disabled={busy} aria-busy={busy}>
        {busy ? <VoiceWave size="xs" /> : <GitHubMark />}
        {busy ? "Opening GitHub…" : label}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or with email
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
