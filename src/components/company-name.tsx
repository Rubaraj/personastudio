"use client";

import { Pencil } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { renameCompany, type FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceWave } from "@/components/ui/loader";

/**
 * The company name at the top of the dashboard. Admins of a real company can rename it in place;
 * everyone else (employees, and visitors in the shared demo) just sees the name.
 */
export function CompanyName({ name, canRename }: { name: string; canRename: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    const result = await renameCompany(prev, formData);
    if (result.ok) setEditing(false);
    return result;
  }, {} as FormState);
  const id = useId();

  if (!editing) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
        {canRename ? (
          <Button variant="ghost" size="icon-sm" aria-label="Rename company" title="Rename company" onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
        ) : null}
        {state.ok ? (
          <span role="status" className="text-sm text-muted-foreground">
            {state.ok}
          </span>
        ) : null}
      </>
    );
  }

  return (
    <form action={action} className="grid w-full max-w-md gap-2">
      <Label htmlFor={id} className="sr-only">
        Company name
      </Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          name="company"
          defaultValue={state.values?.company ?? name}
          autoComplete="organization"
          required
          minLength={2}
          maxLength={80}
          autoFocus
          className="min-w-0 flex-1"
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
          }}
        />
        <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
          {pending ? (
            <>
              <VoiceWave size="xs" />
              Saving…
            </>
          ) : (
            "Save"
          )}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
