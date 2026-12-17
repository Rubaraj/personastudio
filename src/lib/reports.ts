import "server-only";
import { redirect } from "next/navigation";
import { clientAs, readCurrentUser, type CurrentUser } from "./backend";
import { getMembership, requireUser, type Membership } from "./data";
import { toDraft } from "./personas";
import { applyReviews, toResults, type ComplianceReview } from "./compliance";
import {
  attemptsCsv,
  buildReport,
  csvFileName,
  parseFilters,
  peopleCsv,
  type ReportAttempt,
  type ReportCriterion,
  type ReportData,
} from "./report-core";

/** How many scored attempts one report reads at most (newest first). */
export const ATTEMPT_CAP = 5000;

/** The signed-in admin and their company, or a redirect (sign-in page, or the dashboard). */
export async function requireReportAdmin(): Promise<{ user: CurrentUser; membership: Membership }> {
  const user = await requireUser();
  const membership = await getMembership(user);
  if (membership?.role !== "admin") redirect("/app");
  return { user, membership };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function toCriteria(raw: unknown): ReportCriterion[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c) => {
    if (!c || typeof c !== "object") return [];
    const r = c as Record<string, unknown>;
    const score = Number(r.score);
    const name = text(r.name, 120);
    if (!name || !Number.isFinite(score)) return [];
    return [{
      name,
      score: Math.min(5, Math.max(1, Math.round(score))),
      evidence: Array.isArray(r.evidence) ? r.evidence.map((e) => text(e, 400)).filter(Boolean).slice(0, 5) : [],
      feedback: text(r.feedback, 800),
    }];
  });
}

/**
 * Everything the team report needs, read as the admin: row level security returns only their
 * company's members, personas, assignments, sessions and scorecards.
 */
export async function loadReportData(user: CurrentUser): Promise<ReportData & { capped: boolean }> {
  const db = clientAs(user);
  const [members, personas, assignments, sessions, reviews] = await Promise.all([
    db.from("members").select("user_id, display_name, email, role").order("display_name", { ascending: true }),
    db.from("personas").select("id, title, persona_name, rubric, archived_at").order("title", { ascending: true }),
    db.from("assignments").select("persona_id, employee_id, due_on"),
    db
      .from("practice_sessions")
      .select("id, persona_id, employee_id, mode, started_at, ended_at, voice_seconds, scorecards(overall_pct, criteria, compliance)")
      .eq("status", "scored")
      .order("started_at", { ascending: false })
      .limit(ATTEMPT_CAP + 1),
    // Admin corrections of compliance verdicts (few; RLS limits them to this company).
    db.from("compliance_reviews").select("session_id, rule_index, verdict, reason, reviewed_at").order("reviewed_at"),
  ]);
  for (const [what, r] of [["members", members], ["personas", personas], ["assignments", assignments], ["sessions", sessions], ["corrections", reviews]] as const) {
    if (r.error) throw new Error(`Could not load the report (${what}): ${r.error.code ?? ""} ${r.error.message}`);
  }

  const reviewsBySession = new Map<string, ComplianceReview[]>();
  for (const r of reviews.data ?? []) {
    const list = reviewsBySession.get(r.session_id) ?? [];
    list.push({
      ruleIndex: r.rule_index,
      verdict: r.verdict === "followed" ? "followed" : "not_followed",
      reason: r.reason,
      reviewedAt: r.reviewed_at,
    });
    reviewsBySession.set(r.session_id, list);
  }

  const attempts: ReportAttempt[] = (sessions.data ?? []).slice(0, ATTEMPT_CAP).flatMap((s) => {
    const card = (Array.isArray(s.scorecards) ? s.scorecards[0] : s.scorecards) as
      | { overall_pct: number; criteria: unknown; compliance: unknown }
      | null;
    if (!card) return [];
    const results = toResults(card.compliance);
    return [{
      sessionId: s.id,
      personaId: s.persona_id,
      employeeId: s.employee_id,
      mode: s.mode === "voice" ? "voice" : "text",
      startedAt: s.started_at,
      endedAt: s.ended_at,
      voiceSeconds: s.voice_seconds,
      overallPct: card.overall_pct,
      criteria: toCriteria(card.criteria),
      compliance: results ? applyReviews(results, reviewsBySession.get(s.id) ?? []) : null,
    }];
  });

  // Employees, plus any admin who has practised (admins often try their own personas).
  const practised = new Set(attempts.map((a) => a.employeeId));
  const people = (members.data ?? [])
    .filter((m) => m.role === "employee" || practised.has(m.user_id))
    .map((m) => ({ id: m.user_id, name: m.display_name || m.email || "Unnamed", email: m.email }));

  return {
    people,
    scenarios: (personas.data ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      personaName: p.persona_name,
      archived: p.archived_at !== null,
      rubric: toDraft({ rubric: p.rubric }).rubric.map((c) => c.name),
    })),
    assignments: (assignments.data ?? []).map((a) => ({ personaId: a.persona_id, employeeId: a.employee_id, dueOn: a.due_on })),
    attempts,
    capped: (sessions.data ?? []).length > ATTEMPT_CAP,
  };
}

/**
 * GET /api/reports/<people|attempts>.csv?<the report's filters>: the report as a spreadsheet,
 * for the company's admins only (anyone else: 401 or 403, never data).
 */
export async function csvDownload(request: Request, kind: "people" | "attempts"): Promise<Response> {
  const user = await readCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const membership = await getMembership(user);
  if (membership?.role !== "admin") return Response.json({ error: "Only admins can download reports." }, { status: 403 });

  const url = new URL(request.url);
  const params: Record<string, string[]> = {};
  for (const [k, v] of url.searchParams) (params[k] ??= []).push(v);
  const now = new Date();
  const report = buildReport(await loadReportData(user), parseFilters(params), now);
  const body = kind === "people" ? peopleCsv(report) : attemptsCsv(report, url.origin);
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${csvFileName(membership.companyName, kind, now)}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
