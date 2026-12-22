import Link from "next/link";
import { signOut } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/pending-button";

/** The signed-in header's right side: the account page and sign out. */
export function SignedInNav() {
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/app/account" />}>
        Account
      </Button>
      <form action={signOut}>
        <PendingButton variant="ghost" size="sm" idle="Sign out" busy="Signing out…" />
      </form>
    </div>
  );
}
