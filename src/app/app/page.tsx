import Link from "next/link";
import { Suspense } from "react";
import { revokeInvite } from "@/app/actions";
import { CreateCompanyForm, NewInviteButton } from "@/components/auth-forms";
import { CompanyName } from "@/components/company-name";
import { CopyLinkButton } from "@/components/copy-button";
import { SignedInNav } from "@/components/signed-in-nav";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardSkeleton } from "@/components/ui/loader";
import {
  getCompanyUsage,
  getMembership,
  getPlanStatus,
  listActiveInvites,
  listAssignments,
  listMembers,
  listMyAssignments,
  listPersonas,
  listSessions,
  requireUser,
  type Membership,
  type PersonaSummary,
} from "@/lib/data";
import { DIFFICULTY_LABEL, assignmentStatusText, attemptLimit, attemptsText } from "@/lib/personas";
import type { CurrentUser } from "@/lib/backend";
import { noticeFor } from "@/lib/notices";
import { isFull, limitText } from "@/lib/plans";
import { formatWhen } from "@/lib/practice";
import { PendingButton } from "@/components/pending-button";
import { MemberRoleButton } from "@/components/member-role";
import { RemoveMemberButton } from "@/components/remove-member";
import { SessionBadge } from "@/components/session-badge";
import { buildReport, parseFilters } from "@/lib/report-core";
import { loadReportData } from "@/lib/reports";

export const metadata = { title: "Dashboard · PersonaStudio" };

export default function AppPage({ searchParams }: PageProps<"/app">) {
  return (
    <>
      <SiteHeader homeHref="/app">
        <SignedInNav />
      </SiteHeader>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <Suspense fallback={<DashboardSkeleton />}>
          <Dashboard searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/app">["searchParams"] }) {
  const user = await requireUser();
  const [membership, params] = await Promise.all([getMembership(user), searchParams]);
  const notice = noticeFor(params.notice);

  return (
    <div className="grid gap-8">
      {notice ? (
        <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
          {notice}
        </p>
      ) : null}
      {!membership ? (
        <NoCompany user={user} />
      ) : membership.role === "admin" ? (
        <AdminHome user={user} membership={membership} />
      ) : (
        <EmployeeHome user={user} membership={membership} />
      )}
    </div>
  );
}

function Greeting({ user, membership }: { user: CurrentUser; membership: Membership }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <CompanyName
          name={membership.companyName}
          canRename={membership.role === "admin" && !membership.isDemo}
        />
        <Badge variant="secondary">{membership.role === "admin" ? "Admin" : "Employee"}</Badge>
        {membership.isDemo ? <Badge variant="outline">Demo company</Badge> : null}
      </div>
      <p className="mt-1 text-muted-foreground">
        Signed in as {user.name || user.email}
      </p>
    </div>
  );
}

function NoCompany({ user }: { user: CurrentUser }) {
  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>Create your company</CardTitle>
        <CardDescription>
          You&apos;re signed in as {user.email} but not part of a company yet. Create one to become
          its admin, or ask your admin for an invite link.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <CreateCompanyForm />
        <p className="text-xs text-muted-foreground">
          Don&apos;t need an account any more?{" "}
          <Link href="/app/account" className="underline underline-offset-4">
            Delete it
          </Link>
          .
        </p>
      </CardContent>
    </Card>
  );
}

async function AdminHome({ user, membership }: { user: CurrentUser; membership: Membership }) {
  const [members, invites, personas, assignments, recent, reportData, plan, usage] = await Promise.all([
    listMembers(user),
    listActiveInvites(user),
    listPersonas(user),
    listAssignments(user),
    listSessions(user, { limit: 10 }),
    loadReportData(user),
    membership.isDemo ? Promise.resolve(null) : getPlanStatus(user),
    membership.isDemo ? Promise.resolve(null) : getCompanyUsage(user),
  ]);
  const monthly = plan?.voiceMinutes ?? null;
  const outOfMinutes = usage && monthly !== null ? usage.people.filter((p) => p.voiceMonthSeconds >= monthly * 60).length : 0;
  const peopleFull = plan ? isFull(plan.people, plan.maxPeople) : false;
  const personasFull = plan ? isFull(plan.personas, plan.maxPersonas) : false;
  const month = buildReport(reportData, parseFilters({}), new Date()).tiles;
  const names = new Map(members.map((m) => [m.userId, m.displayName || m.email]));
  const adminCount = members.filter((m) => m.role === "admin").length;
  const assignedCount = new Map<string, number>();
  for (const a of assignments) assignedCount.set(a.personaId, (assignedCount.get(a.personaId) ?? 0) + 1);
  return (
    <>
      <Greeting user={user} membership={membership} />
      {outOfMinutes ? (
        <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {outOfMinutes === 1 ? "1 person has" : `${outOfMinutes} people have`} used all of this month&apos;s voice
          minutes on your {plan?.planName} plan. They can still practise by text.{" "}
          <Link href="/app/usage" className="underline underline-offset-4">See usage</Link>
        </p>
      ) : null}
      {/* Someone made an admin keeps what was assigned to them before. */}
      <MyAssignments user={user} hideWhenEmpty />
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1.5">
            <CardTitle>Team report</CardTitle>
            <CardDescription>
              Last 30 days. Filter by period, scenario and person, and download CSV.
            </CardDescription>
          </div>
          <Button nativeButton={false} variant="outline" render={<Link href="/app/reports" />}>Open report</Button>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-3 gap-4">
            <div>
              <dt className="text-sm text-muted-foreground">Practised</dt>
              <dd className="text-2xl font-semibold">{month.practised} of {month.teamSize}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Average score</dt>
              <dd className="text-2xl font-semibold">{month.averagePct === null ? "–" : `${month.averagePct}%`}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Overdue</dt>
              <dd className={`text-2xl font-semibold ${month.overdue ? "text-destructive" : ""}`}>{month.overdue}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card id="team" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Team ({members.length})</CardTitle>
            <CardDescription>
              Everyone who can practice in {membership.companyName}.
              {plan ? (
                <>
                  {" "}
                  {limitText(plan.people, plan.maxPeople, "person", "people")} · {plan.planName} plan ·{" "}
                  <Link href="/app/usage" className="underline underline-offset-4">Usage &amp; plan</Link>
                </>
              ) : null}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {members.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate font-medium">{m.displayName || m.email}</p>
                    <p className="truncate text-sm text-muted-foreground">{m.email}</p>
                  </div>
                  <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
                    <Badge variant={m.role === "admin" ? "secondary" : "outline"}>
                      {m.role === "admin" ? "Admin" : "Employee"}
                    </Badge>
                    {m.locked ? null : membership.isDemo ? (
                      // In the shared demo, roles stay as they are; visitors who joined can be removed.
                      m.role === "employee" ? (
                        <RemoveMemberButton userId={m.userId} name={m.displayName || m.email} />
                      ) : null
                    ) : m.userId === user.id ? (
                      // Stepping down needs another admin to stay behind.
                      adminCount > 1 ? (
                        <MemberRoleButton userId={m.userId} name="you" to="employee" self />
                      ) : null
                    ) : (
                      <>
                        <MemberRoleButton
                          userId={m.userId}
                          name={m.displayName || m.email}
                          to={m.role === "admin" ? "employee" : "admin"}
                        />
                        <RemoveMemberButton userId={m.userId} name={m.displayName || m.email} />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Invite your team</CardTitle>
            <CardDescription>
              {membership.isDemo
                ? "In the shared demo, the invite link is kept for you. Create your own company to make and turn off links."
                : `Share a link. Anyone who opens it can join ${membership.companyName} as an employee. Links last 30 days, and you can turn one off at any time.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {peopleFull && plan ? (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                Your {plan.planName} plan has room for {plan.maxPeople} people, and they&apos;re all taken. New
                people can&apos;t join until someone leaves or the company moves to a{" "}
                <Link href="/app/usage" className="underline underline-offset-4">bigger plan</Link>.
              </p>
            ) : null}
            {membership.isDemo ? null : <NewInviteButton />}
            {invites.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active invite links.</p>
            ) : (
              <ul className="divide-y">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs">/join/{i.token.slice(0, 12)}…</p>
                      <p className="text-xs text-muted-foreground">
                        Expires {new Date(i.expiresAt).toLocaleDateString("en-US", { dateStyle: "medium" })}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <CopyLinkButton path={`/join/${i.token}`} />
                      {membership.isDemo ? null : (
                        <form action={revokeInvite}>
                          <input type="hidden" name="id" value={i.id} />
                          <PendingButton variant="ghost" size="xs" idle="Turn off" busy="Turning off…" />
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1.5">
            <CardTitle>
              Personas ({plan && plan.maxPersonas !== null ? `${plan.personas} of ${plan.maxPersonas}` : personas.length})
            </CardTitle>
            <CardDescription>
              The characters your team practises with. Describe a training topic and AI drafts the
              persona, its hidden instructions and a scorecard.
            </CardDescription>
          </div>
          {personasFull ? null : (
            <Button nativeButton={false} render={<Link href="/app/personas/new" />}>New persona</Button>
          )}
        </CardHeader>
        <CardContent className="grid gap-4">
          {personasFull && plan ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              Your {plan.planName} plan allows {plan.maxPersonas} personas, and they&apos;re all in use.
              Delete one to make room, or move to a{" "}
              <Link href="/app/usage" className="underline underline-offset-4">bigger plan</Link>.
            </p>
          ) : null}
          {personas.length === 0 ? (
            <p className="text-sm text-muted-foreground">No personas yet. Create your first one.</p>
          ) : (
            <PersonaList
              personas={personas}
              detail={(p) => {
                const n = assignedCount.get(p.id) ?? 0;
                return n === 0 ? "Not assigned" : n === 1 ? "Assigned to 1 person" : `Assigned to ${n} people`;
              }}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent practice</CardTitle>
          <CardDescription>The latest conversations in {membership.companyName}, with their scores.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nobody has practised yet. Assign a persona, or open one and try it yourself.
            </p>
          ) : (
            <ul className="divide-y">
              {recent.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/app/practice/${s.id}`}
                    className="flex items-center justify-between gap-4 rounded-md py-3 hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{names.get(s.employeeId) ?? "Former member"}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {s.personaTitle ?? "Deleted persona"} · {formatWhen(s.startedAt)}
                      </p>
                    </div>
                    <SessionBadge session={s} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** Best score per persona from the user's own sessions. */
function bestScores(sessions: { personaId: string; overallPct: number | null }[]) {
  const best = new Map<string, number>();
  for (const s of sessions) {
    if (s.overallPct !== null && s.overallPct > (best.get(s.personaId) ?? -1)) best.set(s.personaId, s.overallPct);
  }
  return best;
}

/** The personas assigned to the signed-in user, with where they stand on each. */
async function MyAssignments({ user, hideWhenEmpty = false }: { user: CurrentUser; hideWhenEmpty?: boolean }) {
  const [mine, sessions] = await Promise.all([
    listMyAssignments(user),
    listSessions(user, { employeeId: user.id, limit: 200 }),
  ]);
  const best = bestScores(sessions);
  const tries = new Map<string, number>();
  for (const s of sessions) tries.set(s.personaId, (tries.get(s.personaId) ?? 0) + 1);
  const open = mine.filter((a) => a.persona && !a.persona.archived);
  if (hideWhenEmpty && open.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your assignments ({open.length})</CardTitle>
        <CardDescription>
          Conversations your admin wants you to practise. Chat with the persona, then get a
          scorecard with feedback.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Your admin hasn&apos;t assigned you anything yet. It will show up here when they do.
          </p>
        ) : (
          <PersonaList
            personas={open.map((a) => a.persona!)}
            detail={(p) => {
              const a = open.find((x) => x.personaId === p.id);
              if (!a) return "";
              const used = attemptsText(tries.get(p.id) ?? 0, attemptLimit(a, p));
              return [assignmentStatusText(a, best.get(p.id)), used].filter(Boolean).join(" · ");
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}

async function EmployeeHome({ user, membership }: { user: CurrentUser; membership: Membership }) {
  // Employees see only what their admin assigned them (the database enforces it too).
  return (
    <>
      <Greeting user={user} membership={membership} />
      <MyAssignments user={user} />
    </>
  );
}

function PersonaList({
  personas,
  detail,
}: {
  personas: PersonaSummary[];
  detail?: (p: PersonaSummary) => string;
}) {
  return (
    <ul className="divide-y">
      {personas.map((p) => (
        <li key={p.id}>
          <Link
            href={`/app/personas/${p.id}`}
            className="flex items-start justify-between gap-3 rounded-md py-3 hover:bg-muted/50 sm:items-center sm:gap-4"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{p.title}</p>
              <p className="truncate text-sm text-muted-foreground">
                {p.personaName} · {p.personaRole}
              </p>
              {detail ? <p className="mt-1 text-xs text-muted-foreground sm:hidden">{detail(p)}</p> : null}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">
              {detail ? <span className="hidden text-xs text-muted-foreground sm:inline">{detail(p)}</span> : null}
              {p.archived ? <Badge variant="outline">Archived</Badge> : null}
              {p.locked ? <Badge variant="outline">Demo</Badge> : null}
              <Badge variant="secondary">{DIFFICULTY_LABEL[p.difficulty]}</Badge>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
