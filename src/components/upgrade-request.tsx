"use client";

import { useActionState, useId } from "react";
import { requestUpgrade, type FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";

export type PlanChoice = { id: string; label: string };

/** An admin asks for another plan; the owner switches it. */
export function UpgradeRequestForm({ choices, requested }: { choices: PlanChoice[]; requested: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestUpgrade, {});
  const id = useId();
  if (choices.length === 0) return null;
  return (
    <form action={action} className="grid gap-3">
      <label htmlFor={id} className="text-sm font-medium">
        {requested ? "Change your request" : "Ask for a bigger plan"}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={id}
          name="plan"
          defaultValue={requested ?? choices[0].id}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
          {pending ? "Sending…" : requested ? "Update request" : "Request upgrade"}
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">{state.error}</p>
      ) : state.ok ? (
        <p role="status" className="text-sm text-muted-foreground">{state.ok}</p>
      ) : null}
    </form>
  );
}
