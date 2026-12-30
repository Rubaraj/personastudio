// Paid plans through AWS App Monetization. The company is the customer: its id is the "user id" on
// every call. Our database keeps enforcing the limits; billing only decides which plan a company is on
// (public.set_company_plan_from_billing). Everything here is off unless MONETIZATION_APP_ID is set
// (it isn't on the local stack or in CI), and never touches the shared demo.
//
// Logs use fixed strings plus the error's name only: AWS errors can carry request text.
import "server-only";
import { headers } from "next/headers";
import { ListPlansCommand } from "@aws-sdk/client-appmonetization";
import { serviceClient } from "@/lib/backend";
import * as monetize from "@/lib/monetize";
import { SITE_URL } from "@/lib/site";
import {
  SEAT_EVENT,
  periodKey,
  planForSubscription,
  planFromName,
  seatToken,
  seatsToReport,
  type PlanId,
} from "@/lib/billing-core";

/** True when this environment takes payments (sandbox or live). */
export function billingEnabled(): boolean {
  return Boolean(process.env.MONETIZATION_APP_ID?.trim());
}

const errName = (e: unknown) => (e as { name?: string })?.name ?? "Error";
const logFail = (what: string, e: unknown) => console.error(`billing: ${what} failed (${errName(e)})`);

/**
 * The site's public origin for the hosted pages' return links: APP_ORIGIN, which a deployed environment
 * sets. Only a local dev server may derive it from the request (the Host header is client-controlled).
 */
export async function appOrigin(): Promise<string> {
  if (process.env.APP_ORIGIN) return new URL(process.env.APP_ORIGIN).origin;
  const h = await headers();
  const host = h.get("host") ?? "";
  if (process.env.NODE_ENV === "production" || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) {
    throw new Error("Cannot resolve the app origin: set APP_ORIGIN");
  }
  return `http://${host}`;
}

/** For calls whose links are never followed (putting a company on the free plan). */
const quietOrigin = () => (process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : SITE_URL);

// --- Plans: App Monetization ids <-> our plan ids, matched by name, cached for 10 minutes.

type PlanMaps = { nameById: Map<string, string>; idByPlan: Map<PlanId, string>; at: number };
let planCache: PlanMaps | undefined;

async function plans(): Promise<PlanMaps> {
  if (planCache && Date.now() - planCache.at < 10 * 60_000) return planCache;
  const { client, app } = monetize.monetization();
  const nameById = new Map<string, string>();
  const idByPlan = new Map<PlanId, string>();
  let nextToken: string | undefined;
  do {
    // The sandbox reads the draft plans; live reads the published ones.
    const page = await client.send(new ListPlansCommand({
      appId: app.appId, scope: app.scope, nextToken, ...(app.scope === "live" ? { stage: "PUBLISHED" as const } : {}),
    }));
    for (const p of page.plans ?? []) {
      const name = p.definition?.name;
      if (!p.planId || !name) continue;
      nameById.set(p.planId, name);
      const ours = planFromName(name);
      if (ours) idByPlan.set(ours, p.planId);
    }
    nextToken = page.nextToken;
  } while (nextToken);
  planCache = { nameById, idByPlan, at: Date.now() };
  return planCache;
}

/** The App Monetization plan id for one of our plans. Throws if that plan isn't set up. */
export async function billingPlanId(plan: PlanId): Promise<string> {
  const id = (await plans()).idByPlan.get(plan);
  if (!id) throw new Error(`No App Monetization plan named ${plan}`);
  return id;
}

// --- Companies

type CompanyInfo = { id: string; isDemo: boolean; planId: string };

async function company(companyId: string): Promise<CompanyInfo | null> {
  const { data, error } = await serviceClient()
    .from("companies").select("id, is_demo, plan_id").eq("id", companyId).maybeSingle();
  if (error) throw new Error(`company lookup: ${error.code ?? ""}`);
  return data ? { id: data.id, isDemo: data.is_demo, planId: data.plan_id } : null;
}

async function companyOfUser(userId: string): Promise<string | null> {
  const { data, error } = await serviceClient()
    .from("members").select("company_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`member lookup: ${error.code ?? ""}`);
  return data?.company_id ?? null;
}

/** True when the owner set this company's plan by hand (scripts/plans.mjs): billing leaves it alone. */
export async function isManualPlan(companyId: string): Promise<boolean> {
  const { data, error } = await serviceClient()
    .from("billing_accounts").select("manual").eq("company_id", companyId).maybeSingle();
  if (error) throw new Error(`billing account lookup: ${error.code ?? ""}`);
  return data?.manual === true;
}

/**
 * Starts a billing record the first time we see a company. A company already on a paid plan before
 * billing existed got it from the owner by hand, so it is marked manual and keeps that plan.
 */
async function ensureAccount(info: CompanyInfo): Promise<void> {
  const { error } = await serviceClient().from("billing_accounts")
    .upsert({ company_id: info.id, manual: info.planId !== "starter" }, { onConflict: "company_id", ignoreDuplicates: true });
  if (error) throw new Error(`billing account create: ${error.code ?? ""}`);
}

/**
 * Puts a company on the free Starter plan in App Monetization if it has no subscription yet. No card:
 * App Monetization answers "payment not required" for a $0 plan. Returns what happened.
 */
export async function ensureStarter(companyId: string): Promise<"off" | "skipped" | "exists" | "started" | "unexpected"> {
  if (!billingEnabled()) return "off";
  const info = await company(companyId);
  if (!info || info.isDemo) return "skipped";
  await ensureAccount(info);
  if (await isManualPlan(companyId)) return "skipped"; // a plan the owner gave by hand isn't billed
  const current = await monetize.getSubscription(companyId);
  if (current?.subscription?.planId) return "exists";
  const origin = quietOrigin();
  const outcome = await monetize.createSubscriptionCheckout(companyId, await billingPlanId("starter"), {
    returnUrl: `${origin}/app/usage`, refreshUrl: `${origin}/app/usage`,
  });
  return outcome.paymentNotRequired ? "started" : "unexpected";
}

/**
 * Reads the company's subscription and sets its plan to match (unless the owner set it by hand). Returns
 * the plan the company is now on, as far as billing knows, or null when there's nothing to do.
 */
export async function syncCompany(companyId: string): Promise<{ plan: PlanId | null; result: string }> {
  if (!billingEnabled()) return { plan: null, result: "off" };
  const info = await company(companyId);
  if (!info || info.isDemo) return { plan: null, result: "skipped" };
  await ensureAccount(info);
  const sub = await monetize.getSubscription(companyId);
  const { nameById } = await plans();
  const target = planForSubscription(sub, nameById);
  const db = serviceClient();
  const { error: saveError } = await db.from("billing_accounts").update({
    am_plan: sub?.subscription?.planId ? (nameById.get(sub.subscription.planId) ?? null) : null,
    period_ends_at: sub?.currentPeriodEndsAt?.toISOString() ?? null,
    synced_at: new Date().toISOString(),
  }).eq("company_id", companyId);
  if (saveError) throw new Error(`billing account save: ${saveError.code ?? ""}`);
  if (!target) return { plan: null, result: "unknown_plan" };
  const { data, error } = await db.rpc("set_company_plan_from_billing", { p_company: companyId, p_plan: target });
  if (error) throw new Error(`set plan: ${error.code ?? ""}`);
  return { plan: data === "manual" ? null : target, result: String(data) };
}

/**
 * Counts everyone in the company for the current billing period, once each: one "users" event per
 * person, with a token that makes a retry count once. Returns how many were counted now.
 */
export async function reportSeats(companyId: string): Promise<number> {
  if (!billingEnabled()) return 0;
  const info = await company(companyId);
  if (!info || info.isDemo || (await isManualPlan(companyId))) return 0;
  const sub = await monetize.getSubscription(companyId);
  if (!sub?.subscription?.planId) return 0; // not subscribed yet: ensureStarter runs first
  const period = periodKey(sub.currentPeriodEndsAt, new Date());
  const db = serviceClient();
  const [members, reported] = await Promise.all([
    db.from("members").select("user_id").eq("company_id", companyId),
    db.from("billing_seat_reports").select("user_id").eq("company_id", companyId).eq("period_key", period),
  ]);
  if (members.error || reported.error) throw new Error("seat lookup");
  const todo = seatsToReport(
    (members.data ?? []).map((m) => m.user_id),
    (reported.data ?? []).map((r) => r.user_id),
  );
  for (const userId of todo) {
    await monetize.meter(companyId, SEAT_EVENT, { clientToken: seatToken(companyId, userId, period) });
    const { error } = await db.from("billing_seat_reports")
      .upsert({ company_id: companyId, user_id: userId, period_key: period }, { onConflict: "company_id,user_id,period_key", ignoreDuplicates: true });
    if (error) throw new Error(`seat save: ${error.code ?? ""}`);
  }
  return todo.length;
}

/**
 * Before a company is deleted: cancel its paid subscription, so a deleted company stops being billed
 * (it ends with the current period). Throws if the cancel fails, so the caller deletes nothing.
 */
export async function cancelForDeletion(companyId: string): Promise<"off" | "none" | "free" | "already" | "cancelled"> {
  if (!billingEnabled()) return "off";
  const sub = await monetize.getSubscription(companyId);
  const planId = sub?.subscription?.planId;
  if (!planId) return "none";
  if (sub?.pendingChange && !sub.pendingChange.planId) return "already"; // a cancellation is already scheduled
  if (planFromName((await plans()).nameById.get(planId)) === "starter") return "free";
  await monetize.cancelSubscription(companyId);
  return "cancelled";
}

// --- Hooks from the app's actions. Best effort: never block sign-up or joining; the nightly sync retries.

/** After someone creates a company. */
export async function afterCompanyCreated(companyId: string): Promise<void> {
  if (!billingEnabled()) return;
  try {
    await ensureStarter(companyId);
    await reportSeats(companyId);
  } catch (e) {
    logFail("new company setup", e);
  }
}

/** After someone joins a company with an invite. */
export async function afterMemberJoined(userId: string): Promise<void> {
  if (!billingEnabled()) return;
  try {
    const companyId = await companyOfUser(userId);
    if (companyId) await reportSeats(companyId);
  } catch (e) {
    logFail("new member count", e);
  }
}

/** The nightly sync: every real company gets Starter if it has nothing, its plan checked, its people counted. */
export async function syncAllCompanies(): Promise<{ companies: number; failed: number; counted: number }> {
  const { data, error } = await serviceClient().from("companies").select("id").eq("is_demo", false);
  if (error) throw new Error(`company list: ${error.code ?? ""}`);
  let failed = 0;
  let counted = 0;
  for (const { id } of data ?? []) {
    try {
      await ensureStarter(id);
      await syncCompany(id);
      counted += await reportSeats(id);
    } catch (e) {
      failed++;
      logFail("company sync", e);
    }
  }
  return { companies: data?.length ?? 0, failed, counted };
}

/**
 * What the Usage page needs about billing, from our own database only (no AWS call on a page load):
 * whether billing is on, whether the owner set the plan by hand, and when the paid period ends.
 */
export async function getBillingView(companyId: string): Promise<{ enabled: boolean; manual: boolean; periodEndsAt: string | null }> {
  if (!billingEnabled()) return { enabled: false, manual: false, periodEndsAt: null };
  const { data, error } = await serviceClient()
    .from("billing_accounts").select("manual, period_ends_at").eq("company_id", companyId).maybeSingle();
  if (error) throw new Error(`billing account lookup: ${error.code ?? ""}`);
  return { enabled: true, manual: data?.manual === true, periodEndsAt: data?.period_ends_at ?? null };
}
