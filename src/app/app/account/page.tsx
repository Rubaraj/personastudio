import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { DeleteAccountForm } from "@/components/delete-account";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { clientAs, type CurrentUser } from "@/lib/backend";
import { getMembership, listMembers, requireUser, type Membership } from "@/lib/data";
import { DEMO_USERS } from "@/lib/demo";

export const metadata = { title: "Account · PersonaStudio" };

export default function AccountPage() {
  return (
    <AppShell>
      <AccountView />
    </AppShell>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function AccountView() {
  const user = await requireUser();
  const membership = await getMembership(user);
  const sharedDemo = Object.values(DEMO_USERS).some((d) => d.email === user.email) || membership?.isDemo === true;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mt-1 text-muted-foreground">
          {user.name ? `${user.name} · ` : ""}
          {user.email}
          {membership ? ` · ${membership.role === "admin" ? "Admin" : "Employee"} at ${membership.companyName}` : ""}
        </p>
      </div>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>Delete my account</CardTitle>
          <CardDescription>This can&apos;t be undone.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          {sharedDemo ? (
            <p className="text-sm text-muted-foreground">
              This is part of the shared demo, which every visitor uses, so it can&apos;t be deleted. Sign up with
              your own email to try this.
            </p>
          ) : (
            <DeleteSection user={user} membership={membership} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

async function DeleteSection({ user, membership }: { user: CurrentUser; membership: Membership | null }) {
  if (!membership) {
    return (
      <>
        <p className="text-sm">
          Your sign-in is deleted. You&apos;re not part of a company, so there&apos;s nothing else to remove.
        </p>
        <DeleteAccountForm companyName={null} />
      </>
    );
  }

  if (membership.role === "employee") {
    return (
      <>
        <ul className="grid list-disc gap-1.5 pl-5 text-sm">
          <li>You leave {membership.companyName} and your sign-in is deleted.</li>
          <li>Your practice history, scorecards and assignments are deleted, and your admin&apos;s reports lose them.</li>
          <li>To come back, you&apos;d need a new invite link from your admin.</li>
        </ul>
        <DeleteAccountForm companyName={null} />
      </>
    );
  }

  const members = await listMembers(user);
  const others = members.filter((m) => m.userId !== user.id);
  const otherAdmins = others.filter((m) => m.role === "admin");

  if (otherAdmins.length > 0) {
    return (
      <>
        <ul className="grid list-disc gap-1.5 pl-5 text-sm">
          <li>
            You leave {membership.companyName}. It stays, with {plural(otherAdmins.length, "other admin", "other admins")}{" "}
            in charge.
          </li>
          <li>Your own practice history, scorecards and assignments are deleted. Personas you made stay with the company.</li>
          <li>Your sign-in is deleted.</li>
        </ul>
        <DeleteAccountForm companyName={null} />
      </>
    );
  }

  // The only admin: the company goes too.
  const db = clientAs(user);
  const [personas, sessions] = await Promise.all([
    db.from("personas").select("id", { count: "exact", head: true }),
    db.from("practice_sessions").select("id", { count: "exact", head: true }).neq("status", "empty"),
  ]);
  return (
    <>
      <div role="note" className="grid gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
        <p className="font-medium">
          You&apos;re the only admin, so this deletes {membership.companyName} for good, with everything in it:
        </p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            {others.length === 0
              ? "No one else is in the company."
              : `${plural(others.length, "person loses", "people lose")} access. Their sign-ins stay, but their practice history and scores are deleted.`}
          </li>
          <li>{plural(personas.count ?? 0, "persona", "personas")}, with their hidden instructions and assignments.</li>
          <li>{plural(sessions.count ?? 0, "practice session", "practice sessions")}, with their transcripts and scorecards.</li>
          <li>Invite links and reports.</li>
        </ul>
      </div>
      {others.length > 0 ? (
        <p className="text-sm">
          Want the company to carry on without you?{" "}
          <Link href="/app#team" className="font-medium underline underline-offset-4">
            Make someone else an admin
          </Link>{" "}
          first. Then deleting your account only removes you.
        </p>
      ) : null}
      <DeleteAccountForm companyName={membership.companyName} />
    </>
  );
}
