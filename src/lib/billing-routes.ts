// Shared by the /app/billing/* routes. They are full-page GET navigations from plain links (no form
// post, so our CSP's form-action 'self' doesn't block the hop to AWS's pages). Each one answers with a
// redirect only: never an error page, never a cookie, never the hosted URL in a log.
import "server-only";
import { readCurrentUser, type CurrentUser } from "@/lib/backend";
import { getMembership, type Membership } from "@/lib/data";
import { billingEnabled, isManualPlan } from "@/lib/billing";
import * as monetize from "@/lib/monetize";
import type { NoticeCode } from "@/lib/notices";

const HEADERS = { ...monetize.HOSTED_REDIRECT_HEADERS, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

/** A redirect back into the app (relative), optionally with a notice for the Usage page. */
export function backToUsage(notice?: NoticeCode): Response {
  return new Response(null, { status: 303, headers: { ...HEADERS, Location: notice ? `/app/usage?notice=${notice}` : "/app/usage" } });
}

/** A redirect to a hosted AWS page or the payment page. Only https URLs are followed. */
export function toHosted(url: string): Response {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("untrusted billing URL");
  return new Response(null, { status: 303, headers: { ...HEADERS, Location: parsed.href } });
}

/** Browser and framework prefetches mint nothing. */
export function prefetchAnswer(req: Request): Response | null {
  return monetize.isPrefetchRequest((n) => req.headers.get(n)) ? new Response(null, { status: 204, headers: HEADERS }) : null;
}

/**
 * The signed-in admin of a real company with billing on, or the redirect to send instead. The user
 * comes from the session cookie only, never from the request's query or body.
 */
export async function billingAdmin(): Promise<{ user: CurrentUser; membership: Membership } | Response> {
  const user = await readCurrentUser();
  if (!user) return new Response(null, { status: 303, headers: { ...HEADERS, Location: "/signin" } });
  if (!billingEnabled()) return backToUsage();
  const membership = await getMembership(user);
  if (!membership || membership.isDemo) return backToUsage();
  if (membership.role !== "admin") return backToUsage("billing_admins_only");
  if (await isManualPlan(membership.companyId)) return backToUsage("billing_manual");
  if (!monetize.allowHostedMint(user.id)) return backToUsage("billing_unavailable");
  return { user, membership };
}
