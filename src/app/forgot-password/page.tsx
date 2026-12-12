import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/site-header";

export const metadata = { title: "Forgot password · PersonaStudio" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter the email you sign in with, and we'll send you a link to choose a new password."
    >
      <ForgotPasswordForm />
      <p className="mt-6 text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/signin" className="underline underline-offset-4">
          Back to sign in
        </Link>
        . Signed up with GitHub? Use &ldquo;Continue with GitHub&rdquo; instead.
      </p>
    </AuthShell>
  );
}
