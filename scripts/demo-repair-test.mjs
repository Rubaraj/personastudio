// Proves the nightly demo repair: it puts the shared demo's own content back, and leaves what
// visitors made alone. LOCAL ONLY: it damages the local demo on purpose (through the server
// client, which the app's users can't do), then calls the repair endpoint with the jobs key.
// Note: removing the demo employee also removes their local practice history.
//
// Needs: AMPLIFY_BACKEND_URL (http://localhost:...), APP_URL (default http://localhost:3000), JOBS_SECRET
// (and AWS_REGION plus placeholder AWS credentials for the local server client).
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

const url = process.env.AMPLIFY_BACKEND_URL ?? "";
const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.JOBS_SECRET;
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(url) || !/^http:\/\/(localhost|127\.0\.0\.1)/.test(appUrl) || !secret) {
  console.error("Local only: set AMPLIFY_BACKEND_URL and APP_URL to localhost addresses, and JOBS_SECRET.");
  process.exit(1);
}
const db = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("demo-repair-test") });
const results = [];
function expect(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
}
const must = (step, r) => {
  if (r.error) throw new Error(`${step}: ${r.error.message}`);
  return r.data;
};
const repair = (key) =>
  fetch(`${appUrl}/api/jobs/demo-repair`, { method: "POST", headers: key ? { "x-jobs-secret": key } : {} });

const company = must("demo company", await db.from("companies").select("id").eq("is_demo", true).order("created_at").limit(1).single());
const people = must("demo people", await db.from("members").select("user_id, role").eq("company_id", company.id).eq("protected", true)
  .not("user_id", "like", "demo-team-%")); // the sample team isn't Avery or Jordan
const avery = people.find((p) => p.role === "admin")?.user_id;
const jordan = people.find((p) => p.role === "employee")?.user_id;
const ours = must("demo personas", await db.from("personas").select("id, demo_key, title").eq("company_id", company.id).not("demo_key", "is", null));
const byKey = Object.fromEntries(ours.map((p) => [p.demo_key, p]));
if (!avery || !jordan || !byKey.emily || !byKey.marcus || !byKey.priya) throw new Error("Run scripts/seed-demo.mjs first.");

let visitorPersona;
try {
  expect("The endpoint refuses a call with no key", (await repair(null)).status === 401);
  expect("The endpoint refuses a wrong key", (await repair("wrong-key")).status === 401);

  // Something a visitor made: a persona and a practice on it.
  visitorPersona = must("visitor persona", await db.from("personas").insert({
    company_id: company.id, title: "Visitor's own persona", persona_name: "Val Visitor", persona_role: "Customer",
    briefing: "Made by a visitor.", rubric: [{ name: "Empathy", description: "Listens." }], created_by: avery,
  }).select("id").single()).id;
  const visitorSession = must("visitor practice", await db.from("practice_sessions").insert({
    company_id: company.id, persona_id: visitorPersona, employee_id: avery,
  }).select("id").single()).id;
  // An old voice session that never connected (nothing was said).
  const oldEmpty = must("old empty call", await db.from("practice_sessions").insert({
    company_id: company.id, persona_id: visitorPersona, employee_id: avery, mode: "voice",
    started_at: new Date(Date.now() - 2 * 86400_000).toISOString(),
  }).select("id").single()).id;

  // Damage the demo's own content.
  must("archive Emily", await db.from("personas").update({ archived_at: new Date().toISOString() }).eq("id", byKey.emily.id));
  must("rewrite Marcus", await db.from("personas").update({ title: "Hijacked", briefing: "Rewritten." }).eq("id", byKey.marcus.id));
  must("rewrite Marcus's instructions", await db.from("persona_secrets").update({ instructions: "Rewritten." }).eq("persona_id", byKey.marcus.id));
  must("delete Priya", await db.from("personas").delete().eq("id", byKey.priya.id));
  must("remove Jordan", await db.from("members").delete().eq("user_id", jordan));

  const started = Date.now();
  const res = await repair(secret);
  const body = await res.json().catch(() => ({}));
  const ms = Date.now() - started;
  expect(`The repair answers well inside EventBridge's 5 seconds (${ms} ms)`, res.ok && ms < 3000, JSON.stringify(body));
  expect("It reports what it fixed", body.members_restored >= 1 && body.personas_restored >= 3 && body.assignments_restored >= 2 && body.sessions_cleared >= 1, JSON.stringify(body));

  expect("The sample team's practice is rebuilt", body.team?.ok === true && body.team.sessions >= 20, JSON.stringify(body.team));

  const after = must("personas after", await db.from("personas")
    .select("id, demo_key, title, archived_at, protected").eq("company_id", company.id).not("demo_key", "is", null));
  const a = Object.fromEntries(after.map((p) => [p.demo_key, p]));
  expect("Emily is restored and locked", a.emily && !a.emily.archived_at && a.emily.protected);
  expect("Marcus's text is back as seeded", a.marcus?.title === byKey.marcus.title && a.marcus.protected);
  const secretAfter = must("Marcus secret", await db.from("persona_secrets").select("instructions").eq("persona_id", a.marcus.id).single());
  expect("Marcus's hidden instructions are back", secretAfter.instructions.startsWith("You are Marcus"));
  expect("Priya is re-created", a.priya?.title === byKey.priya.title && a.priya.protected);
  const teamPriya = must("team on Priya", await db.from("practice_sessions").select("id")
    .eq("persona_id", a.priya.id).like("employee_id", "demo-team-%"));
  expect("The sample team's practice is back on the re-created Priya", teamPriya.length >= 1);
  const jordanBack = must("Jordan", await db.from("members").select("role, protected").eq("user_id", jordan).maybeSingle());
  expect("Jordan is back in the demo as the employee", jordanBack?.role === "employee" && jordanBack.protected);
  const assigned = must("assignments", await db.from("assignments").select("persona_id, protected").eq("employee_id", jordan));
  expect("Jordan has Emily and Priya assigned again",
    [a.emily.id, a.priya.id].every((id) => assigned.some((x) => x.persona_id === id && x.protected)));

  const visitorStill = must("visitor persona after", await db.from("personas").select("title, protected").eq("id", visitorPersona).maybeSingle());
  expect("The visitor's persona is untouched", visitorStill?.title === "Visitor's own persona" && !visitorStill.protected);
  const sessionStill = must("visitor practice after", await db.from("practice_sessions").select("id").eq("id", visitorSession).maybeSingle());
  expect("The visitor's practice is untouched", Boolean(sessionStill));
  const emptyGone = must("old empty call after", await db.from("practice_sessions").select("id").eq("id", oldEmpty).maybeSingle());
  expect("The old call that never connected is cleared", !emptyGone);

  const again = await (await repair(secret)).json();
  expect("A second run changes nothing",
    again.members_restored === 0 && again.personas_restored === 0 && again.assignments_restored === 0, JSON.stringify(again));
} finally {
  if (visitorPersona) await db.from("personas").delete().eq("id", visitorPersona);
}

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exitCode = failed ? 1 : 0;
