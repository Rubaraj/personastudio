"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import {
  createCompany,
  createInvite,
  joinWithInvite,
  requestPasswordReset,
  resetPassword,
  signIn,
  signUp,
  type FormState,
} from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceWave } from "@/components/ui/loader";

const initial: FormState = {};

/**
 * A labelled input. Its id is unique on the page (the invite page shows the sign-up and sign-in
 * forms together, each with an email field), and after a server error it shows what was typed:
 * React clears a form once its action finishes, back to these default values.
 */
function Field({
  name,
  label,
  state,
  ...props
}: { name: string; label: string; state?: FormState } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} defaultValue={state?.values?.[name]} {...props} />
    </div>
  );
}

function Message({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {state.ok}
      </p>
    );
  }
  return null;
}

/** Sign up. Without an invite it also creates the company; with one it joins it. */
export function SignUpForm({ invite }: { invite?: string }) {
  const [state, action, pending] = useActionState(signUp, initial);
  return (
    <form action={action} className="grid gap-4">
      {invite ? <input type="hidden" name="invite" value={invite} /> : null}
      <Field name="name" state={state} label="Your name" autoComplete="name" required maxLength={80} />
      <Field name="email" state={state} label="Work email" type="email" autoComplete="email" required />
      <Field
        name="password"
        label="Password (8+ characters)"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
      />
      {invite ? null : (
        <Field
          name="company"
          state={state}
          label="Company name"
          autoComplete="organization"
          required
          minLength={2}
          maxLength={80}
        />
      )}
      <Message state={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Creating your account…
          </>
        ) : invite ? (
          "Create account and join"
        ) : (
          "Create account"
        )}
      </Button>
    </form>
  );
}

export function SignInForm({ invite }: { invite?: string }) {
  const [state, action, pending] = useActionState(signIn, initial);
  const passwordId = useId();
  return (
    <form action={action} className="grid gap-4">
      {invite ? <input type="hidden" name="invite" value={invite} /> : null}
      <Field name="email" state={state} label="Email" type="email" autoComplete="email" required />
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor={passwordId}>Password</Label>
          <Link
            href="/forgot-password"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input id={passwordId} name="password" type="password" autoComplete="current-password" required />
      </div>
      <Message state={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Signing in…
          </>
        ) : invite ? (
          "Sign in and join"
        ) : (
          "Sign in"
        )}
      </Button>
    </form>
  );
}

/** Forgot password: asks Amplify to email a reset link. */
export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  if (state.ok) {
    return (
      <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
        {state.ok}
      </p>
    );
  }
  return (
    <form action={action} className="grid gap-4">
      <Field name="email" state={state} label="Email" type="email" autoComplete="email" required />
      <Message state={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Sending…
          </>
        ) : (
          "Email me a reset link"
        )}
      </Button>
    </form>
  );
}

/** Choose a new password, using the token from the emailed link. */
export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, initial);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <Field
        name="password"
        label="New password (8+ characters)"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
      />
      <Field
        name="confirm"
        label="Type it again"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
      />
      <Message state={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Saving…
          </>
        ) : (
          "Save new password"
        )}
      </Button>
    </form>
  );
}

export function CreateCompanyForm() {
  const [state, action, pending] = useActionState(createCompany, initial);
  return (
    <form action={action} className="grid gap-4">
      <Field
        name="company"
        state={state}
        label="Company name"
        autoComplete="organization"
        required
        minLength={2}
        maxLength={80}
      />
      <Message state={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Creating…
          </>
        ) : (
          "Create company"
        )}
      </Button>
    </form>
  );
}

export function JoinForm({ invite, companyName }: { invite: string; companyName: string }) {
  const [state, action, pending] = useActionState(joinWithInvite, initial);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="invite" value={invite} />
      <Message state={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Joining…
          </>
        ) : (
          `Join ${companyName}`
        )}
      </Button>
    </form>
  );
}

export function NewInviteButton() {
  const [state, action, pending] = useActionState(createInvite, initial);
  return (
    <form action={action} className="grid gap-2">
      <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>
        {pending ? (
          <>
            <VoiceWave size="xs" />
            Creating…
          </>
        ) : (
          "Create invite link"
        )}
      </Button>
      <Message state={state} />
    </form>
  );
}
