import Link from "next/link";
import { notFound } from "next/navigation";
import { setPersonaArchived, unassign } from "@/app/persona-actions";
import { AppShell } from "@/components/app-shell";
import { RulesList } from "@/components/compliance";
import { AssignForm, DeletePersonaButton } from "@/components/persona-manage";
import { StartPracticeButton, StartVoicePracticeButton } from "@/components/practice-buttons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CurrentUser } from "@/lib/backend";
import {
  getMyUsage,
  getMembership,
  getPersona,
  getPersonaInstructions,
  listAssignments,
  listMembers,
  listMyAssignments,
  listSessions,
  requireUser,
  type Persona,
  type SessionSummary,
} from "@/lib/data";
import { noticeFor } from "@/lib/notices";
import {
  ATTEMPTS,
  DIFFICULTY_LABEL,
  assignmentStatusText,
  attemptLimit,
  attemptsText,
  formatDue,
  roleInSentence,
} from "@/lib/personas";
import { MIN_CALL_SECONDS, formatWhen } from "@/lib/practice";
import { lowMinutesText } from "@/lib/plans";
import { callMinutesText, voiceConfigured } from "@/lib/voice";
import { PendingButton } from "@/components/pending-button";
import { SessionBadge } from "@/components/session-badge";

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
            {persona.locked ? <Badge variant="outline">Demo persona</Badge> : null}
          </div>
          <p className="mt-1 text-muted-foreground">
            You&apos;ll talk to <span className="font-medium text-foreground">{persona.personaName}</span>,{" "}
            {roleInSentence(persona.personaRole)}.
          </p>
        </div>
        {isAdmin && persona.locked ? (
          <p className="max-w-xs text-sm text-muted-foreground">
            Locked: every visitor shares this demo persona. Create your own to try editing.
          </p>
        ) : isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/app/personas/${persona.id}/edit`} />}>
              Edit
            </Button>
            <form action={setPersonaArchived}>
              <input type="hidden" name="id" value={persona.id} />
              <input type="hidden" name="archived" value={persona.archived ? "false" : "true"} />
              <PendingButton
                variant="ghost"
                size="sm"
                idle={persona.archived ? "Restore" : "Archive"}
                busy={persona.archived ? "Restoring…" : "Archiving…"}
              />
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
        <CardContent className="grid gap-5">
          <p className="whitespace-pre-line text-sm leading-relaxed">{persona.briefing}</p>
          <RulesList rules={persona.rules} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>How you&apos;ll be scored</CardTitle>
          <CardDescription>
            Each of these gets a score after practice. Pass mark {persona.passMark}% overall.
          </CardDescription>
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
  const [assignments, allAttempts, unfinished] = await Promise.all([
    listMyAssignments(user),
    // Enough to count up to the highest limit (50); the list below shows the latest 20.
    listSessions(user, { personaId: persona.id, employeeId: user.id, limit: ATTEMPTS.max + 1 }),
    // Looked for on its own: after 20 newer attempts it isn't in the list above any more.
    listSessions(user, { personaId: persona.id, employeeId: user.id, status: "active", mode: "text", limit: 1 }),
  ]);
  const mine = assignments.find((a) => a.personaId === persona.id);
  const unfinishedText = unfinished.length > 0;
  const voice = voiceConfigured();
  const attempts = allAttempts.slice(0, 20);
  const limit = attemptLimit(mine, persona);
  const used = allAttempts.length;
  // Continuing an unfinished text practice is never a new attempt.
  const outOfAttempts = limit !== null && used >= limit;
  const usedText = attemptsText(used, limit);
  // Voice minutes left (today's caps or the plan's month, whichever is tighter): a heads-up
  // before they run out, and text practice instead once they have.
  const usage = voice && !outOfAttempts ? await getMyUsage(user) : null;
  const minutesLeft = usage ? Math.min(usage.voiceDayLeft, usage.voiceMonthLeft ?? usage.voiceDayLeft) : null;
  const scope = usage && usage.voiceMonthLeft !== null && usage.voiceMonthLeft <= usage.voiceDayLeft ? "month" : "day";
  const noMinutes = minutesLeft !== null && minutesLeft < MIN_CALL_SECONDS;
  const lowMinutes = minutesLeft !== null ? lowMinutesText(minutesLeft, persona.callMinutes, scope) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Practice</CardTitle>
        <CardDescription>
          {mine
            ? mine.completedAt
              ? "Assigned to you, and passed. Practise again any time."
              : mine.dueOn
                ? `Assigned to you, due ${formatDue(mine.dueOn)}. A score of ${persona.passMark}% or more passes it.`
                : `Assigned to you. A score of ${persona.passMark}% or more passes it.`
            : "Not assigned to you."}{" "}
          {usedText ? `${usedText}. ` : ""}
          {outOfAttempts && !unfinishedText
            ? null // How to start would only confuse: the message below says there's nothing left to start.
            : outOfAttempts
              ? "Finish your unfinished text practice to get your scorecard."
              : `${persona.personaName} speaks first. ${
                  voice && !noMinutes
                    ? `Talk it through on a live voice call (up to ${callMinutesText(persona.callMinutes)}; hanging up gets your scorecard), or reply by typing and end the conversation when you're done.`
                    : "Reply by typing, then end the conversation to get your scorecard."
                }`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {outOfAttempts && !unfinishedText ? (
          <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
            You&apos;ve used all {limit} {limit === 1 ? "attempt" : "attempts"} for this persona. Ask your admin if
            you need another.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {voice && !outOfAttempts && !noMinutes ? (
              <StartVoicePracticeButton personaId={persona.id} />
            ) : null}
            <StartPracticeButton
              personaId={persona.id}
              label={unfinishedText ? "Continue text practice" : voice ? "Practise by text" : "Start practice"}
              variant={voice && !outOfAttempts && !noMinutes ? "outline" : "default"}
            />
          </div>
        )}
        {noMinutes && !outOfAttempts ? (
          <p role="status" className="text-sm text-muted-foreground">
            {scope === "month"
              ? "Your plan's voice minutes for this month are used up, so this one is by text. Your admin can ask for more."
              : "Today's voice minutes are used up, so this one is by text. Voice is back tomorrow."}
          </p>
        ) : lowMinutes ? (
          <p role="status" className="text-sm text-muted-foreground">
            {lowMinutes} A call ends when they run out, and you still get your scorecard.
          </p>
        ) : null}
        {attempts.length > 0 ? (
          <div className="grid gap-2">
            <h2 className="text-sm font-medium">Your attempts</h2>
            <AttemptList sessions={attempts} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Sessions with their date, status and score, each linking to its page. */
function AttemptList({ sessions, names }: { sessions: SessionSummary[]; names?: Map<string, string> }) {
  return (
    <ul className="divide-y">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link
            href={`/app/practice/${s.id}`}
            className="flex items-center justify-between gap-4 rounded-md py-2.5 text-sm hover:bg-muted/50"
          >
            <span className="min-w-0 truncate">
              {names ? <span className="font-medium">{names.get(s.employeeId) ?? "Former member"} · </span> : null}
              {formatWhen(s.startedAt)}
            </span>
            <span className="shrink-0">
              <SessionBadge session={s} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function AdminSide({ user, persona }: { user: CurrentUser; persona: Persona }) {
  const [instructions, members, assignments, sessions] = await Promise.all([
    getPersonaInstructions(user, persona.id),
    listMembers(user),
    listAssignments(user, persona.id),
    listSessions(user, { personaId: persona.id, limit: 200 }),
  ]);
  const byId = new Map(members.map((m) => [m.userId, m]));
  const names = new Map(members.map((m) => [m.userId, m.displayName || m.email]));
  const assigned = new Set(assignments.map((a) => a.employeeId));

  // One row per person who practised: attempts, best score, latest attempt.
  const people = new Map<string, { attempts: number; best: number | null; latest: SessionSummary }>();
  for (const s of sessions) {
    const row = people.get(s.employeeId);
    if (!row) people.set(s.employeeId, { attempts: 1, best: s.overallPct, latest: s });
    else {
      row.attempts += 1;
      if (s.overallPct !== null && (row.best === null || s.overallPct > row.best)) row.best = s.overallPct;
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1.5">
            <CardTitle>Practice results</CardTitle>
            <CardDescription>Everyone who has practised this persona, and their best score.</CardDescription>
          </div>
          {persona.archived ? null : (
            <div className="flex flex-wrap gap-2">
              {voiceConfigured() ? (
                <StartVoicePracticeButton personaId={persona.id} label="Try it by voice" variant="outline" />
              ) : null}
              <StartPracticeButton personaId={persona.id} label="Try it by text" variant="outline" />
            </div>
          )}
        </CardHeader>
        <CardContent className="grid gap-6">
          {people.size === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody has practised this persona yet.</p>
          ) : (
            <>
              <ul className="divide-y sm:hidden">
                {[...people.entries()].map(([employeeId, row]) => (
                  <li key={employeeId} className="py-3">
                    <Link
                      href={`/app/practice/${row.latest.id}`}
                      className="flex items-center justify-between gap-3 rounded-md hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{names.get(employeeId) ?? "Former member"}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.attempts} {row.attempts === 1 ? "attempt" : "attempts"} · {formatWhen(row.latest.startedAt)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">
                        {row.best === null ? "–" : `${row.best}%`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Person</th>
                      <th className="py-2 pr-4 font-medium">Attempts</th>
                      <th className="py-2 pr-4 font-medium">Best</th>
                      <th className="py-2 font-medium">Latest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {[...people.entries()].map(([employeeId, row]) => (
                      <tr key={employeeId}>
                        <td className="py-2.5 pr-4 font-medium">{names.get(employeeId) ?? "Former member"}</td>
                        <td className="py-2.5 pr-4 whitespace-nowrap tabular-nums">{row.attempts}</td>
                        <td className="py-2.5 pr-4 whitespace-nowrap tabular-nums">{row.best === null ? "–" : `${row.best}%`}</td>
                        <td className="py-2.5 whitespace-nowrap">
                          <Link href={`/app/practice/${row.latest.id}`} className="underline-offset-4 hover:underline">
                            {formatWhen(row.latest.startedAt)}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {sessions.length > 0 ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">All attempts ({sessions.length})</summary>
              <div className="mt-2">
                <AttemptList sessions={sessions} names={names} />
              </div>
            </details>
          ) : null}
        </CardContent>
      </Card>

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
                defaultAttempts={persona.maxAttempts}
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
                          {[
                            assignmentStatusText({ ...a, archived: persona.archived }, people.get(a.employeeId)?.best),
                            attemptsText(people.get(a.employeeId)?.attempts ?? 0, attemptLimit(a, persona)),
                            a.maxAttempts !== null ? "own limit" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      {a.locked ? (
                        <span className="text-xs text-muted-foreground">Demo</span>
                      ) : (
                        <form action={unassign}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="personaId" value={persona.id} />
                          <PendingButton variant="ghost" size="xs" idle="Remove" busy="Removing…" />
                        </form>
                      )}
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
