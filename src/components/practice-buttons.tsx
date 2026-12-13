"use client";

import { useFormStatus } from "react-dom";
import { endPractice, startPractice, startVoicePractice } from "@/app/practice-actions";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";

function Submit({
  idle,
  busy,
  variant,
  disabled,
}: {
  idle: string;
  busy: string;
  variant?: "default" | "outline" | "secondary";
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={disabled || pending} aria-busy={pending}>
      {pending ? (
        <>
          <VoiceWave size="xs" />
          {busy}
        </>
      ) : (
        idle
      )}
    </Button>
  );
}

/** Starts (or continues) a practice session with a persona. */
export function StartPracticeButton({
  personaId,
  label = "Start practice",
  variant,
}: {
  personaId: string;
  label?: string;
  variant?: "default" | "outline" | "secondary";
}) {
  return (
    <form action={startPractice}>
      <input type="hidden" name="personaId" value={personaId} />
      <Submit idle={label} busy="Starting…" variant={variant} />
    </form>
  );
}

/** Starts a new voice practice call with a persona (or opens one that hasn't connected yet). */
export function StartVoicePracticeButton({
  personaId,
  label = "Start voice practice",
  variant,
}: {
  personaId: string;
  label?: string;
  variant?: "default" | "outline" | "secondary";
}) {
  return (
    <form action={startVoicePractice}>
      <input type="hidden" name="personaId" value={personaId} />
      <Submit idle={label} busy="Starting…" variant={variant} />
    </form>
  );
}

/** Ends a session and scores it (or retries a failed scoring). */
export function EndPracticeButton({
  sessionId,
  label = "End and get my score",
  variant,
  disabled,
}: {
  sessionId: string;
  label?: string;
  variant?: "default" | "outline" | "secondary";
  disabled?: boolean;
}) {
  return (
    <form action={endPractice}>
      <input type="hidden" name="sessionId" value={sessionId} />
      <Submit idle={label} busy="Scoring your conversation…" variant={variant} disabled={disabled} />
    </form>
  );
}
