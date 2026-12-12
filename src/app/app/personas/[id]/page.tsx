import Link from "next/link";
import { notFound } from "next/navigation";
import { setPersonaArchived, unassign } from "@/app/persona-actions";
import { AppShell } from "@/components/app-shell";
import { AssignForm, DeletePersonaButton } from "@/components/persona-manage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CurrentUser } from "@/lib/backend";
import {
  getMembership,
  getPersona,
  getPersonaInstructions,
  listAssignments,
  listMembers,
  listMyAssignments,
  requireUser,
  type Persona,
} from "@/lib/data";
import { noticeFor } from "@/lib/notices";
import { DIFFICULTY_LABEL, formatDue } from "@/lib/personas";

export const metadata = { title: "Persona · PersonaStudio" };

export default function PersonaPage({ params, searchParams }: PageProps<"/app/personas/[id]">) {
  return (
    <AppShell>
      <PersonaView params={params} searchParams={searchParams} />
    </AppShell>
  );
}

async function PersonaView({
  params,
  searchParams,
}: {
  params: PageProps<"/app/personas/[id]">["params"];
  searchParams: PageProps<"/app/personas/[id]">["searchParams"];
}) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requireUser()]);
  const [membership, persona] = await Promise.all([getMembership(user), getPersona(user, id)]);
  if (!membership || !persona) notFound();
  const isAdmin = membership.role === "admin";
  const notice = noticeFor(query.notice);

  return (
    <div className="grid gap-6">
      {notice ? (
        <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{persona.title}</h1>
            <Badge variant="secondary">{DIFFICULTY_LABEL[persona.difficulty]}</Badge>
            {persona.archived ? <Badge variant="outline">Archived</Badge> : null}
          </div>
          <p className="mt-1 text-muted-foreground">
            You&apos;ll talk to <span className="font-medium text-foreground">{persona.personaName}</span>,{" "}
            {persona.personaRole.charAt(0).toLowerCase() + persona.personaRole.slice(1)}.
          </p>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/app/personas/${persona.id}/edit`} />}>
              Edit
            </Button>
            <form action={setPersonaArchived}>
              <input type="hidden" name="id" value={persona.id} />
              <input type="hidden" name="archived" value={persona.archived ? "false" : "true"} />
              <Button type="submit" variant="ghost" size="sm">
                {persona.archived ? "Restore" : "Archive"}
              </Button>
            </form>
            <DeletePersonaButton id={persona.id} />
          </div>
        ) : null}
      </div>

      <PublicSide persona={persona} />

      {isAdmin ? <AdminSide user={user} persona={persona} /> : <EmployeeSide user={user} persona={persona} />}
    </div>
  );
}

function PublicSide({ persona }: { persona: Persona }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Briefing</CardTitle>
          <CardDescription>Read this before you start.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-line text-sm leading-relaxed">{persona.briefing}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>How you&apos;ll be scored</CardTitle>
          <CardDescription>Each of these gets a score after practice.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3">
            {persona.rubric.map((c, i) => (
              <li key={i} className="text-sm">
                <p className="font-medium">{c.name}</p>
                {c.description ? <p className="text-muted-foreground">{c.description}</p> : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

async function EmployeeSide({ user, persona }: { user: CurrentUser; persona: Persona }) {
  const mine = (await listMyAssignments(user)).find((a) => a.personaId === persona.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Practice</CardTitle>
        <CardDescription>
          {mine
            ? mine.dueOn
              ? `Assigned to you, due ${formatDue(mine.dueOn)}.`
              : "Assigned to you."
            : "Not assigned to you, but you're welcome to practise it."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button disabled>Start practice (coming in the next update)</Button>
      </CardContent>
    </Card>
  );
}

async function AdminSide({ user, persona }: { user: CurrentUser; persona: Persona }) {
  const [instructions, members, assignments] = await Promise.all([
    getPersonaInstructions(user, persona.id),
    listMembers(user),
    listAssignments(user, persona.id),
  ]);
  const byId = new Map(members.map((m) => [m.userId, m]));
  const assigned = new Set(assignments.map((a) => a.employeeId));

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Hidden instructions</CardTitle>
          <CardDescription>Only admins see this. Employees never do.</CardDescription>
        </CardHeader>
        <CardContent>
          <details>
            <summary className="cursor-pointer text-sm font-medium">Show instructions</summary>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
              {instructions ?? "No instructions saved yet. Edit the persona to add them."}
            </p>
          </details>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Assign</CardTitle>
            <CardDescription>
              {persona.archived
                ? "Restore this persona to assign it."
                : "Choose who should practise this, and by when."}
            </CardDescription>
          </CardHeader>
          {persona.archived ? null : (
            <CardContent>
              <AssignForm
                personaId={persona.id}
                people={members.map((m) => ({
                  userId: m.userId,
                  label: m.displayName || m.email,
                  role: m.role,
                  assigned: assigned.has(m.userId),
                }))}
              />
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Assigned ({assignments.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {assignments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not assigned to anyone yet.</p>
            ) : (
              <ul className="divide-y">
                {assignments.map((a) => {
                  const m = byId.get(a.employeeId);
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{m?.displayName || m?.email || "Former member"}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.completedAt ? "Completed" : a.dueOn ? `Due ${formatDue(a.dueOn)}` : "No due date"}
                        </p>
                      </div>
                      <form action={unassign}>
                        <input type="hidden" name="id" value={a.id} />
                        <Button type="submit" variant="ghost" size="xs">
                          Remove
                        </Button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
