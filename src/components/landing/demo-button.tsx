"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";
import { cn } from "cn";

/** One-click demo button that immediately displays an inline voice-wave loader while signing in. */
export function DemoSubmitButton({
  action,
  label,
  busyLabel = "Opening demo…",
  variant = "default",
  className,
}: {
  action: "/api/demo/admin" | "/api/demo/employee";
  label: string;
  busyLabel?: string;
  variant?: "default" | "outline";
  className?: string;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <form action={action} method="post" onSubmit={() => setSubmitting(true)} className="mt-3.5">
      <Button
        type="submit"
        variant={variant}
        disabled={submitting}
        aria-busy={submitting}
        className={cn("h-10 w-full rounded-lg sm:h-9", className)}
      >
        {submitting ? (
          <>
            <VoiceWave size="xs" />
            {busyLabel}
          </>
        ) : (
          <>
            {label}
            <ArrowRight className="ml-1 size-3.5" />
          </>
        )}
      </Button>
    </form>
  );
}
