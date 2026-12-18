import { serviceClient } from "@/lib/backend";
import { hasSecretHeader } from "@/lib/secret-header";

// POST /api/jobs/demo-repair, called every night by an Amazon EventBridge schedule with the
// x-jobs-secret header. Puts the shared demo's own content back exactly as seeded (the three
// demo personas, the demo admin and employee, and the employee's demo assignments) and clears
// voice sessions that never connected. Then rebuilds the sample team's practice history, so the
// team report always has recent data. Nothing a visitor made is changed or deleted.
// It takes milliseconds and is safe to repeat, because EventBridge retries a failed call.
// Any failure answers 500, so EventBridge does retry it.

type JobResult = { ok?: boolean } & Record<string, unknown>;

export async function POST(request: Request) {
  if (!hasSecretHeader(request, "x-jobs-secret", process.env.JOBS_SECRET)) {
    return Response.json({ error: "not allowed" }, { status: 401 });
  }
  const db = serviceClient();
  const repair = await db.rpc("repair_demo");
  if (repair.error) console.error("demo repair failed:", repair.error.code ?? "", repair.error.message);
  const team = await db.rpc("refresh_demo_team");
  if (team.error) console.error("demo team refresh failed:", team.error.code ?? "", team.error.message);

  const repaired = (repair.error ? { ok: false } : (repair.data as JobResult)) ?? { ok: false };
  const refreshed = (team.error ? { ok: false } : (team.data as JobResult)) ?? { ok: false };
  const result = { ...repaired, team: refreshed };
  const ok = repaired.ok === true && refreshed.ok === true;
  if (ok) console.log("demo repair:", JSON.stringify(result));
  else console.error("demo repair did not finish:", JSON.stringify(result));
  return Response.json(result, { status: ok ? 200 : 500 });
}
