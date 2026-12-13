"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";

/**
 * The submit button for a small one-click form (sign out, remove, archive...). While the
 * form's server action runs it shows the voice wave and the busy wording, and can't be
 * pressed twice. Works inside forms on server-rendered pages.
 */
export function PendingButton({
  idle,
  busy,
  variant,
  size,
  className,
}: {
  idle: string;
  busy: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} className={className} disabled={pending} aria-busy={pending}>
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
