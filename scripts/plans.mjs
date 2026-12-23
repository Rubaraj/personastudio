// The owner's view of every company's plan and usage, and the way to switch a company's plan.
// Admins can't change their own plan; this script does it with your AWS sign-in.
//
//   node scripts/plans.mjs --env preview list
//   node scripts/plans.mjs --env preview set <company-id> team
//   node scripts/plans.mjs --env production --confirm set <company-id> business   (production needs --confirm)
//
// --env local uses the local stack (http://localhost:3001). Plans are the ids in pricing_plans
// (starter, team, business; `node scripts/pricing.mjs --env <env> list` shows them).
import { execFileSync } from "node:child_process";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

const APP = "personastudio";
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const [, value] = args.splice(i, 2);
  return value;
};
const env = flag("--env");
const confirmed = args.includes("--confirm") && Boolean(args.splice(args.indexOf("--confirm"), 1));
const [command, companyId, planId] = args;

if (!["local", "preview", "production"].includes(env ?? "") || !["list", "set"].includes(command ?? "")) {
  console.error("Usage: node scripts/plans.mjs --env <local|preview|production> <list|set> [company-id plan]");
  process.exit(1); // nothing is open yet, so exiting here is safe
}
if (env === "production" && command !== "list" && !confirmed) {
  console.error("This changes a live company's plan. Add --confirm to go ahead.");
  process.exit(1);
}

const aws = (...a) => execFileSync("aws", ["amplifygen3", ...a, "--app", APP, "--env", env], { encoding: "utf8" });
process.env.AWS_REGION ??= "us-east-2"; // where the app's backend runs
let db;
if (env === "local") {
  process.env.AWS_ACCESS_KEY_ID ??= "local";
  process.env.AWS_SECRET_ACCESS_KEY ??= "local";
  db = createClient("http://localhost:3001", { awsCredentialsProvider: defaultChainCredentialsProvider("plans") });
} else {
  const url = JSON.parse(aws("backend", "info", "--output", "json")).BackendUrl;
  db = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("plans") });
}

const of = (used, max) => (max === null ? `${used}` : `${used}/${max}`);

async function list() {
  const { data, error } = await db.rpc("plan_overview");
  if (error) throw new Error(error.message);
  console.log(`${data.length} companies (voice minutes are this calendar month, UTC)\n`);
  console.log(`${"company".padEnd(32)} ${"plan".padEnd(10)} ${"people".padStart(7)} ${"personas".padStart(9)} ${"voice min".padStart(10)}  out of minutes   id`);
  for (const c of data) {
    const name = `${c.company_name}${c.is_demo && !/demo/i.test(c.company_name) ? " (demo)" : ""}`.slice(0, 32);
    const minutes = Math.round(c.voice_seconds_this_month / 60);
    const allowance = c.voice_minutes_per_person === null ? "" : ` (${c.voice_minutes_per_person}/person)`;
    console.log(
      `${name.padEnd(32)} ${c.plan_id.padEnd(10)} ${of(c.people, c.max_people).padStart(7)} ${of(c.personas, c.max_personas).padStart(9)} ${String(minutes).padStart(10)}${allowance.padEnd(14)} ${String(c.people_out_of_minutes).padStart(3)}   ${c.company_id}`,
    );
  }
}

async function setPlan() {
  if (!companyId || !planId) throw new Error("Name the company and the plan, for example: set <company-id> team");
  const plan = await db.from("pricing_plans").select("id, name").eq("id", planId).maybeSingle();
  if (plan.error) throw new Error(plan.error.message);
  if (!plan.data) throw new Error(`No plan called "${planId}". Run "node scripts/pricing.mjs --env ${env} list" to see them.`);
  const result = await db.from("companies").update({ plan_id: planId }).eq("id", companyId).select("name, plan_id");
  if (result.error) throw new Error(result.error.message);
  if (result.data.length === 0) throw new Error(`No company with id "${companyId}". Run "list" to see them.`);
  console.log(`${result.data[0].name} is now on ${plan.data.name}.\n`);
  await list();
}

try {
  await (command === "list" ? list() : setPlan());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
