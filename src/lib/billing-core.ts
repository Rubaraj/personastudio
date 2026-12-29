// Billing rules with no server imports, so the unit tests can load them (scripts/billing-rules.mjs).
// The company is the App Monetization customer: its id is the "user id" every billing call carries.

import { createHash } from "node:crypto";

/** Our plan ids. App Monetization plans carry the same names: Starter, Team, Business. */
export type PlanId = "starter" | "team" | "business";

/** The App Monetization metric every plan bills by: one event per person per billing period. */
export const SEAT_EVENT = "employee_seat";

/** Plans an admin can buy from the Usage page. Starter is where every company starts. */
export const PAID_PLANS: readonly PlanId[] = ["team", "business"];

/** Our plan id for an App Monetization plan name, or null for a name we don't sell. */
export function planFromName(name: string | null | undefined): PlanId | null {
  const key = (name ?? "").trim().toLowerCase();
  return key === "starter" || key === "team" || key === "business" ? key : null;
}

/** A paid plan from a query string value (?plan=team), or null. */
export function paidPlanFrom(value: string | null | undefined): PlanId | null {
  const plan = planFromName(value);
  return plan && PAID_PLANS.includes(plan) ? plan : null;
}

/**
 * The plan a company should be on, from its subscription. `planNameById` maps App Monetization plan
 * ids to their names. No subscription, or one with no plan (it ended), means Starter. A plan we don't
 * recognise returns null: leave the company as it is rather than guess.
 */
export function planForSubscription(
  sub: { subscription?: { planId?: string } | null } | null,
  planNameById: ReadonlyMap<string, string>,
): PlanId | null {
  const planId = sub?.subscription?.planId;
  if (!planId) return "starter";
  return planFromName(planNameById.get(planId));
}

/**
 * Names the company's current billing period, so each person is counted once per period. It is the
 * date the period ends (2027-01-29) when App Monetization says, otherwise the calendar month (m2027-01).
 */
export function periodKey(currentPeriodEndsAt: Date | null | undefined, now: Date): string {
  if (currentPeriodEndsAt instanceof Date && !Number.isNaN(currentPeriodEndsAt.getTime())) {
    return currentPeriodEndsAt.toISOString().slice(0, 10);
  }
  return `m${now.toISOString().slice(0, 7)}`;
}

/**
 * The event's idempotency token for one person in one period: the same inputs always give the same
 * token, so a retry (or a lost database row) is still counted once. UUID-shaped, from a SHA-256 hash.
 */
export function seatToken(companyId: string, userId: string, period: string): string {
  const h = createHash("sha256").update(`seat:${companyId}:${userId}:${period}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Who still needs counting this period: members not already reported. */
export function seatsToReport(memberIds: readonly string[], reported: readonly string[]): string[] {
  const done = new Set(reported);
  return [...new Set(memberIds)].filter((id) => id && !done.has(id));
}

/** What the Usage page says after a checkout comes back (see /app/billing/return). */
export type ReturnNotice = "billing_upgraded" | "billing_processing" | "billing_incomplete" | "billing_synced";

/**
 * After checkout: confirmed only when the subscription is on the plan bought. `checkout=incomplete`
 * (sandbox) means it was abandoned or failed. Anything else, while not yet confirmed, is "processing".
 * Coming back from the billing portal (no plan bought) just reports that the details were refreshed.
 */
export function returnNotice(checkoutParam: string | null, target: PlanId | null, current: PlanId | null): ReturnNotice {
  if (target && current === target) return "billing_upgraded";
  if (checkoutParam === "incomplete") return "billing_incomplete";
  return target ? "billing_processing" : "billing_synced";
}
