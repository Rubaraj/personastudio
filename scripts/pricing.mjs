// Change the pricing page without a deploy. The plans live in the pricing_plans table; this
// edits them with your AWS sign-in, then clears the page's cache so the change shows at once.
//
//   node scripts/pricing.mjs --env preview list
//   node scripts/pricing.mjs --env preview set team price=12 "tagline=For growing teams."
//   node scripts/pricing.mjs --env preview set team 'features=["Unlimited personas","60 voice minutes"]'
//   node scripts/pricing.mjs --env preview hide business      (show business to bring it back)
//   node scripts/pricing.mjs --env preview add enterprise "name=Enterprise" price=null \
//        "cta_label=Talk to us" cta_href=mailto:you@example.com sort_order=40
//   node scripts/pricing.mjs --env production --confirm set team price=12   (production needs --confirm)
//
// --env local uses the local stack (http://localhost:3001). Fields: name, tagline, price (dollars,
// or null for "Custom"), price_cents, currency, price_unit, features (JSON list), limits (JSON
// object), cta_label, cta_href, highlighted, sort_order, active.
//
// Prices here are what the pricing page shows. What customers are charged lives on the plans in AWS
// App Monetization, so a price change needs both (this script reminds you).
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
const [command, id, ...pairs] = args;

if (!["local", "preview", "production"].includes(env ?? "") || !["list", "set", "add", "hide", "show"].includes(command ?? "")) {
  console.error("Usage: node scripts/pricing.mjs --env <local|preview|production> <list|set|add|hide|show> [plan] [field=value ...]");
  process.exit(1); // nothing is open yet, so exiting here is safe
}
if (env === "production" && command !== "list" && !confirmed) {
  console.error("This changes the live pricing page. Add --confirm to go ahead.");
  process.exit(1);
}

const aws = (...a) => execFileSync("aws", ["amplifygen3", ...a, "--app", APP, "--env", env], { encoding: "utf8" });
process.env.AWS_REGION ??= "us-east-2"; // where the app's backend runs
let db;
if (env === "local") {
  process.env.AWS_ACCESS_KEY_ID ??= "local";
  process.env.AWS_SECRET_ACCESS_KEY ??= "local";
  db = createClient("http://localhost:3001", { awsCredentialsProvider: defaultChainCredentialsProvider("pricing") });
} else {
  const url = JSON.parse(aws("backend", "info", "--output", "json")).BackendUrl;
  db = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("pricing") });
}

const FIELDS = {
  name: "text", tagline: "text", price_cents: "cents", currency: "text", price_unit: "text",
  features: "list", limits: "object", cta_label: "text", cta_href: "text",
  highlighted: "bool", sort_order: "int", active: "bool",
};

function parsePairs() {
  const changes = {};
  for (const pair of pairs) {
    const eq = pair.indexOf("=");
    if (eq < 1) throw new Error(`"${pair}" should look like field=value`);
    let field = pair.slice(0, eq);
    const raw = pair.slice(eq + 1);
    if (field === "price") {
      changes.price_cents = raw === "null" ? null : Math.round(Number(raw) * 100);
      if (changes.price_cents !== null && !Number.isFinite(changes.price_cents)) throw new Error(`price "${raw}" isn't a number`);
      continue;
    }
    const kind = FIELDS[field];
    if (!kind) throw new Error(`Unknown field "${field}". Fields: price, ${Object.keys(FIELDS).join(", ")}`);
    if (kind === "text") changes[field] = raw;
    else if (kind === "int") changes[field] = Number.parseInt(raw, 10);
    else if (kind === "cents") changes[field] = raw === "null" ? null : Number.parseInt(raw, 10);
    else if (kind === "bool") changes[field] = raw === "true";
    else {
      const value = JSON.parse(raw);
      const ok = kind === "list" ? Array.isArray(value) && value.every((v) => typeof v === "string") : value && typeof value === "object" && !Array.isArray(value);
      if (!ok) throw new Error(`${field} must be a JSON ${kind === "list" ? 'list of text, like ["a","b"]' : 'object, like {"voice_minutes_per_employee":60}'}`);
      changes[field] = value;
    }
  }
  return changes;
}

async function list() {
  const { data, error } = await db
    .from("pricing_plans")
    .select("id, name, price_cents, price_unit, highlighted, active, sort_order, features")
    .order("sort_order");
  if (error) throw new Error(error.message);
  for (const p of data) {
    const price = p.price_cents === null ? "Custom" : `$${(p.price_cents / 100).toFixed(2)}`;
    console.log(`${p.active ? " " : "(hidden)"} ${p.id.padEnd(12)} ${p.name.padEnd(12)} ${price.padStart(8)} ${p.price_unit}${p.highlighted ? "  ★ highlighted" : ""}  [order ${p.sort_order}]`);
    for (const f of p.features) console.log(`             - ${f}`);
  }
}

async function change() {
if (!id) throw new Error("Name the plan, for example: set team price=12");

let result;
let changed = [];
if (command === "add") {
  const fields = parsePairs();
  changed = Object.keys(fields);
  result = await db.from("pricing_plans").insert({ id, ...fields }).select("id");
} else {
  const changes = command === "set" ? parsePairs() : { active: command === "show" };
  changed = Object.keys(changes);
  if (changed.length === 0) throw new Error("Nothing to change: add field=value pairs.");
  result = await db.from("pricing_plans").update({ ...changes, updated_at: new Date().toISOString() }).eq("id", id).select("id");
}
if (result.error) throw new Error(result.error.message);
if (result.data.length === 0) throw new Error(`No plan called "${id}". Run "list" to see them.`);
console.log(`Saved "${id}".`);
if (changed.some((f) => ["price_cents", "name", "limits"].includes(f))) {
  // The pricing page and what customers pay are separate: App Monetization keeps its own plans.
  console.log("Note: this changes the pricing page only. What customers are charged is set on the plans in AWS App Monetization (console > App Monetization > PersonaStudio > Plans). Keep the plan names Starter, Team and Business matching, because billing finds plans by name.");
}

if (env === "local") {
  console.log("Local: the dev server shows the change within 5 minutes.");
} else {
  aws("cache", "purge", "--tag", "pricing");
  console.log(`Cleared the ${env} pricing page's cache: the change shows on the next visit.`);
}
await list();
}

try {
  await (command === "list" ? list() : change());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
