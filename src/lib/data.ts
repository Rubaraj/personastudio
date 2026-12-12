import "server-only";

import { redirect } from "next/navigation";
import { clientAs, readCurrentUser, type CurrentUser } from "./backend";
import { toDraft, type Criterion, type Difficulty } from "./personas";

export type Role = "admin" | "employee";

export type Membership = {
  companyId: string;
  companyName: string;
  isDemo: boolean;
  role: Role;
};

export type Member = {
  userId: string;
  displayName: string;
  email: string;
  role: Role;
  joinedAt: string;
};

export type Invite = {
  id: string;
  token: string;
  createdAt: string;
  expiresAt: string;
};

/** The signed-in user, or a redirect to the sign-in page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  return user;
}

/** The user's company and role, or null if they haven't created or joined one yet. */
export async function getMembership(user: CurrentUser): Promise<Membership | null> {
  const { data, error } = await clientAs(user)
    .from("members")
    .select("role, company_id, companies(name, is_demo)")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load membership: ${error.code ?? ""} ${error.message}`);
  if (!data) return null;
  const company = (Array.isArray(data.companies) ? data.companies[0] : data.companies) as
    | { name: string; is_demo: boolean }
    | null;
  return {
    companyId: data.company_id as string,
    companyName: company?.name ?? "",
    isDemo: company?.is_demo ?? false,
    role: data.role as Role,
  };
}

/** Everyone in the user's company. Row level security limits this to their own company. */
export async function listMembers(user: CurrentUser): Promise<Member[]> {
  const { data, error } = await clientAs(user)
    .from("members")
    .select("user_id, display_name, email, role, joined_at")
    .order("joined_at", { ascending: true });
  if (error) throw new Error(`Could not load members: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((m) => ({
    userId: m.user_id as string,
    displayName: m.display_name as string,
    email: m.email as string,
    role: m.role as Role,
    joinedAt: m.joined_at as string,
  }));
}

/** Active invite links. Row level security returns them only to the company's admins. */
export async function listActiveInvites(user: CurrentUser): Promise<Invite[]> {
  const { data, error } = await clientAs(user)
    .from("invites")
    .select("id, token, created_at, expires_at")
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load invites: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((i) => ({
    id: i.id as string,
    token: i.token as string,
    createdAt: i.created_at as string,
    expiresAt: i.expires_at as string,
  }));
}

// ---------------------------------------------------------------------------
// Personas and assignments (Phase 2). Row level security decides what each user sees:
// employees get active personas and their own assignments; only admins get the
// hidden instructions (persona_secrets).
// ---------------------------------------------------------------------------

export type PersonaSummary = {
  id: string;
  title: string;
  personaName: string;
  personaRole: string;
  difficulty: Difficulty;
  archived: boolean;
  updatedAt: string;
};

export type Persona = PersonaSummary & {
  briefing: string;
  rubric: Criterion[];
};

export type Assignment = {
  id: string;
  personaId: string;
  employeeId: string;
  dueOn: string | null;
  completedAt: string | null;
};

export type MyAssignment = Assignment & { persona: PersonaSummary | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

type PersonaRow = {
  id: string;
  title: string;
  persona_name: string;
  persona_role: string;
  difficulty: string;
  archived_at: string | null;
  updated_at: string;
};

const SUMMARY_COLUMNS = "id, title, persona_name, persona_role, difficulty, archived_at, updated_at";

function toSummary(p: PersonaRow): PersonaSummary {
  return {
    id: p.id,
    title: p.title,
    personaName: p.persona_name,
    personaRole: p.persona_role,
    difficulty: p.difficulty as Difficulty,
    archived: p.archived_at !== null,
    updatedAt: p.updated_at,
  };
}

/** The company's personas, newest first (archived ones only reach admins). */
export async function listPersonas(user: CurrentUser): Promise<PersonaSummary[]> {
  const { data, error } = await clientAs(user)
    .from("personas")
    .select(SUMMARY_COLUMNS)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`Could not load personas: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map(toSummary);
}

/** One persona's public side, or null if it doesn't exist or isn't visible to this user. */
export async function getPersona(user: CurrentUser, id: string): Promise<Persona | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await clientAs(user)
    .from("personas")
    .select(`${SUMMARY_COLUMNS}, briefing, rubric`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load persona: ${error.code ?? ""} ${error.message}`);
  if (!data) return null;
  return { ...toSummary(data), briefing: data.briefing, rubric: toDraft({ rubric: data.rubric }).rubric };
}

/** The hidden instructions. Row level security returns them to the company's admins only. */
export async function getPersonaInstructions(user: CurrentUser, id: string): Promise<string | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await clientAs(user)
    .from("persona_secrets")
    .select("instructions")
    .eq("persona_id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load instructions: ${error.code ?? ""} ${error.message}`);
  return data?.instructions ?? null;
}

type AssignmentRow = {
  id: string;
  persona_id: string;
  employee_id: string;
  due_on: string | null;
  completed_at: string | null;
};

function toAssignment(a: AssignmentRow): Assignment {
  return {
    id: a.id,
    personaId: a.persona_id,
    employeeId: a.employee_id,
    dueOn: a.due_on,
    completedAt: a.completed_at,
  };
}

/** Admins: every assignment in the company (optionally for one persona). */
export async function listAssignments(user: CurrentUser, personaId?: string): Promise<Assignment[]> {
  let query = clientAs(user)
    .from("assignments")
    .select("id, persona_id, employee_id, due_on, completed_at")
    .order("created_at", { ascending: true });
  if (personaId) query = query.eq("persona_id", personaId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load assignments: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map(toAssignment);
}

/** The signed-in user's own assignments, soonest due first, with each persona's summary. */
export async function listMyAssignments(user: CurrentUser): Promise<MyAssignment[]> {
  const { data, error } = await clientAs(user)
    .from("assignments")
    .select(`id, persona_id, employee_id, due_on, completed_at, personas(${SUMMARY_COLUMNS})`)
    .eq("employee_id", user.id)
    .order("due_on", { ascending: true, nullsFirst: false });
  if (error) throw new Error(`Could not load your assignments: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((a) => {
    const p = (Array.isArray(a.personas) ? a.personas[0] : a.personas) as PersonaRow | null;
    return { ...toAssignment(a), persona: p ? toSummary(p) : null };
  });
}
