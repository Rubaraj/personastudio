import "server-only";

import { redirect } from "next/navigation";
import { clientAs, readCurrentUser, type CurrentUser } from "./backend";
import { isVoice, toCallMinutes, toDraft, toPassMark, toRules, type ComplianceRule, type Criterion, type Difficulty, type Voice } from "./personas";
import type { ChatMessage, CriterionScore, Scorecard, SessionStatus } from "./practice";
import { cleanText, splitLeakedTips } from "./scoring-core";
import { applyReviews, toResults, type ComplianceReview } from "./compliance";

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
  /** Part of the shared demo: only the server may change or remove it. */
  locked: boolean;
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
    .select("user_id, display_name, email, role, joined_at, protected")
    .order("joined_at", { ascending: true });
  if (error) throw new Error(`Could not load members: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((m) => ({
    userId: m.user_id as string,
    displayName: m.display_name as string,
    email: m.email as string,
    role: m.role as Role,
    joinedAt: m.joined_at as string,
    locked: m.protected === true,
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

export type PlanStatus = {
  planId: string;
  planName: string;
  people: number;
  maxPeople: number | null; // null: unlimited
  personas: number;
  maxPersonas: number | null;
  voiceMinutes: number | null; // per person per month
};

/** The company's plan and how much of it is used. Admins only (the database checks). */
export async function getPlanStatus(user: CurrentUser): Promise<PlanStatus | null> {
  const { data, error } = await clientAs(user).rpc("my_plan");
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) {
    if (error) console.error("plan status unavailable:", error.code ?? "");
    return null;
  }
  return {
    planId: row.plan_id,
    planName: row.plan_name,
    people: row.people,
    maxPeople: row.max_people,
    personas: row.personas,
    maxPersonas: row.max_personas,
    voiceMinutes: row.voice_minutes,
  };
}

export type MyUsage = {
  voiceMonthSeconds: number;
  voiceTodaySeconds: number;
  voiceMinutesPerMonth: number | null; // null: no monthly limit
  voiceDayCapSeconds: number;
  voiceDayLeft: number;
  voiceMonthLeft: number | null;
  turnsToday: number;
  turnsCap: number;
  scoresToday: number;
  scoresCap: number;
  demo: boolean;
};

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : num(v));

/** The signed-in person's own usage. Null when they're not in a company. */
export async function getMyUsage(user: CurrentUser): Promise<MyUsage | null> {
  const { data, error } = await clientAs(user).rpc("my_usage");
  if (error || !data || typeof data !== "object") {
    if (error) console.error("usage unavailable:", error.code ?? "");
    return null;
  }
  const u = data as Record<string, unknown>;
  return {
    voiceMonthSeconds: num(u.voice_month_seconds),
    voiceTodaySeconds: num(u.voice_today_seconds),
    voiceMinutesPerMonth: numOrNull(u.voice_minutes_per_month),
    voiceDayCapSeconds: num(u.voice_day_cap_seconds),
    voiceDayLeft: num(u.voice_day_left),
    voiceMonthLeft: numOrNull(u.voice_month_left),
    turnsToday: num(u.turns_today),
    turnsCap: num(u.turns_cap),
    scoresToday: num(u.scores_today),
    scoresCap: num(u.scores_cap),
    demo: u.demo === true,
  };
}

export type CompanyUsage = {
  people: { userId: string; name: string; email: string; role: Role; voiceMonthSeconds: number; scoresMonth: number }[];
  today: {
    voiceSeconds: number; voiceCapSeconds: number;
    turns: number; turnsCap: number;
    scores: number; scoresCap: number;
    drafts: number; draftsCap: number;
  };
  request: { planId: string; planName: string; createdAt: string } | null;
};

/** The company's usage, for its admins (the database checks). */
export async function getCompanyUsage(user: CurrentUser): Promise<CompanyUsage | null> {
  const { data, error } = await clientAs(user).rpc("company_usage");
  if (error || !data || typeof data !== "object") {
    if (error) console.error("company usage unavailable:", error.code ?? "");
    return null;
  }
  const u = data as { people?: unknown; today?: Record<string, unknown>; request?: Record<string, unknown> | null };
  const t = u.today ?? {};
  return {
    people: (Array.isArray(u.people) ? u.people : []).map((p: Record<string, unknown>) => ({
      userId: String(p.user_id ?? ""),
      name: String(p.name ?? ""),
      email: String(p.email ?? ""),
      role: p.role === "admin" ? "admin" : "employee",
      voiceMonthSeconds: num(p.voice_month_seconds),
      scoresMonth: num(p.scores_month),
    })),
    today: {
      voiceSeconds: num(t.voice_seconds), voiceCapSeconds: num(t.voice_cap_seconds),
      turns: num(t.turns), turnsCap: num(t.turns_cap),
      scores: num(t.scores), scoresCap: num(t.scores_cap),
      drafts: num(t.drafts), draftsCap: num(t.drafts_cap),
    },
    request: u.request
      ? { planId: String(u.request.plan_id), planName: String(u.request.plan_name), createdAt: String(u.request.created_at) }
      : null,
  };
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
  /** Part of the shared demo: only the server may change or remove it. */
  locked: boolean;
  /** Attempts each employee gets by default; null is unlimited. */
  maxAttempts: number | null;
};

export type Persona = PersonaSummary & {
  briefing: string;
  rubric: Criterion[];
  /** Compliance rules: public, shown on the briefing and judged on the scorecard. */
  rules: ComplianceRule[];
  voice: Voice;
  /** The longest a voice call with this persona may run. */
  callMinutes: number;
  /** The overall score (%) that passes. */
  passMark: number;
};

export type Assignment = {
  id: string;
  personaId: string;
  employeeId: string;
  dueOn: string | null;
  completedAt: string | null;
  /** Part of the shared demo: only the server may change or remove it. */
  locked: boolean;
  /** This person's own attempt limit; null means the persona's default. */
  maxAttempts: number | null;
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
  protected: boolean;
  max_attempts: number | null;
};

const SUMMARY_COLUMNS = "id, title, persona_name, persona_role, difficulty, archived_at, updated_at, protected, max_attempts";

function toSummary(p: PersonaRow): PersonaSummary {
  return {
    id: p.id,
    title: p.title,
    personaName: p.persona_name,
    personaRole: p.persona_role,
    difficulty: p.difficulty as Difficulty,
    archived: p.archived_at !== null,
    updatedAt: p.updated_at,
    locked: p.protected === true,
    maxAttempts: p.max_attempts ?? null,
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
    .select(`${SUMMARY_COLUMNS}, briefing, rubric, compliance, voice, call_minutes, pass_mark`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load persona: ${error.code ?? ""} ${error.message}`);
  if (!data) return null;
  return {
    ...toSummary(data),
    briefing: data.briefing,
    rubric: toDraft({ rubric: data.rubric }).rubric,
    rules: toRules(data.compliance),
    voice: isVoice(data.voice) ? data.voice : "tiffany",
    callMinutes: toCallMinutes(data.call_minutes),
    passMark: toPassMark(data.pass_mark),
  };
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
  protected: boolean;
  max_attempts: number | null;
};

function toAssignment(a: AssignmentRow): Assignment {
  return {
    id: a.id,
    personaId: a.persona_id,
    employeeId: a.employee_id,
    dueOn: a.due_on,
    completedAt: a.completed_at,
    locked: a.protected === true,
    maxAttempts: a.max_attempts ?? null,
  };
}

/** Admins: every assignment in the company (optionally for one persona). */
export async function listAssignments(user: CurrentUser, personaId?: string): Promise<Assignment[]> {
  let query = clientAs(user)
    .from("assignments")
    .select("id, persona_id, employee_id, due_on, completed_at, protected, max_attempts")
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
    .select(`id, persona_id, employee_id, due_on, completed_at, protected, max_attempts, personas(${SUMMARY_COLUMNS})`)
    .eq("employee_id", user.id)
    .order("due_on", { ascending: true, nullsFirst: false });
  if (error) throw new Error(`Could not load your assignments: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((a) => {
    const p = (Array.isArray(a.personas) ? a.personas[0] : a.personas) as PersonaRow | null;
    return { ...toAssignment(a), persona: p ? toSummary(p) : null };
  });
}

// ---------------------------------------------------------------------------
// Practice (Phase 3). Read as the user: row level security returns a session, its
// transcript and its scorecard only to the employee who practised and their company's
// admins. Writes happen on the server only (see practice-actions.ts and the turn route).
// ---------------------------------------------------------------------------

export type PracticeSession = {
  id: string;
  companyId: string;
  personaId: string;
  employeeId: string;
  mode: "text" | "voice";
  status: SessionStatus;
  replies: number;
  startedAt: string;
  endedAt: string | null;
  relayStartedAt: string | null; // voice: when the call connected
  voiceSeconds: number | null; // voice: recorded by the relay when the call ends
  callCapSeconds: number | null; // voice: this call's limit, set when it connects
};

export type SessionSummary = PracticeSession & {
  overallPct: number | null;
  personaTitle: string | null;
};

const SESSION_COLUMNS =
  "id, company_id, persona_id, employee_id, mode, status, replies, started_at, ended_at, relay_started_at, voice_seconds, call_cap_seconds";

type SessionRow = {
  id: string;
  company_id: string;
  persona_id: string;
  employee_id: string;
  mode: string;
  status: string;
  replies: number;
  started_at: string;
  ended_at: string | null;
  relay_started_at: string | null;
  voice_seconds: number | null;
  call_cap_seconds: number | null;
};

function toSession(s: SessionRow): PracticeSession {
  return {
    id: s.id,
    companyId: s.company_id,
    personaId: s.persona_id,
    employeeId: s.employee_id,
    mode: s.mode as PracticeSession["mode"],
    status: s.status as SessionStatus,
    replies: s.replies,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    relayStartedAt: s.relay_started_at,
    voiceSeconds: s.voice_seconds,
    callCapSeconds: s.call_cap_seconds,
  };
}

/** One practice session, or null if it doesn't exist or this user may not see it. */
export async function getPracticeSession(user: CurrentUser, id: string): Promise<PracticeSession | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await clientAs(user)
    .from("practice_sessions")
    .select(SESSION_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the session: ${error.code ?? ""} ${error.message}`);
  return data ? toSession(data) : null;
}

/** A session's transcript, in order. */
export async function listMessages(user: CurrentUser, sessionId: string): Promise<ChatMessage[]> {
  const { data, error } = await clientAs(user)
    .from("messages")
    .select("seq, speaker, text")
    .eq("session_id", sessionId)
    .order("seq", { ascending: true });
  if (error) throw new Error(`Could not load the transcript: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((m) => ({ seq: m.seq, speaker: m.speaker as ChatMessage["speaker"], text: m.text }));
}

/** A session's scorecard, or null if it hasn't been scored. */
export async function getScorecard(user: CurrentUser, sessionId: string): Promise<Scorecard | null> {
  const { data, error } = await clientAs(user)
    .from("scorecards")
    .select("overall_pct, criteria, summary, tips, compliance, created_at")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the scorecard: ${error.code ?? ""} ${error.message}`);
  if (!data) return null;
  const results = toResults(data.compliance);
  const reviews = results ? await listComplianceReviews(user, [sessionId]) : [];
  // Clean the text on the way out too, so scorecards saved before the clean-up on save
  // (Dec 13, 2026) also read properly.
  const criteria = (Array.isArray(data.criteria) ? data.criteria : []) as CriterionScore[];
  return {
    overallPct: data.overall_pct,
    criteria: criteria.map((c) => ({ ...c, feedback: cleanText(c.feedback ?? "") })),
    summary: cleanText(data.summary),
    tips: (Array.isArray(data.tips) && data.tips.length ? (data.tips as string[]) : splitLeakedTips(data.summary ?? "").tips)
      .map(cleanText),
    compliance: results ? applyReviews(results, reviews.filter((r) => r.sessionId === sessionId)) : null,
    createdAt: data.created_at,
  };
}

/** Admin corrections of compliance verdicts. RLS: the session's employee and company admins. */
export async function listComplianceReviews(
  user: CurrentUser,
  sessionIds: string[],
): Promise<(ComplianceReview & { sessionId: string })[]> {
  if (sessionIds.length === 0) return [];
  const { data, error } = await clientAs(user)
    .from("compliance_reviews")
    .select("session_id, rule_index, verdict, reason, reviewed_at")
    .in("session_id", sessionIds)
    .order("reviewed_at");
  if (error) throw new Error(`Could not load compliance corrections: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((r) => ({
    sessionId: r.session_id,
    ruleIndex: r.rule_index,
    verdict: r.verdict === "followed" ? "followed" : "not_followed",
    reason: r.reason,
    reviewedAt: r.reviewed_at,
  }));
}

/**
 * Practice sessions, newest first, with their overall score. Employees get only their own;
 * admins get the company's. Filter by persona or employee, and cap how many come back.
 */
export async function listSessions(
  user: CurrentUser,
  filter: { personaId?: string; employeeId?: string; status?: "active"; mode?: "text" | "voice"; limit?: number } = {},
): Promise<SessionSummary[]> {
  let query = clientAs(user)
    .from("practice_sessions")
    .select(`${SESSION_COLUMNS}, scorecards(overall_pct), personas(title)`)
    .neq("status", "empty") // nothing was said: not an attempt
    .order("started_at", { ascending: false })
    .limit(filter.limit ?? 200);
  if (filter.personaId) query = query.eq("persona_id", filter.personaId);
  if (filter.employeeId) query = query.eq("employee_id", filter.employeeId);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.mode) query = query.eq("mode", filter.mode);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load practice sessions: ${error.code ?? ""} ${error.message}`);
  return (data ?? []).map((s) => {
    const card = (Array.isArray(s.scorecards) ? s.scorecards[0] : s.scorecards) as { overall_pct: number } | null;
    const persona = (Array.isArray(s.personas) ? s.personas[0] : s.personas) as { title: string } | null;
    return { ...toSession(s), overallPct: card?.overall_pct ?? null, personaTitle: persona?.title ?? null };
  });
}
