import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PersonaEditor } from "@/components/persona-editor";
import { getMembership, requireUser } from "@/lib/data";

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
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">New persona</h1>
      <PersonaEditor />
    </>
  );
}
