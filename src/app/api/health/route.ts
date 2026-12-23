import { connection } from "next/server";

// GET /api/health: which deployment is serving. The live check (.github/workflows/live-check.yml)
// reads it to know when a new preview deployment is live before testing it.
// No database, no sign-in, nothing private: the deployment id is already in each deployment's own URL.
export async function GET() {
  await connection(); // read at request time, never baked in at build
  return Response.json(
    { ok: true, deployment: process.env.AMPLIFY_DEPLOYMENT_ID ?? "local" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
