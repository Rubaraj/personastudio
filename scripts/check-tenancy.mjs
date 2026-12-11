// Proves the company walls hold: two companies and an employee each try to read or change
// what isn't theirs, through the same Data API the app uses. Cleans up its test users and rows.
//
// Run against the LOCAL stack or a preview deployment only (it creates throwaway users):
//   AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
//   CHECK_PASSWORD="$(node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))")" \
//   node scripts/check-tenancy.mjs
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin, defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

const url = process.env.AMPLIFY_BACKEND_URL;
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
const password = process.env.CHECK_PASSWORD;
if (!url || !key || !password) {
  console.error("Set AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY and CHECK_PASSWORD.");
  process.exit(1);
}

const admin = createServerAdmin({ baseUrl: `${url}/auth` });
const service = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("check-tenancy") });
const run = Date.now();
const created = { users: [], companies: [] };
const results = [];

function expect(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
}

async function newUser(tag) {
  const client = createClient(url, key);
  const email = `check-${tag}-${run}@example.com`;
  const up = await client.auth.signUp.email({ email, password, name: `Check ${tag.toUpperCase()}` });
  if (up.error) throw new Error(`sign up ${tag}: ${up.error.message}`);
  const { data } = await client.auth.getSession();
  created.users.push({ email, id: data.session.user.id });
  return { client, id: data.session.user.id, email };
}

try {
  // Company A with an admin and an invite link; company B with its own admin.
  const a = await newUser("a");
  const { data: companyA, error: ea } = await a.client.rpc("create_company", { company_name: `Check A ${run}` });
  if (ea) throw new Error(`create A: ${ea.message}`);
  created.companies.push(companyA);
  const { data: inviteRow, error: ei } = await a.client
    .from("invites").insert({ company_id: companyA }).select("id, token").single();
  if (ei) throw new Error(`invite A: ${ei.message}`);

  const b = await newUser("b");
  const { data: companyB, error: eb } = await b.client.rpc("create_company", { company_name: `Check B ${run}` });
  if (eb) throw new Error(`create B: ${eb.message}`);
  created.companies.push(companyB);

  // --- Admin of B tries to reach company A.
  const bCompanies = (await b.client.from("companies").select("id")).data ?? [];
  expect("B sees only its own company", bCompanies.length === 1 && bCompanies[0].id === companyB);
  const bMembersOfA = (await b.client.from("members").select("user_id").eq("company_id", companyA)).data ?? [];
  expect("B can't list A's members", bMembersOfA.length === 0);
  const bInvitesOfA = (await b.client.from("invites").select("token").eq("company_id", companyA)).data ?? [];
  expect("B can't read A's invite links", bInvitesOfA.length === 0);
  const bInsertA = await b.client.from("invites").insert({ company_id: companyA });
  expect("B can't create an invite for A", Boolean(bInsertA.error));
  const bRename = (await b.client.from("companies").update({ name: "hijacked" }).eq("id", companyA).select("id")).data ?? [];
  expect("B can't rename A", bRename.length === 0);
  const bDeleteA = (await b.client.from("members").delete().eq("user_id", a.id).select("user_id")).data ?? [];
  expect("B can't remove A's admin", bDeleteA.length === 0);
  const bJoinA = await b.client.rpc("accept_invite", { invite_token: inviteRow.token });
  expect("B can't join A while in another company", Boolean(bJoinA.error));
  const bDemoFlag = await b.client.from("companies").update({ is_demo: true }).eq("id", companyB).select("id");
  expect("B can't set its own demo flag", Boolean(bDemoFlag.error) || (bDemoFlag.data ?? []).length === 0);

  // --- Signed-out visitor.
  const anon = createClient(url, key);
  const anonCompanies = await anon.from("companies").select("id");
  expect("Signed-out visitor can't read companies", Boolean(anonCompanies.error) || (anonCompanies.data ?? []).length === 0);
  const info = (await anon.rpc("invite_info", { invite_token: inviteRow.token })).data?.[0];
  expect("Invite page shows only the company name", info?.company_name === `Check A ${run}` && info?.is_valid === true && Object.keys(info).length === 2);
  const anonJoin = await anon.rpc("accept_invite", { invite_token: inviteRow.token });
  expect("Signed-out visitor can't use an invite", Boolean(anonJoin.error));
  const fake = (await anon.rpc("invite_info", { invite_token: "not-a-real-token" })).data ?? [];
  expect("A made-up invite token finds nothing", fake.length === 0);

  // --- Employee C joins A through the invite.
  const c = await newUser("c");
  const join = await c.client.rpc("accept_invite", { invite_token: inviteRow.token });
  expect("C joins A with the invite", !join.error && join.data === companyA, join.error?.message);
  const cMembers = (await c.client.from("members").select("user_id")).data ?? [];
  expect("C sees A's two members", cMembers.length === 2);
  const cInvites = (await c.client.from("invites").select("id")).data ?? [];
  expect("Employee C can't see invite links", cInvites.length === 0);
  const cInsert = await c.client.from("invites").insert({ company_id: companyA });
  expect("Employee C can't create invite links", Boolean(cInsert.error));
  const cRemoveAdmin = (await c.client.from("members").delete().eq("user_id", a.id).select("user_id")).data ?? [];
  expect("Employee C can't remove the admin", cRemoveAdmin.length === 0);
  const cSeesB = (await c.client.from("companies").select("id").eq("id", companyB)).data ?? [];
  expect("Employee C can't see company B", cSeesB.length === 0);

  // --- Admin A turns the link off and removes C.
  await a.client.from("invites").update({ revoked_at: new Date().toISOString() }).eq("id", inviteRow.id);
  const after = (await anon.rpc("invite_info", { invite_token: inviteRow.token })).data?.[0];
  expect("A turned-off invite shows as not valid", after?.is_valid === false);
  const removed = (await a.client.from("members").delete().eq("user_id", c.id).select("user_id")).data ?? [];
  expect("Admin A can remove employee C", removed.length === 1);
  const aSelf = (await a.client.from("members").delete().eq("user_id", a.id).select("user_id")).data ?? [];
  expect("Admin A can't remove themselves", aSelf.length === 0);
} finally {
  // Clean up: the test companies (their members and invites go with them), then the test users.
  for (const id of created.companies) await service.from("companies").delete().eq("id", id);
  for (const u of created.users) {
    const { error } = await admin.deleteUser({ userId: u.id });
    console.log(`${error ? "could not delete" : "deleted"} test user ${u.email}${error ? `: ${error.message}` : ""}`);
  }
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exitCode = failed ? 1 : 0;
