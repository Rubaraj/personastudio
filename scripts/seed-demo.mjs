// Creates (or repairs) the shared demo company: a demo admin, a demo employee, an invite link,
// and the three locked demo personas (their content lives in migrations/*_protected_demo.sql).
// Safe to run again: it only adds what's missing and resets the demo users' passwords to DEMO_PASSWORD.
//
// Needs: AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY, DEMO_PASSWORD
// (and AWS_REGION plus AWS credentials when pointed at a deployed backend).
//
// Local:    AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
//           DEMO_PASSWORD=... node scripts/seed-demo.mjs
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin, defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

const DEMO_COMPANY_NAME = "Northwind Support (Demo)";
const DEMO_USERS = {
  admin: { email: "personastudio-demo-admin@example.com", name: "Avery (Demo Admin)" },
  employee: { email: "personastudio-demo-employee@example.com", name: "Jordan (Demo Employee)" },
};

const url = process.env.AMPLIFY_BACKEND_URL;
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
const password = process.env.DEMO_PASSWORD;
if (!url || !key || !password) {
  console.error("Set AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY and DEMO_PASSWORD.");
  process.exit(1);
}

const admin = createServerAdmin({ baseUrl: `${url}/auth` });

function check(step, { error }) {
  if (error) throw new Error(`${step}: ${error.code ?? ""} ${error.message ?? JSON.stringify(error)}`);
}

/** Creates the user, or resets their password so it matches DEMO_PASSWORD. Returns the user id. */
async function ensureUser({ email, name }) {
  const found = await admin.listUsers({ search: { field: "email", value: email } });
  check(`find ${email}`, found);
  const existing = found.data?.users?.find((u) => u.email?.toLowerCase() === email);
  if (existing) {
    check(`reset ${email}`, await admin.setUserPassword({ userId: existing.id, newPassword: password }));
    return existing.id;
  }
  const created = await admin.createUser({ email, password, name });
  check(`create ${email}`, created);
  return created.data.user?.id ?? created.data.id;
}

async function signedIn(email) {
  const client = createClient(url, key);
  check(`sign in ${email}`, await client.auth.signIn.email({ email, password }));
  return client;
}

async function membership(client, userId) {
  const result = await client.from("members").select("company_id, role").eq("user_id", userId).maybeSingle();
  check("read membership", result);
  return result.data;
}

const adminId = await ensureUser(DEMO_USERS.admin);
const employeeId = await ensureUser(DEMO_USERS.employee);

// The admin owns the demo company.
const adminClient = await signedIn(DEMO_USERS.admin.email);
let adminMembership = await membership(adminClient, adminId);
if (!adminMembership) {
  check("create company", await adminClient.rpc("create_company", { company_name: DEMO_COMPANY_NAME }));
  adminMembership = await membership(adminClient, adminId);
}
const companyId = adminMembership.company_id;

// Mark it as the demo company. Only the server (service_role) may set this flag.
// Locally the SDK signs with placeholder credentials; deployed, it signs with your AWS credentials.
const service = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("seed-demo") });
check(
  "mark demo",
  await service.from("companies").update({ is_demo: true }).eq("id", companyId).select("id"),
);

// An active invite link, so the employee can join (and visitors see one on the admin page).
// Users can't change invite links in the demo company, so the server makes it, for the admin.
const invites = await service
  .from("invites")
  .select("token")
  .eq("company_id", companyId)
  .is("revoked_at", null)
  .gt("expires_at", new Date().toISOString())
  .limit(1);
check("read invites", invites);
let token = invites.data?.[0]?.token;
if (!token) {
  const created = await service
    .from("invites")
    .insert({ company_id: companyId, created_by: adminId })
    .select("token")
    .single();
  check("create invite", created);
  token = created.data.token;
}

// The employee joins through the invite, exactly as a real employee would.
const employeeClient = await signedIn(DEMO_USERS.employee.email);
if (!(await membership(employeeClient, employeeId))) {
  check("employee joins", await employeeClient.rpc("accept_invite", { invite_token: token }));
}

// Register Avery and Jordan as the demo people, then let the database put the three demo
// personas and Jordan's assignments in place (and lock them). The nightly repair does the same.
const repaired = await service.rpc("register_demo_people", { p_admin: adminId, p_employee: employeeId });
check("register demo people", repaired);
console.log(`Demo company ready: "${DEMO_COMPANY_NAME}" with a demo admin, a demo employee and three demo personas.`);
console.log("Repair:", JSON.stringify(repaired.data));
// The six sample employees and their practice history, for the team report.
const team = await service.rpc("refresh_demo_team");
check("demo team", team);
console.log("Demo team:", JSON.stringify(team.data));
