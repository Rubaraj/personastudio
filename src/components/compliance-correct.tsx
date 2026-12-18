"use client";

import { useActionState, useState } from "react";
import { correctCompliance } from "@/app/compliance-actions";
import type { FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REASON_MAX, type ComplianceVerdict } from "@/lib/compliance";

const initial: FormState = {};

/** An admin's "Correct" control for one rule: pick the right verdict and say why. */
export function CorrectVerdict({
  sessionId,
  ruleIndex,
  current,
}: {
  sessionId: string;
  ruleIndex: number;
  current: ComplianceVerdict;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, saving] = useActionState(async (prev: FormState, data: FormData) => {
    const result = await correctCompliance(prev, data);
    if (result.ok) setOpen(false);
    // Keep the choice and the reason on an error: React clears the form once the action ends.
    return result.error
      ? { ...result, values: { verdict: String(data.get("verdict") ?? ""), reason: String(data.get("reason") ?? "") } }
      : result;
  }, initial);
  const picked = state.values?.verdict || (current === "followed" ? "not_followed" : "followed");

  if (!open) {
    return (
      <div className="flex items-center gap-2">
        {state.ok ? (
          <span role="status" className="text-xs text-muted-foreground">
            {state.ok}
          </span>
        ) : null}
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          Correct
        </Button>
      </div>
    );
  }
  return (
    <form action={action} className="grid w-full gap-2 rounded-lg border p-3 sm:max-w-md">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="ruleIndex" value={ruleIndex} />
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-1 text-sm font-medium">The right verdict</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="verdict" value="followed" defaultChecked={picked === "followed"} required />
          Followed
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="verdict" value="not_followed" defaultChecked={picked === "not_followed"} />
          Not followed
        </label>
      </fieldset>
      <Input
        name="reason"
        defaultValue={state.values?.reason}
        aria-label="Why you're changing it"
        placeholder="Why, e.g. They said it in their own words"
        maxLength={REASON_MAX}
        required
      />
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving} aria-busy={saving}>
          {saving ? "Saving…" : "Save correction"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
