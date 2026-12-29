// The owner's view of every company's plan and usage, and the way to switch a company's plan.
// Admins can't change their own plan; this script does it with your AWS sign-in.
//
//   node scripts/plans.mjs --env preview list
//   node scripts/plans.mjs --env preview set <company-id> team
//   node scripts/plans.mjs --env production --confirm set <company-id> business   (production needs --confirm)
//
// --env local uses the local stack (http://localhost:3001). Plans are the ids in pricing_plans
// (starter, team, business; `node scripts/pricing.mjs --env <env> list` shows them).
//
// Billing (AWS App Monetization): a company that pays for its plan is changed in its billing page, not
// here; this refuses one unless you add --force. Setting a paid plan here marks the company "manual"
// (a pilot or a deal): billing then leaves its plan alone and doesn't bill it. Setting it back to
// starter hands it back to billing.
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
const forced = args.includes("--force") && Boolean(args.splice(args.indexOf("--force"), 1));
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
  console.log(`${"company".padEnd(32)} ${"plan".padEnd(10)} ${"people".padStart(7)} ${"personas".padStart(9)} ${"voice min".padStart(10)}  out of minutes   ${"billing".padEnd(16)} id`);
  const waiting = data.filter((c) => c.requested_plan);
  const accounts = await db.from("billing_accounts").select("company_id, am_plan, manual");
  if (accounts.error) throw new Error(accounts.error.message);
  const billing = new Map(accounts.data.map((a) => [a.company_id, a.manual ? "manual" : a.am_plan ? `billed ${a.am_plan}` : ""]));
  for (const c of data) {
    const name = `${c.company_name}${c.is_demo && !/demo/i.test(c.company_name) ? " (demo)" : ""}`.slice(0, 32);
    const minutes = Math.round(c.voice_seconds_this_month / 60);
    const allowance = c.voice_minutes_per_person === null ? "" : ` (${c.voice_minutes_per_person}/person)`;
    console.log(
      `${name.padEnd(32)} ${c.plan_id.padEnd(10)} ${of(c.people, c.max_people).padStart(7)} ${of(c.personas, c.max_personas).padStart(9)} ${String(minutes).padStart(10)}${allowance.padEnd(14)} ${String(c.people_out_of_minutes).padStart(3)}   ${(billing.get(c.company_id) ?? "").padEnd(16)} ${c.company_id}`,
    );
  }
  console.log(waiting.length ? `\nUpgrade requests waiting (${waiting.length}):` : "\nNo upgrade requests waiting.");
  for (const c of waiting) {
    console.log(`  ${c.company_name}: ${c.plan_id} -> ${c.requested_plan} (asked ${c.requested_at.slice(0, 10)})   set ${c.company_id} ${c.requested_plan}`);
  }
}

async function setPlan() {
  if (!companyId || !planId) throw new Error("Name the company and the plan, for example: set <company-id> team");
  const plan = await db.from("pricing_plans").select("id, name").eq("id", planId).maybeSingle();
  if (plan.error) throw new Error(plan.error.message);
  if (!plan.data) throw new Error(`No plan called "${planId}". Run "node scripts/pricing.mjs --env ${env} list" to see them.`);
  const account = await db.from("billing_accounts").select("am_plan, manual").eq("company_id", companyId).maybeSingle();
  if (account.error) throw new Error(account.error.message);
  const paying = account.data && !account.data.manual && /^(team|business)$/i.test(account.data.am_plan ?? "");
  if (paying && !forced) {
    throw new Error(`This company pays for ${account.data.am_plan} through App Monetization. Its admin changes the plan on the billing page. Add --force to override: the company is then marked manual and billing stops changing its plan (cancel its subscription in the App Monetization console so it isn't charged too).`);
  }
  const result = await db.from("companies").update({ plan_id: planId }).eq("id", companyId).select("name, plan_id");
  if (result.error) throw new Error(result.error.message);
  if (result.data.length === 0) throw new Error(`No company with id "${companyId}". Run "list" to see them.`);
  // A plan switch answers the company's open upgrade request, whichever plan it named.
  const handled = await db.from("upgrade_requests").update({ handled_at: new Date().toISOString() })
    .eq("company_id", companyId).is("handled_at", null).select("plan_id");
  if (handled.error) throw new Error(handled.error.message);
  if (handled.data.length) console.log(`Marked their request for ${handled.data[0].plan_id} as handled.`);
  // A plan given by hand isn't billed; starter hands the company back to billing.
  const manual = planId !== "starter";
  const marked = await db.from("billing_accounts").upsert({ company_id: companyId, manual }, { onConflict: "company_id" });
  if (marked.error) throw new Error(marked.error.message);
  console.log(manual
    ? "Marked manual: billing leaves this plan alone and doesn't bill the company."
    : "Handed back to billing: it follows the company's subscription again.");
  console.log(`${result.data[0].name} is now on ${plan.data.name}.\n`);
  await list();
}

try {
  await (command === "list" ? list() : setPlan());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
