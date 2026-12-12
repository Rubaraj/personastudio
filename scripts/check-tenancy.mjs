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

  // --- Phase 2: personas, hidden instructions and assignments.
  const SECRET = `secret-instructions-${run}`;
  const personaArgs = (id) => ({
    p_id: id,
    p_title: "Check persona",
    p_persona_name: "Pat Check",
    p_persona_role: "Customer",
    p_briefing: "You're a support agent.",
    p_difficulty: "easy",
    p_rubric: [{ name: "Empathy", description: "Listens." }],
    p_instructions: SECRET,
  });
  const { data: personaA, error: ep } = await a.client.rpc("save_persona", personaArgs(null));
  expect("Admin A can create a persona with hidden instructions", !ep && Boolean(personaA), ep?.message);
  const assignC = await a.client.from("assignments").insert({ company_id: companyA, persona_id: personaA, employee_id: c.id });
  expect("Admin A can assign it to employee C", !assignC.error, assignC.error?.message);

  const cPersonas = (await c.client.from("personas").select("id, briefing")).data ?? [];
  expect("Employee C sees the persona's public side", cPersonas.length === 1 && cPersonas[0].id === personaA);
  const cSecrets = (await c.client.from("persona_secrets").select("instructions")).data ?? [];
  expect("Employee C can't read hidden instructions", cSecrets.length === 0);
  const cEmbed = await c.client.from("personas").select("id, persona_secrets(instructions)");
  expect(
    "Employee C can't reach hidden instructions through a join",
    !JSON.stringify(cEmbed.data ?? "").includes(SECRET),
  );
  const cSave = await c.client.rpc("save_persona", personaArgs(personaA));
  expect("Employee C can't edit a persona (function)", Boolean(cSave.error));
  const cUpdate = (await c.client.from("personas").update({ title: "hijacked" }).eq("id", personaA).select("id")).data ?? [];
  expect("Employee C can't edit a persona (table)", cUpdate.length === 0);
  const cCreate = await c.client.from("personas").insert({
    company_id: companyA, title: "x", persona_name: "x", persona_role: "x", briefing: "x", rubric: [{ name: "x" }],
  });
  expect("Employee C can't create a persona", Boolean(cCreate.error));
  const cAssign = await c.client.from("assignments").insert({ company_id: companyA, persona_id: personaA, employee_id: a.id });
  expect("Employee C can't assign personas", Boolean(cAssign.error));
  const cMine = (await c.client.from("assignments").select("id, employee_id")).data ?? [];
  expect("Employee C sees only their own assignment", cMine.length === 1 && cMine[0].employee_id === c.id);
  const cDue = (await c.client.from("assignments").update({ due_on: "2099-01-01" }).eq("employee_id", c.id).select("id")).data ?? [];
  expect("Employee C can't change their due date", cDue.length === 0);

  const bPersonas = (await b.client.from("personas").select("id").eq("id", personaA)).data ?? [];
  expect("B can't see A's personas", bPersonas.length === 0);
  const bSecrets = (await b.client.from("persona_secrets").select("instructions")).data ?? [];
  expect("B can't read A's hidden instructions", !JSON.stringify(bSecrets).includes(SECRET));
  const bSave = await b.client.rpc("save_persona", personaArgs(personaA));
  expect("B can't overwrite A's persona", Boolean(bSave.error));
  const bAssign = await b.client.from("assignments").insert({ company_id: companyB, persona_id: personaA, employee_id: b.id });
  expect("B can't assign A's persona", Boolean(bAssign.error));
  const bDeleteP = (await b.client.from("personas").delete().eq("id", personaA).select("id")).data ?? [];
  expect("B can't delete A's persona", bDeleteP.length === 0);

  const anonPersonas = await anon.from("personas").select("id");
  expect("Signed-out visitor can't read personas", Boolean(anonPersonas.error) || (anonPersonas.data ?? []).length === 0);
  const anonQuota = await anon.rpc("use_ai_quota", { p_kind: "draft" });
  expect("Signed-out visitor can't use the AI quota", Boolean(anonQuota.error));
  const cUsageWrite = await c.client.from("ai_usage").insert({ user_id: c.id, company_id: companyA, kind: "draft", count: -100 });
  expect("Nobody can write AI usage directly", Boolean(cUsageWrite.error));

  // The daily AI-draft limit (30 a user in a normal company) counts calls only: no AI runs here.
  const answers = [];
  for (let i = 0; i < 31; i++) answers.push((await c.client.rpc("use_ai_quota", { p_kind: "draft" })).data);
  expect(
    "The daily AI limit allows 30 drafts, then refuses",
    answers.slice(0, 30).every((x) => x === true) && answers[30] === false,
  );
  const cUsage = (await c.client.from("ai_usage").select("user_id, count")).data ?? [];
  expect("Users see only their own AI usage", cUsage.length === 1 && cUsage[0].user_id === c.id && cUsage[0].count === 30);

  await a.client.from("personas").update({ archived_at: new Date().toISOString() }).eq("id", personaA);
  const cArchived = (await c.client.from("personas").select("id")).data ?? [];
  const aArchived = (await a.client.from("personas").select("id")).data ?? [];
  expect("Archived personas are hidden from employees, not admins", cArchived.length === 0 && aArchived.length === 1);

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
