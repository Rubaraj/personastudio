import { Suspense } from "react";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/site-header";

export const metadata = {
  title: "Choose a new password · PersonaStudio",
  // The URL carries a one-time reset token: never send it to another site, never index it.
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthShell title="Choose a new password">
      <Suspense fallback={null}>
        <ResetBody searchParams={searchParams} />
      </Suspense>
      <p className="mt-6 text-sm text-muted-foreground">
        Link not working?{" "}
        <Link href="/forgot-password" className="underline underline-offset-4">
          Request a new one
        </Link>
        .
      </p>
    </AuthShell>
  );
}

async function ResetBody({ searchParams }: { searchParams: PageProps<"/reset-password">["searchParams"] }) {
  const { token, error } = await searchParams;
  // Amplify sends `?error=INVALID_TOKEN` instead of a token when the link has expired or was used.
  if (typeof token !== "string" || !token || error) {
    return (
      <p role="alert" className="rounded-lg border bg-muted px-4 py-3 text-sm">
        This reset link has expired or was already used. Links work for 1 hour and only once.
      </p>
    );
  }
  return <ResetPasswordForm token={token.slice(0, 512)} />;
}
