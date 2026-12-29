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
  // The checks below test everything but plan limits, so A and B are on the biggest plan (no
  // people or persona limit, and more monthly minutes than a day allows). Plans are checked
  // with their own company further down.
  await service.from("companies").update({ plan_id: "business" }).in("id", [companyA, companyB]);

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
  const cRename = (await c.client.from("companies").update({ name: "hijacked" }).eq("id", companyA).select("id")).data ?? [];
  expect("Employee C can't rename A", cRename.length === 0);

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

  // Employees see only the personas assigned to them (no open library).
  const { data: personaA2 } = await a.client.rpc("save_persona", { ...personaArgs(null), p_title: "Check persona two" });
  const cSeesUnassigned = (await c.client.from("personas").select("id").eq("id", personaA2 ?? "")).data ?? [];
  const aSeesBoth = (await a.client.from("personas").select("id").in("id", [personaA, personaA2 ?? ""])).data ?? [];
  expect("Employee C can't see a persona that isn't assigned to them", Boolean(personaA2) && cSeesUnassigned.length === 0);
  expect("Admin A still sees every persona", aSeesBoth.length === 2);
  const { data: assign2 } = await a.client.from("assignments")
    .insert({ company_id: companyA, persona_id: personaA2, employee_id: c.id }).select("id").single();
  const cSeesAssigned = (await c.client.from("personas").select("id").eq("id", personaA2 ?? "")).data ?? [];
  expect("Once assigned, employee C sees it", cSeesAssigned.length === 1);
  await a.client.from("assignments").delete().eq("id", assign2?.id ?? "");
  const cSeesAfterUnassign = (await c.client.from("personas").select("id").eq("id", personaA2 ?? "")).data ?? [];
  expect("Unassigned again, employee C can't see it", cSeesAfterUnassign.length === 0);
  await a.client.from("personas").delete().eq("id", personaA2 ?? "");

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

  // --- Phase 3: practice sessions, transcripts and scorecards. The server writes these as
  // service_role (as the app does); then everyone tries to read or change them.
  const d = await newUser("d");
  const joinD = await d.client.rpc("accept_invite", { invite_token: inviteRow.token });
  expect("D joins A as a second employee", !joinD.error, joinD.error?.message);
  const { data: sessionC, error: es } = await service
    .from("practice_sessions")
    .insert({ company_id: companyA, persona_id: personaA, employee_id: c.id })
    .select("id")
    .single();
  if (es) throw new Error(`session C: ${es.message}`);
  const SAID = `transcript-line-${run}`;
  await service.from("messages").insert([
    { session_id: sessionC.id, company_id: companyA, employee_id: c.id, seq: 0, speaker: "persona", text: "Hello." },
    { session_id: sessionC.id, company_id: companyA, employee_id: c.id, seq: 1, speaker: "employee", text: SAID },
  ]);
  await service.from("scorecards").insert({
    session_id: sessionC.id, company_id: companyA, employee_id: c.id, persona_id: personaA,
    overall_pct: 40, criteria: [], summary: "x", tips: [], model: "check",
  });

  const cSessions = (await c.client.from("practice_sessions").select("id")).data ?? [];
  const cLines = (await c.client.from("messages").select("text").eq("session_id", sessionC.id)).data ?? [];
  const cCard = (await c.client.from("scorecards").select("overall_pct")).data ?? [];
  expect("Employee C reads their own session, transcript and scorecard",
    cSessions.length === 1 && cLines.length === 2 && cCard.length === 1);

  const cNewSession = await c.client.from("practice_sessions").insert({ company_id: companyA, persona_id: personaA, employee_id: c.id });
  expect("Employee C can't create a session directly", Boolean(cNewSession.error));
  const cNewLine = await c.client.from("messages").insert({
    session_id: sessionC.id, company_id: companyA, employee_id: c.id, seq: 2, speaker: "persona", text: "You did great.",
  });
  expect("Employee C can't add lines to a transcript", Boolean(cNewLine.error));
  const cEditLine = await c.client.from("messages").update({ text: "rewritten" }).eq("session_id", sessionC.id).select("id");
  expect("Employee C can't rewrite the transcript", Boolean(cEditLine.error) || (cEditLine.data ?? []).length === 0);
  const cFakeCard = await c.client.from("scorecards").update({ overall_pct: 100 }).eq("session_id", sessionC.id).select("session_id");
  expect("Employee C can't raise their score", Boolean(cFakeCard.error) || (cFakeCard.data ?? []).length === 0);
  const cOwnCard = await c.client.from("scorecards").insert({
    session_id: sessionC.id, company_id: companyA, employee_id: c.id, persona_id: personaA,
    overall_pct: 100, criteria: [], summary: "x", tips: [], model: "fake",
  });
  expect("Employee C can't write their own scorecard", Boolean(cOwnCard.error));
  const cStatus = await c.client.from("practice_sessions").update({ status: "active" }).eq("id", sessionC.id).select("id");
  expect("Employee C can't change a session's status", Boolean(cStatus.error) || (cStatus.data ?? []).length === 0);
  const cDelete = await c.client.from("practice_sessions").delete().eq("id", sessionC.id).select("id");
  expect("Employee C can't delete a session", Boolean(cDelete.error) || (cDelete.data ?? []).length === 0);

  const dSessions = (await d.client.from("practice_sessions").select("id")).data ?? [];
  const dLines = (await d.client.from("messages").select("text")).data ?? [];
  const dCards = (await d.client.from("scorecards").select("overall_pct")).data ?? [];
  expect("Employee D can't see C's sessions, transcript or score",
    dSessions.length === 0 && dLines.length === 0 && dCards.length === 0);

  const aSessions = (await a.client.from("practice_sessions").select("id")).data ?? [];
  const aLines = (await a.client.from("messages").select("text")).data ?? [];
  const aCards = (await a.client.from("scorecards").select("overall_pct")).data ?? [];
  expect("Admin A sees C's session, transcript and score",
    aSessions.length === 1 && aLines.length === 2 && aCards.length === 1);
  const aFake = await a.client.from("scorecards").update({ overall_pct: 100 }).eq("session_id", sessionC.id).select("session_id");
  expect("Admin A can't change a score either", Boolean(aFake.error) || (aFake.data ?? []).length === 0);

  const bLeak = JSON.stringify([
    (await b.client.from("practice_sessions").select("id")).data,
    (await b.client.from("messages").select("text")).data,
    (await b.client.from("scorecards").select("overall_pct")).data,
  ]);
  expect("B can't see A's sessions, transcripts or scores", !bLeak.includes(sessionC.id) && !bLeak.includes(SAID));

  // --- Compliance rules on personas, and admin corrections of compliance verdicts.
  const rulesArgs = { ...personaArgs(null), p_voice: "tiffany", p_call_minutes: 10 };
  const rule = (text, kind = "must_say") => ({ text, kind, tip: "" });
  const tooMany = await a.client.rpc("save_persona", { ...rulesArgs, p_compliance: Array.from({ length: 7 }, (_, i) => rule(`Rule ${i}`)) });
  expect("save_persona refuses more than 6 compliance rules", Boolean(tooMany.error));
  const badKind = await a.client.rpc("save_persona", { ...rulesArgs, p_compliance: [rule("Say hello", "maybe")] });
  expect("save_persona refuses a rule of an unknown kind", Boolean(badKind.error));
  // Issue #52: a list or an object in place of plain text got past the old check.
  const oddShapes = [
    [{ kind: {}, text: "Object kind" }],
    [{ kind: ["must_say", "bogus"], text: "List kind" }],
    [{ kind: "must_say", text: "List tip", tip: ["a", "b"] }],
    [{ kind: "must_say", text: ["List text"] }],
  ];
  const oddSaves = await Promise.all(oddShapes.map((p_compliance) => a.client.rpc("save_persona", { ...rulesArgs, p_compliance })));
  expect("save_persona refuses a rule whose kind, text or tip isn't plain text",
    oddSaves.every((r) => r.error?.code === "23514"), oddSaves.map((r) => r.error?.code ?? "saved").join(","));
  const { data: rulesPersona, error: er } = await a.client.rpc("save_persona", {
    ...rulesArgs, p_compliance: [rule("Tell the customer the call is recorded")],
  });
  expect("Admin A can save a persona with compliance rules", !er && Boolean(rulesPersona), er?.message);
  // Issue #50: each persona's own pass mark, 50-100%, set by admins only.
  const lowMark = await a.client.rpc("save_persona", { ...rulesArgs, p_compliance: [], p_pass_mark: 40 });
  expect("save_persona refuses a pass mark below 50%", Boolean(lowMark.error), lowMark.error?.message);
  const { data: markPersona, error: em } = await a.client.rpc("save_persona", { ...rulesArgs, p_compliance: [], p_pass_mark: 85 });
  // Employees read only personas assigned to them, so assign it first.
  await a.client.from("assignments").insert({ company_id: companyA, persona_id: markPersona, employee_id: c.id });
  const markRead = (await c.client.from("personas").select("pass_mark").eq("id", markPersona)).data ?? [];
  expect("Admin A can set a pass mark, and employee C can read it", !em && markRead[0]?.pass_mark === 85, em?.message);
  const cSetMark = await c.client.from("personas").update({ pass_mark: 50 }).eq("id", markPersona).select("id");
  expect("Employee C can't change the pass mark", Boolean(cSetMark.error) || (cSetMark.data ?? []).length === 0);
  const keepMark = await a.client.rpc("save_persona", { ...rulesArgs, p_id: markPersona, p_compliance: [] });
  const kept = (await a.client.from("personas").select("pass_mark").eq("id", markPersona)).data ?? [];
  expect("The older save_persona keeps the stored pass mark", !keepMark.error && kept[0]?.pass_mark === 85, keepMark.error?.message);
  // Issue #81: changing the mark rechecks who has passed (as the team report does), for any
  // way the mark is changed. C's best is 75%: not a pass at 85%, a pass at 70%.
  // (C was assigned this persona above, to read its pass mark.)
  const { data: markAssign } = await service.from("assignments")
    .select("id").eq("persona_id", markPersona).eq("employee_id", c.id).single();
  const { data: markSession } = await service.from("practice_sessions").insert({
    company_id: companyA, persona_id: markPersona, employee_id: c.id, status: "scored",
  }).select("id").single();
  await service.from("scorecards").insert({
    session_id: markSession.id, company_id: companyA, employee_id: c.id, persona_id: markPersona,
    overall_pct: 75, criteria: [], summary: "x", tips: [], model: "check",
  });
  const passedAt = async () => (await service.from("assignments").select("completed_at").eq("id", markAssign.id).single()).data?.completed_at ?? null;
  const lowered = await a.client.rpc("save_persona", { ...rulesArgs, p_id: markPersona, p_compliance: [], p_pass_mark: 70 });
  const afterLower = await passedAt();
  const raised = await a.client.from("personas").update({ pass_mark: 80 }).eq("id", markPersona);
  const afterRaise = await passedAt();
  expect("Changing a pass mark rechecks who has passed it (lowered: passed; raised: open again)",
    !lowered.error && !raised.error && afterLower !== null && afterRaise === null,
    JSON.stringify([lowered.error?.message, raised.error?.message, afterLower, afterRaise]));
  await service.from("practice_sessions").delete().eq("id", markSession.id);
  await a.client.from("personas").delete().eq("id", markPersona); // later checks count A's personas

  // Issue #49: scores and verdicts are matched by name, so each needs its own.
  const twinCriteria = await a.client.rpc("save_persona", {
    ...rulesArgs, p_rubric: [{ name: "Empathy", description: "" }, { name: " empathy ", description: "" }],
  });
  expect("save_persona refuses two criteria with the same name", twinCriteria.error?.code === "23514", twinCriteria.error?.message);
  const twinRules = await a.client.rpc("save_persona", {
    ...rulesArgs, p_compliance: [rule("Say the call is recorded"), rule("say the call  is recorded", "must_not_say")],
  });
  expect("save_persona refuses the same rule twice", twinRules.error?.code === "23514", twinRules.error?.message);
  const twinUpdate = await a.client.from("personas")
    .update({ rubric: [{ name: "Tone", description: "" }, { name: "TONE", description: "" }] })
    .eq("id", rulesPersona).select("id");
  expect("Admin A can't write repeated criteria directly either", Boolean(twinUpdate.error) || (twinUpdate.data ?? []).length === 0);
  await a.client.from("assignments").insert({ company_id: companyA, persona_id: rulesPersona, employee_id: c.id });
  const cRules = (await c.client.from("personas").select("compliance").eq("id", rulesPersona)).data ?? [];
  expect("Employee C can read the rules (they're on the briefing)", cRules[0]?.compliance?.length === 1);
  const cSetRules = await c.client.from("personas").update({ compliance: [] }).eq("id", rulesPersona).select("id");
  expect("Employee C can't change the rules", Boolean(cSetRules.error) || (cSetRules.data ?? []).length === 0);

  await service.from("scorecards").update({
    compliance: [{ ...rule("Tell the customer the call is recorded"), verdict: "not_followed", quote: null, note: "" }],
  }).eq("session_id", sessionC.id);
  const correct = (client, by, extra = {}) => client.from("compliance_reviews").insert({
    session_id: sessionC.id, company_id: companyA, rule_index: 0, verdict: "followed", reason: "Said it", reviewed_by: by, ...extra,
  }).select("session_id");
  const cCorrect = await correct(c.client, c.id);
  expect("Employee C can't correct a verdict, even on their own session", Boolean(cCorrect.error) || (cCorrect.data ?? []).length === 0);
  const bCorrect = await correct(b.client, b.id);
  expect("B can't correct A's verdicts", Boolean(bCorrect.error) || (bCorrect.data ?? []).length === 0);
  const aSpoof = await correct(a.client, c.id);
  expect("Admin A can't sign a correction as someone else", Boolean(aSpoof.error));
  const aBlank = await correct(a.client, a.id, { reason: "   " });
  expect("A correction needs a reason", Boolean(aBlank.error));
  const aMissingRule = await correct(a.client, a.id, { rule_index: 3 });
  expect("Admin A can't correct a rule the scorecard doesn't have", Boolean(aMissingRule.error) || (aMissingRule.data ?? []).length === 0);
  const aCorrect = await correct(a.client, a.id);
  expect("Admin A can correct a verdict, with a reason", !aCorrect.error && (aCorrect.data ?? []).length === 1, aCorrect.error?.message);
  const aBackdate = await a.client.from("compliance_reviews").update({ reviewed_at: "2020-01-01T00:00:00Z" })
    .eq("session_id", sessionC.id).select("session_id");
  await a.client.from("compliance_reviews").update({ reason: "Said it, clearly" }).eq("session_id", sessionC.id);
  const stamp = (await service.from("compliance_reviews").select("reviewed_at").eq("session_id", sessionC.id).single()).data;
  expect("A correction's time is the server's: it can't be back-dated",
    Boolean(aBackdate.error) && Math.abs(Date.now() - new Date(stamp?.reviewed_at ?? 0).getTime()) < 5 * 60_000,
    stamp?.reviewed_at);
  const seen = async (client) => ((await client.from("compliance_reviews").select("reason").eq("session_id", sessionC.id)).data ?? []).length;
  expect("C sees the correction on their own session; D and B don't",
    (await seen(c.client)) === 1 && (await seen(d.client)) === 0 && (await seen(b.client)) === 0);
  const cEditCorrection = await c.client.from("compliance_reviews").update({ verdict: "not_followed" }).eq("session_id", sessionC.id).select("session_id");
  expect("Employee C can't change a correction", Boolean(cEditCorrection.error) || (cEditCorrection.data ?? []).length === 0);
  await service.from("personas").delete().eq("id", rulesPersona); // keeps the persona counts below as they were
  const anonLeak = await anon.from("messages").select("text");
  expect("Signed-out visitor can't read transcripts", Boolean(anonLeak.error) || (anonLeak.data ?? []).length === 0);

  // Daily limits for practice replies (150) and scorecards (15) in a normal company.
  const turns = [];
  for (let i = 0; i < 151; i++) turns.push((await d.client.rpc("use_ai_quota", { p_kind: "turn" })).data);
  expect("The daily limit allows 150 practice replies, then refuses",
    turns.slice(0, 150).every((x) => x === true) && turns[150] === false);
  const scores = [];
  for (let i = 0; i < 16; i++) scores.push((await d.client.rpc("use_ai_quota", { p_kind: "score" })).data);
  expect("The daily limit allows 15 scorecards, then refuses",
    scores.slice(0, 15).every((x) => x === true) && scores[15] === false);

  // Server-side scoring charges a named user's limit; only the server may do that.
  const userCharges = await a.client.rpc("use_ai_quota_for", { p_user: d.id, p_kind: "score" });
  expect("A user can't charge someone else's AI limit", Boolean(userCharges.error));
  const anonCharges = await anon.rpc("use_ai_quota_for", { p_user: d.id, p_kind: "score" });
  expect("A signed-out visitor can't charge anyone's AI limit", Boolean(anonCharges.error));
  const serverCharges = await service.rpc("use_ai_quota_for", { p_user: d.id, p_kind: "score" });
  expect("The server's charge counts against the same daily limit", serverCharges.data === false);

  // --- Phase 4: voice. Call tickets are server-only; voice calls have their own daily limit.
  await service.from("voice_tickets").insert({
    session_id: sessionC.id, ticket_hash: `hash-${run}`, expires_at: new Date(Date.now() + 60_000).toISOString(),
  });
  const cTickets = await c.client.from("voice_tickets").select("ticket_hash");
  const aTickets = await a.client.from("voice_tickets").select("ticket_hash");
  const anonTickets = await anon.from("voice_tickets").select("ticket_hash");
  expect("Nobody signed in can read voice call tickets, not even admins",
    [cTickets, aTickets, anonTickets].every((r) => Boolean(r.error) || (r.data ?? []).length === 0));
  const cTicketWrite = await c.client.from("voice_tickets").insert({
    session_id: sessionC.id, ticket_hash: "mine", expires_at: new Date(Date.now() + 60_000).toISOString(),
  });
  expect("Nobody signed in can make a voice call ticket", Boolean(cTicketWrite.error));
  const cVoice = await c.client.from("personas").update({ voice: "matthew" }).eq("id", personaA).select("id");
  expect("Employee C can't change a persona's voice", Boolean(cVoice.error) || (cVoice.data ?? []).length === 0);
  const aVoice = await a.client.from("personas").update({ voice: "amy" }).eq("id", personaA).select("voice");
  expect("Admin A can change a persona's voice", (aVoice.data ?? [])[0]?.voice === "amy");
  const aBadVoice = await a.client.from("personas").update({ voice: "robot" }).eq("id", personaA).select("id");
  expect("A persona's voice must be one of the real voices", Boolean(aBadVoice.error));

  // --- Call length: admins set each persona's longest call; daily voice use is in minutes.
  const withLength = { ...personaArgs(personaA), p_voice: "amy", p_call_minutes: 25 };
  const aLength = await a.client.rpc("save_persona", withLength);
  const savedLength = (await service.from("personas").select("call_minutes").eq("id", personaA).single()).data;
  expect("Admin A can set a persona's longest call", !aLength.error && savedLength?.call_minutes === 25, aLength.error?.message);
  const aZero = await a.client.rpc("save_persona", { ...withLength, p_call_minutes: 0 });
  const aHuge = await a.client.rpc("save_persona", { ...withLength, p_call_minutes: 601 });
  expect("A call length must be 1 to 600 minutes", Boolean(aZero.error) && Boolean(aHuge.error));
  const aOldSave = await a.client.rpc("save_persona", { ...personaArgs(personaA), p_voice: "amy" });
  const keptLength = (await service.from("personas").select("call_minutes").eq("id", personaA).single()).data;
  expect("The previous save (during a deploy) keeps the call length", !aOldSave.error && keptLength?.call_minutes === 25);
  const cLength = await c.client.from("personas").update({ call_minutes: 600 }).eq("id", personaA).select("id");
  expect("Employee C can't change a persona's call length", Boolean(cLength.error) || (cLength.data ?? []).length === 0);

  const cBudget = await c.client.rpc("voice_seconds_left", { p_user: c.id });
  const anonBudget = await anon.rpc("voice_seconds_left", { p_user: c.id });
  expect("Users and visitors can't read the voice budget function", Boolean(cBudget.error) && Boolean(anonBudget.error));
  const budgetLeft = async () => (await service.rpc("voice_seconds_left", { p_user: c.id })).data;
  const fresh = await budgetLeft();
  expect("An employee starts the day with 60 voice minutes", fresh === 3600, String(fresh));
  const { data: call } = await service.from("practice_sessions").insert({
    company_id: companyA, persona_id: personaA, employee_id: c.id, mode: "voice",
    relay_started_at: new Date().toISOString(), call_cap_seconds: 600,
  }).select("id").single();
  const during = await budgetLeft();
  expect("A call in progress holds its whole limit", during === 3000, String(during));
  await service.from("practice_sessions").update({ status: "scored", voice_seconds: 125 }).eq("id", call.id);
  const afterCall = await budgetLeft();
  expect("An ended call uses only its real length", afterCall === 3475, String(afterCall));
  // Issue #52: two calls starting at the same moment can't both use the last minutes.
  await service.from("practice_sessions").update({ voice_seconds: 3600 - 400 }).eq("id", call.id);
  const waiting = (await service.from("practice_sessions").insert([0, 1].map(() => ({
    company_id: companyA, persona_id: personaA, employee_id: c.id, mode: "voice",
  }))).select("id")).data ?? [];
  const start = (client, id) => client.rpc("start_voice_call", { p_session: id, p_limit: 600, p_min_seconds: 60 });
  const cStart = await start(c.client, waiting[0]?.id);
  expect("Only the server can start a voice call's clock", Boolean(cStart.error));
  const starts = await Promise.all(waiting.map((w) => start(service, w.id)));
  const caps = starts.map((r) => r.data).sort((x, y) => (y ?? 0) - (x ?? 0));
  expect("Two calls starting together share the last 400 seconds, not both get them",
    starts.every((r) => !r.error) && caps[0] === 400 && caps[1] === 0, JSON.stringify(starts.map((r) => r.error?.message ?? r.data)));
  const again = await start(service, waiting.find((_, i) => starts[i].data === 400)?.id);
  expect("A call's clock starts only once", !again.error && again.data === null, JSON.stringify(again.error ?? again.data));
  await service.from("practice_sessions").delete().in("id", waiting.map((w) => w.id));
  await service.from("practice_sessions").update({ voice_seconds: 3600 }).eq("id", call.id);
  expect("Once the minutes are used up, none are left", (await budgetLeft()) === 0);
  const cCap = await c.client.from("practice_sessions").update({ call_cap_seconds: 36000, voice_seconds: 0 }).eq("id", call.id).select("id");
  expect("Employee C can't change their call's limit or length", Boolean(cCap.error) || (cCap.data ?? []).length === 0);
  const cLegs = await c.client.from("practice_sessions").update({ relay_legs: 0, relay_leg_at: null }).eq("id", call.id).select("id");
  expect("Employee C can't reset their call's connection count", Boolean(cLegs.error) || (cLegs.data ?? []).length === 0);
  // Issue #80: a long call moves to new connections ("legs"). An older leg's end is noted, not
  // taken as the call's end; a leg the browser never moved to gives its place and its time back;
  // and those two reports arriving together still end the call, once.
  const legCall = async () => (await service.from("practice_sessions").insert({
    company_id: companyA, persona_id: personaA, employee_id: c.id, mode: "voice",
    relay_started_at: new Date(Date.now() - 600e3).toISOString(), call_cap_seconds: 1800,
    relay_legs: 2, relay_leg_at: new Date(Date.now() - 10e3).toISOString(),
    relay_prev_leg_at: new Date(Date.now() - 500e3).toISOString(),
  }).select("id").single()).data;
  const endLeg = (client, id, leg, seconds, unused = false) =>
    client.rpc("end_voice_leg", { p_session: id, p_leg: leg, p_seconds: seconds, p_unused: unused });
  const legRow = async (id) => (await service.from("practice_sessions")
    .select("voice_seconds, relay_legs, relay_leg_at").eq("id", id).single()).data;
  const handedOver = await legCall();
  expect("Only the server can report the end of a call's leg", Boolean((await endLeg(c.client, handedOver.id, 2, 60)).error));
  const olderEnd = await endLeg(service, handedOver.id, 1, 590);
  const goingOn = await legRow(handedOver.id);
  expect("An older leg's end leaves the call going on its newer leg",
    olderEnd.data === "older_leg" && goingOn?.voice_seconds === null, JSON.stringify(olderEnd.error ?? goingOn));
  const currentEnd = await endLeg(service, handedOver.id, 2, 900);
  expect("The current leg's end ends the call, with its length",
    currentEnd.data === "ended" && (await legRow(handedOver.id))?.voice_seconds === 900, JSON.stringify(currentEnd.error ?? currentEnd.data));
  const stayed = await legCall();
  const unusedEnd = await endLeg(service, stayed.id, 2, 0, true);
  const gaveBack = await legRow(stayed.id);
  expect("A leg the browser never moved to gives back its place and its time",
    unusedEnd.data === "leg_unused" && gaveBack?.relay_legs === 1 && gaveBack?.voice_seconds === null &&
      Date.now() - new Date(gaveBack.relay_leg_at).getTime() > 400e3, JSON.stringify(unusedEnd.error ?? gaveBack));
  const raced = await legCall();
  const together = await Promise.all([endLeg(service, raced.id, 1, 595), endLeg(service, raced.id, 2, 0, true)]);
  const racedRow = await legRow(raced.id);
  expect("An older leg's end and an unused leg arriving together end the call once",
    together.filter((r) => r.data === "ended").length === 1 && racedRow?.voice_seconds === 595,
    JSON.stringify([together.map((r) => r.error?.message ?? r.data), racedRow]));
  await service.from("practice_sessions").delete().in("id", [handedOver.id, stayed.id, raced.id]);
  await service.from("practice_sessions").delete().eq("id", call.id);

  await a.client.from("personas").update({ archived_at: new Date().toISOString() }).eq("id", personaA);
  const cArchived = (await c.client.from("personas").select("id")).data ?? [];
  const aArchived = (await a.client.from("personas").select("id")).data ?? [];
  expect("Archived personas are hidden from employees, not admins", cArchived.length === 0 && aArchived.length === 1);

  // --- Phase 5: protected rows (the shared demo's own content). Only the server marks them.
  const { data: locked, error: el } = await service.from("personas").insert({
    company_id: companyA, title: "Locked persona", persona_name: "Lee Locked", persona_role: "Customer",
    briefing: "Shared demo persona.", rubric: [{ name: "Empathy", description: "Listens." }],
    created_by: a.id, protected: true,
  }).select("id").single();
  if (el) throw new Error(`protected persona: ${el.message}`);
  await service.from("persona_secrets").insert({ persona_id: locked.id, company_id: companyA, instructions: "Locked secret." });
  const { data: lockedAssign } = await service.from("assignments").insert({
    company_id: companyA, persona_id: locked.id, employee_id: c.id, assigned_by: a.id, protected: true,
  }).select("id").single();
  await service.from("members").update({ protected: true }).eq("user_id", c.id);

  const aLockedSave = await a.client.rpc("save_persona", { ...personaArgs(locked.id), p_voice: "tiffany" });
  expect("Admin can't edit a protected persona", Boolean(aLockedSave.error));
  const aLockedArchive = await a.client.from("personas")
    .update({ archived_at: new Date().toISOString() }).eq("id", locked.id).select("id");
  expect("Admin can't archive a protected persona", Boolean(aLockedArchive.error) || (aLockedArchive.data ?? []).length === 0);
  const aLockedDelete = await a.client.from("personas").delete().eq("id", locked.id).select("id");
  expect("Admin can't delete a protected persona", Boolean(aLockedDelete.error) || (aLockedDelete.data ?? []).length === 0);
  const aLockedSecret = await a.client.from("persona_secrets")
    .update({ instructions: "rewritten" }).eq("persona_id", locked.id).select("persona_id");
  expect("Admin can't rewrite a protected persona's instructions",
    Boolean(aLockedSecret.error) || (aLockedSecret.data ?? []).length === 0);
  const aLockedUnassign = await a.client.from("assignments").delete().eq("id", lockedAssign.id).select("id");
  expect("Admin can't remove a protected assignment",
    Boolean(aLockedUnassign.error) || (aLockedUnassign.data ?? []).length === 0);
  const aLockedMember = await a.client.from("members").delete().eq("user_id", c.id).select("user_id");
  expect("Admin can't remove a protected member", Boolean(aLockedMember.error) || (aLockedMember.data ?? []).length === 0);
  const stillThere = await service.from("personas").select("title, archived_at").eq("id", locked.id).single();
  expect("The protected persona is unchanged", stillThere.data?.title === "Locked persona" && !stillThere.data?.archived_at);
  const aUnlock = await a.client.from("personas").update({ protected: false }).eq("id", personaA).select("id");
  expect("Admin can't change whether a row is protected", Boolean(aUnlock.error));
  const { data: ownPersona } = await a.client.rpc("save_persona", { ...personaArgs(null), p_voice: "tiffany" });
  const ownEdit = await a.client.rpc("save_persona", { ...personaArgs(ownPersona), p_title: "Edited", p_voice: "amy" });
  const ownDelete = (await a.client.from("personas").delete().eq("id", ownPersona).select("id")).data ?? [];
  expect("Admin can still edit and delete their own personas", !ownEdit.error && ownDelete.length === 1);
  const aRepair = await a.client.rpc("repair_demo");
  const anonRepair = await anon.rpc("repair_demo");
  expect("Users and visitors can't run the demo repair", Boolean(aRepair.error) && Boolean(anonRepair.error));
  const aTeam = await a.client.rpc("refresh_demo_team");
  const anonTeam = await anon.rpc("refresh_demo_team");
  expect("Users and visitors can't rebuild the demo team", Boolean(aTeam.error) && Boolean(anonTeam.error));
  const aRegister = await a.client.rpc("register_demo_people", { p_admin: a.id, p_employee: c.id });
  expect("Users can't register themselves as the demo people", Boolean(aRegister.error));

  // The demo company's name and invite links (issue #47): A's company plays the demo for a moment.
  const { data: aInvite } = await a.client.from("invites").insert({ company_id: companyA }).select("id").single();
  const aRename = await a.client.from("companies").update({ name: "Renamed by its admin" }).eq("id", companyA).select("id");
  expect("Admin can rename their own company", !aRename.error && (aRename.data ?? []).length === 1);
  await service.from("companies").update({ is_demo: true }).eq("id", companyA);
  const demoRename = await a.client.from("companies").update({ name: "Vandalised demo" }).eq("id", companyA).select("id");
  expect("Demo admin can't rename the demo company", Boolean(demoRename.error) || (demoRename.data ?? []).length === 0);
  const demoInvite = await a.client.from("invites").insert({ company_id: companyA }).select("id");
  expect("Demo admin can't make new invite links in the demo", Boolean(demoInvite.error));
  const demoRevoke = await a.client.from("invites")
    .update({ revoked_at: new Date().toISOString() }).eq("id", aInvite?.id ?? "").select("id");
  expect("Demo admin can't turn off the demo's invite link", Boolean(demoRevoke.error) || (demoRevoke.data ?? []).length === 0);
  await service.from("companies").update({ is_demo: false }).eq("id", companyA);
  const nameAfter = await service.from("companies").select("name").eq("id", companyA).single();
  expect("The demo company kept its name", nameAfter.data?.name === "Renamed by its admin");
  await service.from("members").update({ protected: false }).eq("user_id", c.id);

  // --- Pricing plans: everyone can read the active ones; only the server can change them.
  await service.from("pricing_plans").insert({ id: "check-hidden", name: "Hidden", cta_label: "x", cta_href: "/signup", active: false });
  const anonPlans = (await anon.from("pricing_plans").select("id, active")).data ?? [];
  expect("Visitors can read the active pricing plans", anonPlans.length > 0 && anonPlans.every((p) => p.active));
  expect("Visitors can't see hidden pricing plans", !anonPlans.some((p) => p.id === "check-hidden"));
  const anonPrice = (await anon.from("pricing_plans").update({ price_cents: 1 }).eq("id", "team").select("id")).data ?? [];
  const aPrice = (await a.client.from("pricing_plans").update({ price_cents: 1 }).eq("id", "team").select("id")).data ?? [];
  const aPlan = await a.client.from("pricing_plans").insert({ id: "check-fake", name: "Fake", cta_label: "x", cta_href: "/signup" });
  const aDrop = (await a.client.from("pricing_plans").delete().eq("id", "team").select("id")).data ?? [];
  expect("Visitors and users can't change, add or delete pricing plans", anonPrice.length === 0 && aPrice.length === 0 && Boolean(aPlan.error) && aDrop.length === 0);
  const badLink = await service.from("pricing_plans").update({ cta_href: "javascript:alert(1)" }).eq("id", "check-hidden");
  expect("A pricing button can't link to a script", Boolean(badLink.error));
  await service.from("pricing_plans").delete().eq("id", "check-hidden");

  // --- Attempt limits: the database refuses the session that would go over the limit.
  const tooManyTries = await a.client.rpc("save_persona", { ...rulesArgs, p_compliance: [], p_pass_mark: 70, p_max_attempts: 51 });
  expect("save_persona refuses more than 50 attempts", Boolean(tooManyTries.error));
  const { data: triesPersona, error: et } = await a.client.rpc("save_persona", {
    ...rulesArgs, p_title: "Check limited persona", p_compliance: [], p_pass_mark: 70, p_max_attempts: 2,
  });
  expect("Admin A can give a persona a limit of 2 attempts", !et && Boolean(triesPersona), et?.message);
  await a.client.from("assignments").insert({ company_id: companyA, persona_id: triesPersona, employee_id: d.id });
  const startFor = (employee, status = "active") => service.from("practice_sessions")
    .insert({ company_id: companyA, persona_id: triesPersona, employee_id: employee, status }).select("id").single();
  const try1 = await startFor(d.id);
  const try2 = await startFor(d.id, "scored");
  const try3 = await startFor(d.id);
  expect("Employee D gets 2 attempts, and the 3rd is refused",
    !try1.error && !try2.error && Boolean(try3.error) && try3.error.message.includes("no attempts left"), try3.error?.message);
  await service.from("practice_sessions").update({ status: "empty" }).eq("id", try1.data?.id ?? "");
  const afterEmpty = await startFor(d.id);
  expect("A conversation where nothing was said doesn't count", !afterEmpty.error, afterEmpty.error?.message);
  const dRaises = (await d.client.from("assignments").update({ max_attempts: 10 }).eq("employee_id", d.id).select("id")).data ?? [];
  const dRaisesPersona = (await d.client.from("personas").update({ max_attempts: 10 }).eq("id", triesPersona).select("id")).data ?? [];
  expect("Employee D can't raise their own limit", dRaises.length === 0 && dRaisesPersona.length === 0);
  const extra = await a.client.from("assignments").update({ max_attempts: 3 })
    .eq("persona_id", triesPersona).eq("employee_id", d.id).select("id");
  const try4 = await startFor(d.id);
  const try5 = await startFor(d.id);
  expect("Admin A gives D one more try: it starts, and the next is refused",
    !extra.error && !try4.error && Boolean(try5.error), try4.error?.message ?? extra.error?.message);
  await service.from("assignments").update({ max_attempts: 4 }).eq("persona_id", triesPersona).eq("employee_id", d.id);
  const lastTwo = await Promise.all([startFor(d.id), startFor(d.id)]);
  expect("Two starts at the same moment can't both take the last attempt", lastTwo.filter((r) => !r.error).length === 1);
  const adminTries = await Promise.all([1, 2, 3].map(() => startFor(a.id)));
  expect("An admin trying an unassigned persona has no limit", adminTries.every((r) => !r.error));
  const oldSave = await a.client.rpc("save_persona", { ...rulesArgs, p_id: triesPersona, p_title: "Check limited persona", p_compliance: [], p_pass_mark: 70 });
  const keptLimit = (await service.from("personas").select("max_attempts").eq("id", triesPersona).single()).data?.max_attempts;
  expect("The older save_persona keeps the stored limit", !oldSave.error && keptLimit === 2, oldSave.error?.message);
  const unlimited = await a.client.rpc("save_persona", {
    ...rulesArgs, p_id: triesPersona, p_title: "Check limited persona", p_compliance: [], p_pass_mark: 70, p_max_attempts: 0,
  });
  const noLimit = (await service.from("personas").select("max_attempts").eq("id", triesPersona).single()).data?.max_attempts;
  expect("0 attempts means unlimited", !unlimited.error && noLimit === null, unlimited.error?.message);
  await a.client.from("personas").delete().eq("id", triesPersona);

  // --- More than one admin: who can change roles, and a company always keeps an admin.
  const roleOf = async (id) => (await service.from("members").select("role").eq("user_id", id).single()).data?.role;
  const cSelfPromote = await c.client.rpc("set_member_role", { p_user: c.id, p_role: "admin" });
  expect("Employee C can't make themselves an admin", Boolean(cSelfPromote.error) && (await roleOf(c.id)) === "employee");
  const bPromotesC = await b.client.rpc("set_member_role", { p_user: c.id, p_role: "admin" });
  expect("Admin B can't change roles in company A", Boolean(bPromotesC.error) && (await roleOf(c.id)) === "employee");
  const aStepsDown = await a.client.rpc("set_member_role", { p_user: a.id, p_role: "employee" });
  expect("The only admin can't step down", Boolean(aStepsDown.error) && (await roleOf(a.id)) === "admin");
  const lastAdminGone = await service.from("members").delete().eq("user_id", a.id).select("user_id");
  expect("Even the server can't remove a company's last admin", Boolean(lastAdminGone.error) && (await roleOf(a.id)) === "admin");
  const aPromotesC = await a.client.rpc("set_member_role", { p_user: c.id, p_role: "admin" });
  expect("Admin A can make employee C an admin", !aPromotesC.error && (await roleOf(c.id)) === "admin", aPromotesC.error?.message);
  const cSeesInvitesNow = (await c.client.from("invites").select("id")).data ?? [];
  expect("New admin C now sees the invite links", cSeesInvitesNow.length > 0);
  const cDemotesA = await c.client.rpc("set_member_role", { p_user: a.id, p_role: "employee" });
  expect("Admin C can make admin A an employee", !cDemotesA.error && (await roleOf(a.id)) === "employee", cDemotesA.error?.message);
  const cStepsDown = await c.client.rpc("set_member_role", { p_user: c.id, p_role: "employee" });
  expect("Now the only admin, C can't step down", Boolean(cStepsDown.error) && (await roleOf(c.id)) === "admin");
  await c.client.rpc("set_member_role", { p_user: a.id, p_role: "admin" });
  const aDemotesC = await a.client.rpc("set_member_role", { p_user: c.id, p_role: "employee" });
  expect("Back to one admin: A makes C an employee again", !aDemotesC.error && (await roleOf(c.id)) === "employee" && (await roleOf(a.id)) === "admin");
  await service.from("companies").update({ is_demo: true }).eq("id", companyA);
  const demoPromote = await a.client.rpc("set_member_role", { p_user: c.id, p_role: "admin" });
  expect("Roles can't be changed in the demo company", Boolean(demoPromote.error) && (await roleOf(c.id)) === "employee");
  await service.from("companies").update({ is_demo: false }).eq("id", companyA);

  // --- Admin A turns the link off and removes C.
  await a.client.from("invites").update({ revoked_at: new Date().toISOString() }).eq("id", inviteRow.id);
  const after = (await anon.rpc("invite_info", { invite_token: inviteRow.token })).data?.[0];
  expect("A turned-off invite shows as not valid", after?.is_valid === false);
  const removed = (await a.client.from("members").delete().eq("user_id", c.id).select("user_id")).data ?? [];
  expect("Admin A can remove employee C", removed.length === 1);
  const aSelf = (await a.client.from("members").delete().eq("user_id", a.id).select("user_id")).data ?? [];
  expect("Admin A can't remove themselves", aSelf.length === 0);

  // --- Plans: a new company is on Starter (5 people, 3 personas, 10 voice minutes a month).
  const p = await newUser("p");
  const { data: companyP } = await p.client.rpc("create_company", { company_name: `Check P ${run}` });
  created.companies.push(companyP);
  const planOf = async () => (await service.from("companies").select("plan_id").eq("id", companyP).single()).data?.plan_id;
  const peopleIn = async () => ((await service.from("members").select("user_id").eq("company_id", companyP)).data ?? []).length;
  expect("A new company starts on Starter", (await planOf()) === "starter");
  const selfUpgrade = await p.client.from("companies").update({ plan_id: "business" }).eq("id", companyP).select("id");
  expect("An admin can't change their own plan", (Boolean(selfUpgrade.error) || !(selfUpgrade.data ?? []).length) && (await planOf()) === "starter");
  const fakes = [1, 2, 3, 4].map((i) => ({ company_id: companyP, user_id: `check-fake-${i}-${run}`, role: "employee" }));
  const filled = await service.from("members").insert(fakes);
  expect("Starter takes 5 people, admins included", !filled.error && (await peopleIn()) === 5, filled.error?.message);
  const { data: inviteP } = await p.client.from("invites").insert({ company_id: companyP }).select("token").single();
  const e1 = await newUser("e1");
  const e2 = await newUser("e2");
  const fullJoin = await e1.client.rpc("accept_invite", { invite_token: inviteP.token });
  expect("A 6th person can't join a full Starter company",
    Boolean(fullJoin.error?.message?.includes("plan limit: people")) && (await peopleIn()) === 5, fullJoin.error?.message);
  await service.from("members").delete().eq("user_id", fakes[3].user_id);
  const raceJoin = await Promise.all([e1, e2].map((u) => u.client.rpc("accept_invite", { invite_token: inviteP.token })));
  expect("Two people joining at once can't both take the last place",
    raceJoin.filter((r) => !r.error).length === 1 && (await peopleIn()) === 5, JSON.stringify(raceJoin.map((r) => r.error?.message ?? "ok")));
  const [joined, leftOut] = raceJoin[0].error ? [e2, e1] : [e1, e2];
  await service.from("companies").update({ plan_id: "team" }).eq("id", companyP);
  const teamJoin = await leftOut.client.rpc("accept_invite", { invite_token: inviteP.token });
  expect("On Team, more people can join", !teamJoin.error && (await peopleIn()) === 6, teamJoin.error?.message);
  await service.from("companies").update({ plan_id: "starter" }).eq("id", companyP);
  const overInsert = await service.from("members").insert({ company_id: companyP, user_id: `check-fake-9-${run}`, role: "employee" });
  expect("Back on Starter, a company over the limit keeps everyone but can't add more",
    Boolean(overInsert.error) && (await peopleIn()) === 6);

  const planPersona = (title, id = null) => p.client.rpc("save_persona", { ...rulesArgs, p_id: id, p_title: title, p_compliance: [], p_pass_mark: 70, p_max_attempts: 0 });
  const three = [];
  for (const n of [1, 2, 3]) three.push(await planPersona(`Check plan persona ${n}`));
  const fourth = await planPersona("Check plan persona 4");
  expect("Starter takes 3 personas, and refuses a 4th",
    three.every((r) => !r.error) && Boolean(fourth.error?.message?.includes("plan limit: personas")), fourth.error?.message ?? three.find((r) => r.error)?.error?.message);
  const edited = await planPersona("Check plan persona 1, edited", three[0].data);
  expect("A full company can still edit its personas", !edited.error, edited.error?.message);
  const myPlan = (await p.client.rpc("my_plan")).data?.[0];
  expect("The admin sees their plan and what's used",
    myPlan?.plan_id === "starter" && myPlan.people === 6 && myPlan.max_people === 5 && myPlan.personas === 3 &&
      myPlan.max_personas === 3 && myPlan.voice_minutes === 10, JSON.stringify(myPlan));
  const employeePlan = await joined.client.rpc("my_plan");
  expect("An employee can't read the plan's numbers", Boolean(employeePlan.error));
  const overview = await p.client.rpc("plan_overview");
  expect("Only the owner's script can list every company's plan", Boolean(overview.error));
  await service.from("companies").update({ is_demo: true }).eq("id", companyP);
  const demoInsert = await service.from("members").insert({ company_id: companyP, user_id: `check-fake-8-${run}`, role: "employee" });
  await service.from("companies").update({ is_demo: false }).eq("id", companyP);
  expect("The shared demo has no plan limits", !demoInsert.error, demoInsert.error?.message);

  // Voice minutes: the plan's minutes per month, with the daily caps on top.
  const left = async (u) => (await service.rpc("voice_seconds_left", { p_user: u.id })).data;
  const why = async (u) => (await service.rpc("voice_limit_reason", { p_user: u.id })).data;
  expect("A Starter employee has 10 voice minutes this month", (await left(joined)) === 600, String(await left(joined)));
  const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) - 86400_000).toISOString();
  const { data: planCalls } = await service.from("practice_sessions").insert([
    { company_id: companyP, persona_id: three[0].data, employee_id: joined.id, mode: "voice", status: "scored", relay_started_at: new Date().toISOString(), call_cap_seconds: 600, voice_seconds: 590 },
    { company_id: companyP, persona_id: three[0].data, employee_id: joined.id, mode: "voice", status: "scored", relay_started_at: lastMonth, call_cap_seconds: 600, voice_seconds: 600 },
  ]).select("id");
  expect("Minutes used this month count; last month's don't", (await left(joined)) === 10 && (await why(joined)) === "month",
    `${await left(joined)} ${await why(joined)}`);
  await service.from("companies").update({ plan_id: "team" }).eq("id", companyP);
  expect("Team gives 60 minutes a month", (await left(joined)) === 3010, String(await left(joined)));
  await service.from("companies").update({ plan_id: "business" }).eq("id", companyP);
  await service.from("practice_sessions").update({ voice_seconds: 3590 }).eq("id", planCalls[0].id);
  expect("The daily cap still applies on a bigger plan", (await left(joined)) === 10 && (await why(joined)) === "day",
    `${await left(joined)} ${await why(joined)}`);
  const employeeWhy = await joined.client.rpc("voice_limit_reason", { p_user: joined.id });
  expect("Users can't call the limit-reason function", Boolean(employeeWhy.error));

  // --- Usage views and upgrade requests (P is on Business here, and `joined` used 3590 seconds today).
  const myUse = (await joined.client.rpc("my_usage")).data;
  expect("An employee sees their own voice minutes and what's left",
    myUse?.voice_month_seconds === 3590 && myUse.voice_today_seconds === 3590 && myUse.voice_minutes_per_month === 200 && myUse.voice_day_left === 10,
    JSON.stringify(myUse));
  const adminUse = (await p.client.rpc("my_usage")).data;
  expect("my_usage shows only the caller's own numbers", adminUse?.voice_month_seconds === 0, JSON.stringify(adminUse));
  const anonUse = await anon.rpc("my_usage");
  expect("A signed-out visitor gets no usage", Boolean(anonUse.error) || anonUse.data === null);
  const employeeCompany = await joined.client.rpc("company_usage");
  expect("An employee can't read the company's usage", Boolean(employeeCompany.error));
  const companyUse = (await p.client.rpc("company_usage")).data;
  const joinedRow = companyUse?.people?.find((x) => x.user_id === joined.id);
  expect("The admin sees each person's voice minutes this month", joinedRow?.voice_month_seconds === 3590 && companyUse.people.length === (await peopleIn()),
    JSON.stringify(companyUse?.people?.length));
  const bUse = (await b.client.rpc("company_usage")).data;
  expect("Another company's admin doesn't see these people", !(bUse?.people ?? []).some((x) => x.user_id === joined.id));
  const sameUpgrade = await p.client.rpc("request_upgrade", { p_plan: "business" });
  expect("An admin can't ask for the plan they're on", Boolean(sameUpgrade.error));
  await service.from("companies").update({ plan_id: "starter" }).eq("id", companyP);
  const employeeAsk = await joined.client.rpc("request_upgrade", { p_plan: "team" });
  expect("An employee can't ask for an upgrade", Boolean(employeeAsk.error));
  const unknownAsk = await p.client.rpc("request_upgrade", { p_plan: "platinum" });
  expect("An unknown plan can't be requested", Boolean(unknownAsk.error));
  const asked = await p.client.rpc("request_upgrade", { p_plan: "team" });
  const askedAgain = await p.client.rpc("request_upgrade", { p_plan: "business" });
  const openRequests = (await service.from("upgrade_requests").select("plan_id").eq("company_id", companyP).is("handled_at", null)).data ?? [];
  expect("An admin asks for Team, then Business: one open request, for Business",
    asked.data === "requested" && askedAgain.data === "updated" && openRequests.length === 1 && openRequests[0].plan_id === "business",
    asked.error?.message ?? askedAgain.error?.message);
  expect("Asking doesn't change the plan", (await planOf()) === "starter");
  const seenRequest = (await p.client.rpc("company_usage")).data?.request;
  expect("The admin sees their open request", seenRequest?.plan_id === "business", JSON.stringify(seenRequest));
  const directAsk = await p.client.from("upgrade_requests").insert({ company_id: companyP, plan_id: "team", requested_by: p.id });
  expect("Nobody writes upgrade requests directly", Boolean(directAsk.error));
  const employeeSees = (await joined.client.from("upgrade_requests").select("id")).data ?? [];
  const otherSees = (await b.client.from("upgrade_requests").select("id").eq("company_id", companyP)).data ?? [];
  expect("Employees and other companies can't see a company's requests", employeeSees.length === 0 && otherSees.length === 0);
  await service.from("companies").update({ is_demo: true }).eq("id", companyP);
  const demoAsk = await p.client.rpc("request_upgrade", { p_plan: "team" });
  await service.from("companies").update({ is_demo: false }).eq("id", companyP);
  expect("The shared demo can't ask for a plan", Boolean(demoAsk.error));

  // --- Billing (App Monetization): the server's tables and function only.
  // Company P is on Starter with an open request for Business (above).
  const seesBilling = async (who) => {
    const accounts = await who.client.from("billing_accounts").select("company_id");
    const seats = await who.client.from("billing_seat_reports").select("company_id");
    return Boolean(accounts.data?.length) || Boolean(seats.data?.length);
  };
  await service.from("billing_accounts").insert({ company_id: companyP, am_plan: "Starter" });
  await service.from("billing_seat_reports").insert({ company_id: companyP, user_id: p.id, period_key: "check" });
  expect("Nobody, not even the company's admin, reads billing records",
    !(await seesBilling(p)) && !(await seesBilling(joined)) && !(await seesBilling(b)));
  const ownBillingWrite = await p.client.from("billing_accounts").update({ manual: true }).eq("company_id", companyP);
  const ownSeatWrite = await p.client.from("billing_seat_reports").delete().eq("company_id", companyP);
  const seatsLeft = (await service.from("billing_seat_reports").select("user_id").eq("company_id", companyP)).data ?? [];
  const stillAuto = (await service.from("billing_accounts").select("manual").eq("company_id", companyP).single()).data;
  expect("Nobody writes billing records directly",
    Boolean(ownBillingWrite.error) && Boolean(ownSeatWrite.error) && seatsLeft.length === 1 && stillAuto?.manual === false);
  const adminSetsPlan = await p.client.rpc("set_company_plan_from_billing", { p_company: companyP, p_plan: "business" });
  expect("An admin can't set their own plan through billing", Boolean(adminSetsPlan.error) && (await planOf()) === "starter");
  const billedTeam = await service.rpc("set_company_plan_from_billing", { p_company: companyP, p_plan: "team" });
  const requestsAfterBilling = (await service.from("upgrade_requests").select("id").eq("company_id", companyP).is("handled_at", null)).data ?? [];
  expect("Billing moves the company to the plan it paid for and answers the open request",
    billedTeam.data === "changed" && (await planOf()) === "team" && requestsAfterBilling.length === 0, billedTeam.error?.message);
  const billedAgain = await service.rpc("set_company_plan_from_billing", { p_company: companyP, p_plan: "team" });
  expect("The same plan again changes nothing", billedAgain.data === "unchanged", billedAgain.error?.message);
  const billedUnknown = await service.rpc("set_company_plan_from_billing", { p_company: companyP, p_plan: "platinum" });
  expect("Billing can't set an unknown plan", Boolean(billedUnknown.error) && (await planOf()) === "team");
  await service.from("billing_accounts").update({ manual: true }).eq("company_id", companyP);
  const billedManual = await service.rpc("set_company_plan_from_billing", { p_company: companyP, p_plan: "starter" });
  expect("A plan the owner set by hand is left alone", billedManual.data === "manual" && (await planOf()) === "team", billedManual.error?.message);
  await service.from("companies").update({ is_demo: true }).eq("id", companyP);
  const billedDemo = await service.rpc("set_company_plan_from_billing", { p_company: companyP, p_plan: "starter" });
  await service.from("companies").update({ is_demo: false }).eq("id", companyP);
  expect("Billing never changes the shared demo", Boolean(billedDemo.error));
  await service.from("billing_seat_reports").delete().eq("company_id", companyP);
  await service.from("billing_accounts").delete().eq("company_id", companyP);
  await service.from("companies").update({ plan_id: "starter" }).eq("id", companyP);

  // --- Deleting your account. Runs last: it removes people and companies.
  // Now: company A has admin A and employee D; company B has admin B; C has no company.
  const anonDelete = await anon.rpc("delete_my_account_data", { p_company_too: false });
  expect("Someone signed out can't delete anything", Boolean(anonDelete.error));
  const memberOf = async (id) => (await service.from("members").select("company_id, role").eq("user_id", id).maybeSingle()).data;
  await service.from("companies").update({ is_demo: true }).eq("id", companyA);
  const demoDelete = await d.client.rpc("delete_my_account_data", { p_company_too: false });
  await service.from("companies").update({ is_demo: false }).eq("id", companyA);
  await service.from("members").update({ protected: true }).eq("user_id", d.id);
  const lockedDelete = await d.client.rpc("delete_my_account_data", { p_company_too: false });
  await service.from("members").update({ protected: false }).eq("user_id", d.id);
  expect("The shared demo, and anyone in it, can't be deleted",
    Boolean(demoDelete.error) && Boolean(lockedDelete.error) && (await memberOf(d.id))?.company_id === companyA);

  // D, made an admin next to A, practises, then deletes their account: only D's rows go.
  const { data: delPersona } = await a.client.rpc("save_persona", { ...rulesArgs, p_title: "Check delete persona", p_compliance: [], p_pass_mark: 70, p_max_attempts: 0 });
  await a.client.from("assignments").insert({ company_id: companyA, persona_id: delPersona, employee_id: d.id });
  const { data: dSession } = await service.from("practice_sessions")
    .insert({ company_id: companyA, persona_id: delPersona, employee_id: d.id, status: "scored" }).select("id").single();
  const dMessage = await service.from("messages").insert({ company_id: companyA, session_id: dSession.id, employee_id: d.id, seq: 1, speaker: "employee", text: "Hello" });
  const dUsage = await service.from("ai_usage").upsert({ company_id: companyA, user_id: d.id, day: new Date().toISOString().slice(0, 10), kind: "turn", count: 1 });
  const dPromoted = await a.client.rpc("set_member_role", { p_user: d.id, p_role: "admin" });
  expect("Set-up: D is an admin with an assignment, a session, a message and AI usage",
    Boolean(delPersona) && Boolean(dSession) && !dMessage.error && !dUsage.error && !dPromoted.error && (await memberOf(d.id))?.role === "admin",
    dMessage.error?.message ?? dUsage.error?.message ?? dPromoted.error?.message);
  const dDelete = await d.client.rpc("delete_my_account_data", { p_company_too: false });
  const dLeft = {
    member: await memberOf(d.id),
    sessions: (await service.from("practice_sessions").select("id").eq("employee_id", d.id)).data ?? [],
    messages: (await service.from("messages").select("id").eq("employee_id", d.id)).data ?? [],
    assignments: (await service.from("assignments").select("id").eq("employee_id", d.id)).data ?? [],
    usage: (await service.from("ai_usage").select("day").eq("user_id", d.id)).data ?? [],
  };
  expect("An admin with another admin beside them leaves; their membership, sessions, messages, assignments and usage go",
    dDelete.data === "left_company" && !dLeft.member && !dLeft.sessions.length && !dLeft.messages.length &&
      !dLeft.assignments.length && !dLeft.usage.length, dDelete.error?.message ?? JSON.stringify(dDelete.data));
  const aStill = await memberOf(a.id);
  const personaStill = (await service.from("personas").select("id").eq("id", delPersona)).data ?? [];
  expect("Company A, its admin and its personas stay", aStill?.role === "admin" && personaStill.length === 1);

  // B is company B's only admin, with an employee (C) and a persona: the whole company goes.
  await service.from("members").insert({ company_id: companyB, user_id: c.id, role: "employee" });
  const { data: bPersona } = await b.client.rpc("save_persona", { ...rulesArgs, p_title: "Check B persona", p_compliance: [], p_pass_mark: 70, p_max_attempts: 0 });
  await b.client.from("invites").insert({ company_id: companyB });
  const bInvites = (await service.from("invites").select("id").eq("company_id", companyB)).data ?? [];
  expect("Set-up: company B has an employee, a persona and an invite link",
    (await memberOf(c.id))?.company_id === companyB && Boolean(bPersona) && bInvites.length > 0);
  const bWithoutName = await b.client.rpc("delete_my_account_data", { p_company_too: false });
  expect("The only admin must agree to the company going (typing its name)",
    Boolean(bWithoutName.error) && ((await service.from("companies").select("id").eq("id", companyB)).data ?? []).length === 1);
  const bDelete = await b.client.rpc("delete_my_account_data", { p_company_too: true });
  const bGone = {
    company: (await service.from("companies").select("id").eq("id", companyB)).data ?? [],
    members: (await service.from("members").select("user_id").eq("company_id", companyB)).data ?? [],
    personas: (await service.from("personas").select("id").eq("id", bPersona ?? "")).data ?? [],
    invites: (await service.from("invites").select("id").eq("company_id", companyB)).data ?? [],
  };
  expect("The only admin deletes their account: the company and everything in it go",
    bDelete.data === "company_deleted" && !bGone.company.length && !bGone.members.length && !bGone.personas.length && !bGone.invites.length,
    bDelete.error?.message ?? JSON.stringify(bDelete.data));
  const cSignedIn = await c.client.from("members").select("user_id");
  expect("Its employee keeps their sign-in, with no company", !cSignedIn.error && (cSignedIn.data ?? []).length === 0);
  expect("Company A is untouched by company B going", (await memberOf(a.id))?.company_id === companyA &&
    ((await service.from("personas").select("id").eq("id", delPersona)).data ?? []).length === 1);
  const cNoCompany = await c.client.rpc("delete_my_account_data", { p_company_too: false });
  expect("Someone with no company can still delete their account", cNoCompany.data === "no_company", cNoCompany.error?.message);

  // Two admins delete at the same moment: one leaves, and the company goes with the other.
  await service.from("members").insert({ company_id: companyA, user_id: c.id, role: "admin" });
  const both = await Promise.all([a.client.rpc("delete_my_account_data", { p_company_too: true }), c.client.rpc("delete_my_account_data", { p_company_too: true })]);
  const outcomes = both.map((r) => r.data).sort();
  const aGone = (await service.from("companies").select("id").eq("id", companyA)).data ?? [];
  expect("Two admins deleting at once never leave a company with no admin",
    outcomes[0] === "company_deleted" && outcomes[1] === "left_company" && aGone.length === 0, JSON.stringify(both.map((r) => r.error?.message ?? r.data)));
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
