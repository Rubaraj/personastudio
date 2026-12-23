import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PersonaEditor } from "@/components/persona-editor";
import { getMembership, getPlanStatus, requireUser } from "@/lib/data";
import { isFull } from "@/lib/plans";

export const metadata = { title: "New persona · PersonaStudio" };

export default function NewPersonaPage() {
  return (
    <AppShell>
      <NewPersona />
    </AppShell>
  );
}

async function NewPersona() {
  const user = await requireUser();
  const membership = await getMembership(user);
  if (membership?.role !== "admin") redirect("/app");
  // A company at its plan's persona limit can't add another (the database refuses it too).
  const plan = membership.isDemo ? null : await getPlanStatus(user);
  if (plan && isFull(plan.personas, plan.maxPersonas)) {
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">New persona</h1>
        <p className="max-w-xl rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          Your {plan.planName} plan allows {plan.maxPersonas} personas, and they&apos;re all in use.
          Delete one to make room, or move to a{" "}
          <Link href="/app/usage" className="underline underline-offset-4">bigger plan</Link>.{" "}
          <Link href="/app" className="underline underline-offset-4">Back to the dashboard</Link>
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">New persona</h1>
      <PersonaEditor />
    </>
  );
}
