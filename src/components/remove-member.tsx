"use client";

import { useState } from "react";
import { removeMember } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/pending-button";

/**
 * Removing someone deletes their practice sessions, scorecards and assignments with them, so it
 * asks once more on the page itself (no browser pop-up), like deleting a persona.
 */
export function RemoveMemberButton({ userId, name }: { userId: string; name: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" variant="ghost" size="xs" onClick={() => setAsking(true)}>
        Remove…
      </Button>
    );
  }
  return (
    <form action={removeMember} className="flex w-full flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="userId" value={userId} />
      <span className="text-xs">Remove {name}, with their practice and scores?</span>
      <PendingButton variant="destructive" size="xs" idle="Yes, remove" busy="Removing…" />
      <Button type="button" variant="ghost" size="xs" onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </form>
  );
}
