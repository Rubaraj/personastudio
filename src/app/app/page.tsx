import { Suspense } from "react";
import { signOut, revokeInvite, removeMember } from "@/app/actions";
import { CreateCompanyForm, NewInviteButton } from "@/components/auth-forms";
import { CopyLinkButton } from "@/components/copy-button";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getMembership,
  listActiveInvites,
  listMembers,
  requireUser,
  type Membership,
} from "@/lib/data";
import type { CurrentUser } from "@/lib/backend";
import { noticeFor } from "@/lib/notices";

export const metadata = { title: "Dashboard · PersonaStudio" };

export default function AppPage({ searchParams }: PageProps<"/app">) {
  return (
    <>
      <SiteHeader>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </SiteHeader>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <Suspense fallback={<p className="text-muted-foreground">Loading your dashboard…</p>}>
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
        <h1 className="text-2xl font-semibold tracking-tight">{membership.companyName}</h1>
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
      <CardContent>
        <CreateCompanyForm />
      </CardContent>
    </Card>
  );
}

async function AdminHome({ user, membership }: { user: CurrentUser; membership: Membership }) {
  const [members, invites] = await Promise.all([listMembers(user), listActiveInvites(user)]);
  return (
    <>
      <Greeting user={user} membership={membership} />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Team ({members.length})</CardTitle>
            <CardDescription>Everyone who can practice in {membership.companyName}.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {members.map((m) => (
                <li key={m.userId} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.displayName || m.email}</p>
                    <p className="truncate text-sm text-muted-foreground">{m.email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={m.role === "admin" ? "secondary" : "outline"}>
                      {m.role === "admin" ? "Admin" : "Employee"}
                    </Badge>
                    {m.role === "employee" ? (
                      <form action={removeMember}>
                        <input type="hidden" name="userId" value={m.userId} />
                        <Button type="submit" variant="ghost" size="xs">
                          Remove
                        </Button>
                      </form>
                    ) : null}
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
              Share a link. Anyone who opens it can join {membership.companyName} as an employee.
              Links last 30 days, and you can turn one off at any time.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <NewInviteButton />
            {invites.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active invite links.</p>
            ) : (
              <ul className="divide-y">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs">/join/{i.token.slice(0, 12)}…</p>
                      <p className="text-xs text-muted-foreground">
                        Expires {new Date(i.expiresAt).toLocaleDateString("en-US", { dateStyle: "medium" })}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <CopyLinkButton path={`/join/${i.token}`} />
                      <form action={revokeInvite}>
                        <input type="hidden" name="id" value={i.id} />
                        <Button type="submit" variant="ghost" size="xs">
                          Turn off
                        </Button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Personas</CardTitle>
          <CardDescription>
            Coming next: describe a training topic and AI drafts a persona, a scenario and a
            scoring rubric for your team to practice with.
          </CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}

function EmployeeHome({ user, membership }: { user: CurrentUser; membership: Membership }) {
  return (
    <>
      <Greeting user={user} membership={membership} />
      <Card>
        <CardHeader>
          <CardTitle>Your practice sessions</CardTitle>
          <CardDescription>
            When your admin assigns you a persona, it shows up here. You&apos;ll practice the
            conversation by voice or text and get a scorecard afterwards.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Nothing assigned yet.</p>
        </CardContent>
      </Card>
    </>
  );
}
