"use client";

import { useActionState, useState } from "react";
import { assignPersona, deletePersona } from "@/app/persona-actions";
import type { FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceWave } from "@/components/ui/loader";
import { PendingButton } from "@/components/pending-button";

const initial: FormState = {};

export type Assignable = { userId: string; label: string; role: "admin" | "employee"; assigned: boolean };

/** Admins: pick people, an optional due date, and optionally their own attempt limit. */
export function AssignForm({
  personaId,
  people,
  defaultAttempts,
}: {
  personaId: string;
  people: Assignable[];
  /** The persona's own limit (null is unlimited), shown as the field's placeholder. */
  defaultAttempts: number | null;
}) {
  const [state, action, pending] = useActionState(assignPersona, initial);
  if (people.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nobody to assign yet. Invite your team from the dashboard first.
      </p>
    );
  }
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="personaId" value={personaId} />
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">People</legend>
        {people.map((p) => (
          <label key={p.userId} className="flex min-h-10 items-center gap-2.5 py-1 text-sm sm:min-h-0">
            <input type="checkbox" name="employeeId" value={p.userId} className="size-4 shrink-0 accent-primary" />
            <span className="min-w-0 truncate">{p.label}</span>
            {p.role === "admin" ? <span className="shrink-0 text-xs text-muted-foreground">(admin)</span> : null}
            {p.assigned ? <span className="shrink-0 text-xs text-muted-foreground">· assigned</span> : null}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="dueOn">Due date (optional)</Label>
        <Input id="dueOn" name="dueOn" type="date" className="sm:max-w-48" />
        <label className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <input type="checkbox" name="clearDue" className="size-4 shrink-0 accent-primary" />
          No due date (removes it for people already assigned)
        </label>
        <p className="text-xs text-muted-foreground">Left blank, people already assigned keep their due date.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="assignAttempts">Attempts for these people (optional)</Label>
        <Input
          id="assignAttempts"
          name="maxAttempts"
          type="number"
          inputMode="numeric"
          min={1}
          max={50}
          step={1}
          placeholder={defaultAttempts === null ? "Default: unlimited" : `Default: ${defaultAttempts}`}
          className="sm:max-w-48"
        />
        <label className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <input type="checkbox" name="resetAttempts" className="size-4 shrink-0 accent-primary" />
          Use the persona&apos;s default (removes their own number)
        </label>
        <p className="text-xs text-muted-foreground">
          Give someone an extra try by raising their number. Left blank, people already assigned keep theirs.
        </p>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : state.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          {state.ok}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? (
            <>
              <VoiceWave size="xs" />
              Assigning…
            </>
          ) : (
            "Assign"
          )}
        </Button>
      </div>
    </form>
  );
}

/** Delete asks once more on the page itself (no browser pop-up) before it deletes for good. */
export function DeletePersonaButton({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setAsking(true)}>
        Delete…
      </Button>
    );
  }
  return (
    <form action={deletePersona} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <span className="text-sm">Delete for good, with its assignments?</span>
      <PendingButton variant="destructive" size="sm" idle="Yes, delete" busy="Deleting…" />
      <Button type="button" variant="ghost" size="sm" onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </form>
  );
}
