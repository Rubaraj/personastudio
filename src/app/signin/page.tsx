import { Suspense } from "react";
import Link from "next/link";
import { SignInForm } from "@/components/auth-forms";
import { GitHubButton } from "@/components/github-button";
import { noticeFor } from "@/lib/notices";
import { AuthShell } from "@/components/site-header";
import { RedirectIfSignedIn } from "@/components/redirect-if-signed-in";

export const metadata = { title: "Sign in · PersonaStudio" };

export default function SignInPage({ searchParams }: PageProps<"/signin">) {
  return (
    <AuthShell title="Sign in">
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
        <Notice searchParams={searchParams} />
      </Suspense>
      <div className="grid gap-6">
        <GitHubButton />
        <SignInForm />
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/signup" className="underline underline-offset-4">
          Create your company
        </Link>
        . Joining a team? Use the invite link your admin sent you.
      </p>
    </AuthShell>
  );
}

async function Notice({ searchParams }: { searchParams: PageProps<"/signin">["searchParams"] }) {
  const notice = noticeFor((await searchParams).notice);
  if (!notice) return null;
  return (
    <p role="status" className="mb-6 rounded-lg border bg-muted px-4 py-3 text-sm">
      {notice}
    </p>
  );
}
