import { Suspense } from "react";
import Link from "next/link";
import { SignUpForm } from "@/components/auth-forms";
import { GitHubButton } from "@/components/github-button";
import { AuthShell } from "@/components/site-header";
import { RedirectIfSignedIn } from "@/components/redirect-if-signed-in";

export const metadata = { title: "Create your company · PersonaStudio" };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your company"
      subtitle="You'll be its admin. Invite your team once you're in."
    >
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <div className="grid gap-6">
        <GitHubButton label="Sign up with GitHub" />
        <SignUpForm />
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/signin" className="underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
