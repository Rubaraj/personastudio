import { billingEnabled, syncAllCompanies } from "@/lib/billing";
import { hasSecretHeader } from "@/lib/secret-header";

// POST /api/jobs/billing-sync, called every night by an Amazon EventBridge schedule with the
// x-jobs-secret header. For every real company (never the shared demo): puts it on the free Starter
// plan in App Monetization if it has no subscription, sets its plan to match its subscription (a
// company whose paid plan ended goes back to Starter), and counts anyone not yet counted this billing
// period. Safe to repeat: each person's count carries a fixed token. Any failure answers 500, so
// EventBridge retries it. Does nothing where billing is off.
export async function POST(request: Request) {
  if (!hasSecretHeader(request, "x-jobs-secret", process.env.JOBS_SECRET)) {
    return Response.json({ error: "not allowed" }, { status: 401 });
  }
  if (!billingEnabled()) return Response.json({ ok: true, billing: "off" });
  try {
    const result = await syncAllCompanies();
    const ok = result.failed === 0;
    (ok ? console.log : console.error)("billing sync:", JSON.stringify(result));
    return Response.json({ ok, ...result }, { status: ok ? 200 : 500 });
  } catch (e) {
    console.error(`billing sync failed (${(e as { name?: string })?.name ?? "Error"})`);
    return Response.json({ ok: false }, { status: 500 });
  }
}
