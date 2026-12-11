import Link from "next/link";
import { SignInForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/site-header";

export const metadata = { title: "Sign in · PersonaStudio" };

export default function SignInPage() {
  return (
    <AuthShell title="Sign in">
      <SignInForm />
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
