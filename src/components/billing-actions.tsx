import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type BillingChoice = { id: string; name: string; price: string };

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * Paid plans for an admin (shown only when billing is on). Plain links, not forms or prefetching
 * Links: each one goes to our own /app/billing/* route, which sends the browser to AWS's payment or
 * billing page. A card is asked for there, and only when buying a paid plan.
 */
export function BillingActions({
  currentPlanId,
  choices,
  people,
  periodEndsAt,
}: {
  currentPlanId: string;
  choices: BillingChoice[];
  people: number;
  periodEndsAt: string | null;
}) {
  const onPaidPlan = currentPlanId !== "starter";
  const count = `${people} ${people === 1 ? "person" : "people"}`;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {onPaidPlan
          ? `Billed per person each month: ${count} right now, admins included.${periodEndsAt ? ` This billing month ends ${dateText(periodEndsAt)}.` : ""}`
          : "Starter is free for up to 5 people, with no card needed. Paid plans are billed per person each month, admins included."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {choices.map((c, i) => (
          <a
            key={c.id}
            href={`/app/billing/upgrade?plan=${c.id}`}
            className={cn(buttonVariants({ size: "sm", variant: i === 0 && !onPaidPlan ? "default" : "outline" }))}
          >
            {onPaidPlan ? "Switch to" : "Upgrade to"} {c.name} · {c.price}
          </a>
        ))}
        {onPaidPlan ? (
          <a href="/app/billing/manage" className={cn(buttonVariants({ size: "sm", variant: "ghost" }))}>
            Manage billing
          </a>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {onPaidPlan
          ? "Card, invoices and cancelling are on the secure billing page."
          : "You'll enter your card on a secure payment page, then come straight back here."}
      </p>
    </div>
  );
}
