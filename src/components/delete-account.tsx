"use client";

import { useActionState, useState } from "react";
import { deleteAccount, type FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceWave } from "@/components/ui/loader";

const initial: FormState = {};

/**
 * The last step of deleting an account: type DELETE, or the company's name when the company
 * goes too. The button stays off until it matches.
 */
export function DeleteAccountForm({ companyName }: { companyName: string | null }) {
  const [state, action, pending] = useActionState(deleteAccount, initial);
  const [typed, setTyped] = useState("");
  const phrase = companyName ?? "DELETE";
  const ready = typed.trim() === phrase.trim();
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="companyToo" value={companyName ? "true" : "false"} />
      <div className="grid gap-2">
        <Label htmlFor="confirm">
          {companyName ? (
            <>
              Type <span className="font-semibold">{companyName}</span> to confirm
            </>
          ) : (
            <>
              Type <span className="font-semibold">DELETE</span> to confirm
            </>
          )}
        </Label>
        <Input
          id="confirm"
          name="confirm"
          autoComplete="off"
          spellCheck={false}
          className="sm:max-w-sm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="destructive" disabled={!ready || pending} aria-busy={pending}>
          {pending ? (
            <>
              <VoiceWave size="xs" />
              Deleting…
            </>
          ) : companyName ? (
            "Delete my account and the company"
          ) : (
            "Delete my account"
          )}
        </Button>
      </div>
    </form>
  );
}
