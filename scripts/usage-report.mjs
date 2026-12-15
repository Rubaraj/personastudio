// Estimated AI spend per day, from the app's own counters, at the unit costs measured in
// docs/COSTS.md. Read-only. Works locally and against a deployed environment:
//   local:    AMPLIFY_BACKEND_URL=http://localhost:3001 node scripts/usage-report.mjs
//   deployed: AMPLIFY_BACKEND_URL=<backend URL from `aws amplifygen3 backend info --env preview`> \
//             AWS_REGION=us-east-2 node scripts/usage-report.mjs      (uses your AWS sign-in)
// Optional: DAYS=30 (default 30).
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

// Measured Dec 14, 2026 (docs/COSTS.md).
const COST = {
  draft: 0.0017, // one AI persona draft
  turn: 0.00008, // one persona reply in a text practice (Nova Lite; grows slowly with history)
  score: 0.0022, // one scorecard (text or voice)
  voiceMinute: 0.0118, // Nova Sonic + relay, per minute of call
};

const url = process.env.AMPLIFY_BACKEND_URL;
if (!url) {
  console.error("Set AMPLIFY_BACKEND_URL.");
  process.exit(1);
}
const days = Number(process.env.DAYS ?? 30);
const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
const db = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("usage-report") });

const usage = await db.from("ai_usage").select("day, kind, count").gte("day", since);
if (usage.error) throw new Error(usage.error.message);
const calls = await db
  .from("practice_sessions")
  .select("started_at, relay_started_at, voice_seconds")
  .eq("mode", "voice")
  .gte("started_at", since);
if (calls.error) throw new Error(calls.error.message);

const byDay = new Map();
const row = (day) => byDay.get(day) ?? byDay.set(day, { draft: 0, turn: 0, score: 0, voice: 0, voiceSeconds: 0 }).get(day);
// Voice calls are counted from the sessions that connected (the old daily call counter, kind
// "voice", is no longer used since daily voice use moved to minutes).
for (const u of usage.data) if (u.kind !== "voice") row(u.day)[u.kind] += u.count;
for (const c of calls.data) {
  const r = row(c.started_at.slice(0, 10));
  if (c.relay_started_at) r.voice += 1;
  r.voiceSeconds += c.voice_seconds ?? 0;
}

let total = 0;
console.log("day         drafts  replies  scores  voice calls  voice min   est. cost");
for (const [day, r] of [...byDay.entries()].sort()) {
  const cost = r.draft * COST.draft + r.turn * COST.turn + r.score * COST.score + (r.voiceSeconds / 60) * COST.voiceMinute;
  total += cost;
  console.log(
    `${day}  ${String(r.draft).padStart(6)}  ${String(r.turn).padStart(7)}  ${String(r.score).padStart(6)}  ${String(r.voice).padStart(11)}  ${(r.voiceSeconds / 60).toFixed(1).padStart(9)}  $${cost.toFixed(4).padStart(8)}`,
  );
}
console.log(`\nEstimated AI spend over the last ${days} days: $${total.toFixed(4)} (plus about $1.20 a month fixed).`);
console.log("This counts app activity only. Test scripts and local testing also use AI: see Cost Explorer for the real bill.");
