import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { BillingActions, type BillingChoice } from "@/components/billing-actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UpgradeRequestForm, type PlanChoice } from "@/components/upgrade-request";
import { getBillingView } from "@/lib/billing";
import { getCompanyUsage, getMembership, getPlanStatus, requireUser } from "@/lib/data";
import { noticeFor } from "@/lib/notices";
import { isFull, limitText, minutesText, resetText, usedMinutes } from "@/lib/plans";
import { formatPrice, getPricingPlans } from "@/lib/pricing";

export const metadata = { title: "Usage & plan · PersonaStudio" };

export default function UsagePage({ searchParams }: PageProps<"/app/usage">) {
  return (
    <AppShell>
      <UsageView searchParams={searchParams} />
    </AppShell>
  );
}

const ofText = (used: number, cap: number) => `${used.toLocaleString("en-US")} of ${cap.toLocaleString("en-US")}`;

async function UsageView({ searchParams }: { searchParams: PageProps<"/app/usage">["searchParams"] }) {
  const user = await requireUser();
  const [membership, params] = await Promise.all([getMembership(user), searchParams]);
  if (!membership) redirect("/app");
  if (membership.role !== "admin") redirect("/app/account");
  const notice = noticeFor(params.notice);

  const [plan, usage, plans, billing] = await Promise.all([
    getPlanStatus(user),
    getCompanyUsage(user),
    getPricingPlans(),
    membership.isDemo ? null : getBillingView(membership.companyId),
  ]);
  // Paid plans through AWS App Monetization when this environment takes payments; otherwise (and for
  // a plan the owner set by hand) the request form, as before.
  const selfServe = Boolean(billing?.enabled && !billing.manual);
  const billingChoices: BillingChoice[] = (plans ?? [])
    .filter((p) => p.id !== plan?.planId && (p.id === "team" || p.id === "business") && p.priceCents)
    .map((p) => ({ id: p.id, name: p.name, price: `${formatPrice(p)} ${p.priceUnit}` }));
  const allowance = plan?.voiceMinutes ?? null;
  const resets = resetText(new Date());
  const choices: PlanChoice[] = (plans ?? [])
    .filter((p) => p.id !== plan?.planId && p.priceCents !== 0)
    .map((p) => ({ id: p.id, label: `${p.name} · ${formatPrice(p)} ${p.priceUnit}` }));
  const outOfMinutes = usage && allowance !== null
    ? usage.people.filter((p) => p.voiceMonthSeconds >= allowance * 60).length
    : 0;

  return (
    <div className="grid gap-6">
      {notice ? (
        <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
          {notice}
        </p>
      ) : null}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Usage &amp; plan</h1>
        <p className="mt-1 text-muted-foreground">{membership.companyName}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{membership.isDemo ? "The shared demo" : `Your plan: ${plan?.planName ?? "Starter"}`}</CardTitle>
          <CardDescription>
            {membership.isDemo
              ? "The demo company is shared by every visitor. It has no plan limits, only a shared daily budget."
              : "What your company's plan includes, and how much of it is in use."}
          </CardDescription>
        </CardHeader>
        {membership.isDemo || !plan ? null : (
          <CardContent className="grid gap-5">
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted-foreground">People</dt>
                <dd className={`text-xl font-semibold ${isFull(plan.people, plan.maxPeople) ? "text-amber-600 dark:text-amber-400" : ""}`}>
                  {limitText(plan.people, plan.maxPeople, "person", "people")}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Personas</dt>
                <dd className={`text-xl font-semibold ${isFull(plan.personas, plan.maxPersonas) ? "text-amber-600 dark:text-amber-400" : ""}`}>
                  {limitText(plan.personas, plan.maxPersonas, "persona", "personas")}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Voice minutes per person</dt>
                <dd className="text-xl font-semibold">{allowance === null ? "No monthly limit" : `${allowance} a month`}</dd>
              </div>
            </dl>
            {selfServe ? (
              <BillingActions
                currentPlanId={plan.planId}
                choices={billingChoices}
                people={plan.people}
                periodEndsAt={billing?.periodEndsAt ?? null}
              />
            ) : null}
            {!selfServe && usage?.request ? (
              <p className="rounded-md border bg-muted/40 p-3 text-sm">
                You asked for <strong>{usage.request.planName}</strong> on{" "}
                {new Date(usage.request.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}. Your plan
                changes here as soon as it&apos;s switched. No payment is taken during early access.
              </p>
            ) : null}
            {selfServe ? null : <UpgradeRequestForm choices={choices} requested={usage?.request?.planId ?? null} />}
            <p className="text-xs text-muted-foreground">
              <Link href="/pricing" className="underline underline-offset-4">Compare plans</Link>
              {allowance === null ? "" : ` · Voice minutes start again on ${resets}.`}
            </p>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Voice minutes this month</CardTitle>
          <CardDescription>
            {allowance === null
              ? "Each person's live voice practice since the 1st (UTC)."
              : `Each person gets ${allowance} minutes a month, until ${resets}.${outOfMinutes ? ` ${outOfMinutes === 1 ? "1 person has" : `${outOfMinutes} people have`} used them all.` : ""}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!usage ? (
            <p className="text-sm text-muted-foreground">Usage couldn&apos;t be loaded just now. Please reload the page.</p>
          ) : (
            <ul className="divide-y">
              {usage.people.map((p) => {
                const out = allowance !== null && p.voiceMonthSeconds >= allowance * 60;
                const low = !out && allowance !== null && allowance * 60 - p.voiceMonthSeconds < 5 * 60 && p.voiceMonthSeconds > 0;
                return (
                  <li key={p.userId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate font-medium">{p.name || p.email}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {p.role === "admin" ? "Admin" : "Employee"} · {p.scoresMonth} {p.scoresMonth === 1 ? "scorecard" : "scorecards"} this month
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm tabular-nums">{minutesText(p.voiceMonthSeconds, allowance)}</span>
                      {out ? <Badge variant="destructive">Out of minutes</Badge> : low ? <Badge variant="outline">Almost out</Badge> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {usage ? (
        <Card>
          <CardHeader>
            <CardTitle>Today, across the company</CardTitle>
            <CardDescription>
              Daily safety limits that keep AI costs in check. They start again at midnight UTC.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-sm text-muted-foreground">Voice minutes</dt>
                <dd className="font-semibold tabular-nums">
                  {ofText(usedMinutes(usage.today.voiceSeconds), usage.today.voiceCapSeconds / 60)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Text replies</dt>
                <dd className="font-semibold tabular-nums">{ofText(usage.today.turns, usage.today.turnsCap)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Scorecards</dt>
                <dd className="font-semibold tabular-nums">{ofText(usage.today.scores, usage.today.scoresCap)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">AI drafts</dt>
                <dd className="font-semibold tabular-nums">{ofText(usage.today.drafts, usage.today.draftsCap)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
