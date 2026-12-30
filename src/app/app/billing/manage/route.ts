import { appOrigin } from "@/lib/billing";
import { backToUsage, billingAdmin, prefetchAnswer, toHosted } from "@/lib/billing-routes";
import * as monetize from "@/lib/monetize";

// GET /app/billing/manage: an admin opens AWS's billing page for their company (card, invoices,
// change or cancel the plan). Coming back runs the same check as after a payment.

export async function GET(req: Request) {
  const prefetch = prefetchAnswer(req);
  if (prefetch) return prefetch;
  const who = await billingAdmin();
  if (who instanceof Response) return who;
  try {
    const origin = await appOrigin();
    const { url } = await monetize.createBillingPortalSession(who.membership.companyId, {
      returnUrl: `${origin}/app/billing/return`,
      refreshUrl: `${origin}/app/billing/manage`,
      sessionDurationSeconds: 60 * 60,
    });
    return toHosted(url);
  } catch (e) {
    console.error(`billing: portal failed (${(e as { name?: string })?.name ?? "Error"})`);
    return backToUsage("billing_unavailable");
  }
}
