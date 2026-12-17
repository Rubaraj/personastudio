import { serviceClient } from "@/lib/backend";
import { hasSecretHeader } from "@/lib/secret-header";

// POST /api/jobs/demo-repair, called every night by an Amazon EventBridge schedule with the
// x-jobs-secret header. Puts the shared demo's own content back exactly as seeded (the three
// demo personas, the demo admin and employee, and the employee's demo assignments) and clears
// voice sessions that never connected. Then rebuilds the sample team's practice history, so the
// team report always has recent data. Nothing a visitor made is changed or deleted.
// It takes milliseconds and is safe to repeat, because EventBridge retries a failed call.

export async function POST(request: Request) {
  if (!hasSecretHeader(request, "x-jobs-secret", process.env.JOBS_SECRET)) {
    return Response.json({ error: "not allowed" }, { status: 401 });
  }
  const db = serviceClient();
  const { data, error } = await db.rpc("repair_demo");
  if (error) {
    console.error("demo repair failed:", error.code ?? "", error.message);
    return Response.json({ ok: false }, { status: 500 });
  }
  const team = await db.rpc("refresh_demo_team");
  if (team.error) console.error("demo team refresh failed:", team.error.code ?? "", team.error.message);
  const result = { ...(data as Record<string, unknown>), team: team.error ? { ok: false } : team.data };
  console.log("demo repair:", JSON.stringify(result));
  return Response.json(result);
}
