import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PersonaEditor } from "@/components/persona-editor";
import { getMembership, getPersona, getPersonaInstructions, requireUser } from "@/lib/data";

export const metadata = { title: "Edit persona · PersonaStudio" };

export default function EditPersonaPage({ params }: PageProps<"/app/personas/[id]/edit">) {
  return (
    <AppShell>
      <EditPersona params={params} />
    </AppShell>
  );
}

async function EditPersona({ params }: { params: PageProps<"/app/personas/[id]/edit">["params"] }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const membership = await getMembership(user);
  if (membership?.role !== "admin") redirect(`/app/personas/${id}`);
  const [persona, instructions] = await Promise.all([
    getPersona(user, id),
    getPersonaInstructions(user, id),
  ]);
  if (!persona) notFound();
  if (persona.locked) redirect(`/app/personas/${id}?notice=demo_locked`);
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Edit: {persona.title}</h1>
      <PersonaEditor
        id={persona.id}
        initialDraft={{
          title: persona.title,
          personaName: persona.personaName,
          personaRole: persona.personaRole,
          briefing: persona.briefing,
          difficulty: persona.difficulty,
          rubric: persona.rubric.length ? persona.rubric : [{ name: "", description: "" }],
          compliance: persona.rules,
          instructions: instructions ?? "",
          voice: persona.voice,
          callMinutes: persona.callMinutes,
          passMark: persona.passMark,
          maxAttempts: persona.maxAttempts,
        }}
      />
    </>
  );
}
