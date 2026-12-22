"use client";

import { useState } from "react";
import { setMemberRole } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/pending-button";

/**
 * "Make admin" / "Make employee" on the Team list. It asks once more on the page itself, because
 * an admin can manage personas, invites, assignments and everyone's results.
 */
export function MemberRoleButton({
  userId,
  name,
  to,
  self = false,
}: {
  userId: string;
  name: string;
  to: "admin" | "employee";
  /** Stepping down yourself: you lose admin access straight away. */
  self?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const label = to === "admin" ? "Make admin" : self ? "Step down" : "Make employee";
  if (!asking) {
    return (
      <Button type="button" variant="ghost" size="xs" onClick={() => setAsking(true)}>
        {label}…
      </Button>
    );
  }
  const question =
    to === "admin"
      ? `Make ${name} an admin? They can manage personas, invites, assignments and everyone's results.`
      : self
        ? "Step down to employee? You'll lose admin access straight away."
        : `Make ${name} an employee? They lose admin access.`;
  return (
    <form action={setMemberRole} className="flex w-full flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="role" value={to} />
      <span className="text-xs">{question}</span>
      <PendingButton size="xs" idle="Yes" busy="Saving…" />
      <Button type="button" variant="ghost" size="xs" onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </form>
  );
}
