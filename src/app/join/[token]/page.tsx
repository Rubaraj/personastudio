import { Suspense } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { JoinForm, SignInForm, SignUpForm } from "@/components/auth-forms";
import { PendingButton } from "@/components/pending-button";
import { GitHubButton } from "@/components/github-button";
import { AuthShell } from "@/components/site-header";
import { BrandLoader } from "@/components/ui/loader";
import { anonClient, readCurrentUser } from "@/lib/backend";
import { getMembership } from "@/lib/data";

// An invite link is a one-time secret: kept out of search results, and never sent on to
// another site in the Referer header.
export const metadata = {
  title: "Join your team · PersonaStudio",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <AuthShell title="Join your team">
      <Suspense fallback={<BrandLoader label="Checking your invite…" />}>
        <Invite params={params} />
      </Suspense>
    </AuthShell>
  );
}

async function Invite({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  const { data } = await anonClient().rpc("invite_info", { invite_token: token });
  const invite = Array.isArray(data) ? (data[0] as { company_name: string; is_valid: boolean } | undefined) : undefined;

  if (!invite?.is_valid) {
    return (
      <p className="text-muted-foreground">
        This invite link has expired or was turned off. Ask your admin for a new one.
      </p>
    );
  }

  const user = await readCurrentUser();
  if (user) {
    const membership = await getMembership(user);
    if (membership) {
      return (
        <div className="grid gap-4">
          <p className="text-muted-foreground">
            You&apos;re signed in as {user.email}, which already belongs to{" "}
            <strong>{membership.companyName}</strong>.{" "}
            <Link href="/app" className="underline underline-offset-4">
              Go to your dashboard
            </Link>
            , or sign out to join <strong>{invite.company_name}</strong> with another account.
          </p>
          <form action={signOut}>
            <input type="hidden" name="next" value={`/join/${token}`} />
            <PendingButton variant="outline" idle="Sign out and use this invite" busy="Signing out…" />
          </form>
        </div>
      );
    }
    return (
      <div className="grid gap-4">
        <p>
          You&apos;ve been invited to practice with <strong>{invite.company_name}</strong>.
        </p>
        <JoinForm invite={token} companyName={invite.company_name} />
      </div>
    );
  }

  return (
    <div className="grid gap-8">
      <p>
        You&apos;ve been invited to practice with <strong>{invite.company_name}</strong>. Create an
        account to join.
      </p>
      <GitHubButton next={`/join/${token}`} />
      <SignUpForm invite={token} />
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">
          Already have an account? Sign in to join
        </summary>
        <div className="mt-4">
          <SignInForm invite={token} />
        </div>
      </details>
    </div>
  );
}
