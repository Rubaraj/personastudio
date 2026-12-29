import { reportSeats, syncCompany } from "@/lib/billing";
import { paidPlanFrom, returnNotice, type PlanId } from "@/lib/billing-core";
import { backToUsage, billingAdmin, prefetchAnswer } from "@/lib/billing-routes";

// GET /app/billing/return: where AWS sends an admin back after checkout or the billing page. The link
// itself proves nothing: the company's subscription is read from AWS (a few tries, because it can trail
// the redirect), its plan set to match, and its people counted for the new billing period.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(req: Request) {
  const prefetch = prefetchAnswer(req);
  if (prefetch) return prefetch;
  const params = new URL(req.url).searchParams;
  const target = paidPlanFrom(params.get("plan"));
  const checkout = params.get("checkout");
  const who = await billingAdmin();
  if (who instanceof Response) return who;
  const companyId = who.membership.companyId;

  let current: PlanId | null = null;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      current = (await syncCompany(companyId)).plan;
      if (!target || current === target || checkout === "incomplete") break;
      await wait(1500);
    }
    await reportSeats(companyId);
  } catch (e) {
    console.error(`billing: return sync failed (${(e as { name?: string })?.name ?? "Error"})`);
    return backToUsage("billing_processing");
  }
  return backToUsage(returnNotice(checkout, target, current));
}
