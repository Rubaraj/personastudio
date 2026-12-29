import { appOrigin, billingPlanId } from "@/lib/billing";
import { paidPlanFrom } from "@/lib/billing-core";
import { backToUsage, billingAdmin, prefetchAnswer, toHosted } from "@/lib/billing-routes";
import * as monetize from "@/lib/monetize";

// GET /app/billing/upgrade?plan=team|business: an admin buys a paid plan for their company. Sends them
// to the payment page (a card is asked for here, never on the free plan), or straight back when no
// payment is needed. The plan in the link is only which plan to buy; who pays comes from the session.

export async function GET(req: Request) {
  const prefetch = prefetchAnswer(req);
  if (prefetch) return prefetch;
  const plan = paidPlanFrom(new URL(req.url).searchParams.get("plan"));
  if (!plan) return backToUsage();
  const who = await billingAdmin();
  if (who instanceof Response) return who;
  try {
    const origin = await appOrigin();
    const outcome = await monetize.createSubscriptionCheckout(who.membership.companyId, await billingPlanId(plan), {
      returnUrl: `${origin}/app/billing/return?plan=${plan}`,
      refreshUrl: `${origin}/app/billing/upgrade?plan=${plan}`,
    });
    if (outcome.paymentRequired?.checkoutUrl) return toHosted(outcome.paymentRequired.checkoutUrl);
    if (outcome.planSelectionRequired?.pricingUrl) return toHosted(outcome.planSelectionRequired.pricingUrl);
    // Nothing to pay (a card is already on file, or a downgrade): confirm it the same way as a payment.
    return new Response(null, { status: 303, headers: { "Cache-Control": "no-store", Location: `/app/billing/return?plan=${plan}` } });
  } catch (e) {
    console.error(`billing: checkout failed (${(e as { name?: string })?.name ?? "Error"})`);
    return backToUsage("billing_unavailable");
  }
}
