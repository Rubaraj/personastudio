// The admin team report: filters, statuses, totals, tables, the skills grid and CSV files.
// Pure functions over data the admin may already read (row level security limits it to their
// company); no database or server code here, so it's tested directly (scripts/report-rules.mjs).
import {
  STATUS_TEXT,
  VERDICT_LABEL,
  complianceStatus,
  type ComplianceShown,
  type ComplianceStatus,
} from "./compliance.ts";

export type ReportPerson = { id: string; name: string; email: string };
export type ReportScenario = {
  id: string;
  title: string;
  personaName: string;
  archived: boolean;
  rubric: string[];
  /** The persona's own pass mark (%). */
  passMark: number;
};
export type ReportAssignment = { personaId: string; employeeId: string; dueOn: string | null };
export type ReportCriterion = { name: string; score: number; evidence: string[]; feedback: string };
export type ReportAttempt = {
  sessionId: string;
  personaId: string;
  employeeId: string;
  mode: "text" | "voice";
  startedAt: string;
  endedAt: string | null;
  voiceSeconds: number | null;
  overallPct: number;
  criteria: ReportCriterion[];
  /** Compliance results after admin corrections; null when the persona had no rules. */
  compliance: ComplianceShown[] | null;
};
export type ReportData = {
  people: ReportPerson[];
  scenarios: ReportScenario[];
  assignments: ReportAssignment[];
  /** Every scored attempt the report may look at (all time; the filters narrow it). */
  attempts: ReportAttempt[];
};

/**
 * The people a report covers: every employee, plus any admin who has practised or been
 * assigned something (admins often try their own personas, and can be assigned too).
 */
export function reportPeople(
  members: { user_id: string; display_name: string | null; email: string; role: string }[],
  attempts: { employeeId: string }[],
  assignments: { employeeId: string }[],
): ReportPerson[] {
  const involved = new Set([...attempts.map((a) => a.employeeId), ...assignments.map((a) => a.employeeId)]);
  return members
    .filter((m) => m.role === "employee" || involved.has(m.user_id))
    .map((m) => ({ id: m.user_id, name: m.display_name || m.email || "Unnamed", email: m.email }));
}

// -- filters ---------------------------------------------------------------------------

export const PERIODS = ["7d", "30d", "90d", "all", "custom"] as const;
export type Period = (typeof PERIODS)[number];
export const VIEWS = ["people", "scenarios", "skills", "attempts"] as const;
export type View = (typeof VIEWS)[number];
export type ModeFilter = "all" | "text" | "voice";
/** Only attempts whose compliance failed, or needs review. */
export type ComplianceFilter = "all" | "fail" | "review";

export type ReportFilters = {
  period: Period;
  from: string | null; // YYYY-MM-DD (custom period)
  to: string | null;
  scenarios: string[]; // empty: all
  people: string[]; // empty: all
  mode: ModeFilter;
  assignedOnly: boolean;
  /** Overrides every scenario's own pass mark (50-100); null: each scenario uses its own. */
  passMark: number | null;
  compliance: ComplianceFilter;
  view: View;
  skillsScenario: string | null;
};

/** The pass mark a scenario is judged by: the report's override, else its own. */
export const markFor = (f: ReportFilters, s: ReportScenario) => f.passMark ?? s.passMark;

/** The pass mark in words, for the report's subtitle. */
export const passMarkLabel = (f: ReportFilters) =>
  f.passMark === null ? "each scenario's pass mark" : `pass mark ${f.passMark}% for every scenario`;
const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date written YYYY-MM-DD ("2026-02-30" and "2026-99-99" aren't). */
export function isCalendarDate(value: string | null | undefined): value is string {
  if (!value || !DATE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
const ID = /^[A-Za-z0-9_-]{1,128}$/;

type Params = Record<string, string | string[] | undefined>;

function one(p: Params, key: string) {
  const v = p[key];
  return Array.isArray(v) ? v[0] : v;
}

function many(p: Params, key: string) {
  const v = p[key];
  const list = (Array.isArray(v) ? v : v ? [v] : []).flatMap((s) => s.split(","));
  return [...new Set(list.map((s) => s.trim()).filter((s) => ID.test(s)))].slice(0, 200);
}

/** Report filters from the page address (anything unexpected falls back to the default). */
export function parseFilters(p: Params): ReportFilters {
  const period = PERIODS.find((x) => x === one(p, "period")) ?? "30d";
  const from = one(p, "from");
  const to = one(p, "to");
  const mode = one(p, "mode");
  const pass = Number(one(p, "pass"));
  const view = VIEWS.find((x) => x === one(p, "view")) ?? "people";
  const skills = one(p, "skills");
  const compliance = one(p, "compliance");
  return {
    period,
    from: isCalendarDate(from) ? from : null,
    to: isCalendarDate(to) ? to : null,
    scenarios: many(p, "scenario"),
    people: many(p, "person"),
    mode: mode === "text" || mode === "voice" ? mode : "all",
    assignedOnly: one(p, "assigned") === "1",
    passMark: one(p, "pass") && Number.isFinite(pass) && pass >= 50 && pass <= 100 ? Math.round(pass) : null,
    compliance: compliance === "fail" || compliance === "review" ? compliance : "all",
    view,
    skillsScenario: skills && ID.test(skills) ? skills : null,
  };
}

/**
 * Whether two address queries hold the same values, in any order. The hosting may hand the
 * page its query in another order (Amplify does), so the order alone must never count as a
 * difference: redirecting to "tidy" it would redirect to the same page forever.
 */
export function sameQuery(a: string, b: string) {
  const pairs = (q: string) => [...new URLSearchParams(q)].map(([k, v]) => `${k}=${v}`).sort();
  return JSON.stringify(pairs(a)) === JSON.stringify(pairs(b));
}

/** The address query for a set of filters (defaults left out), e.g. "period=7d&pass=80". */
export function filtersToQuery(f: ReportFilters, changes: Partial<ReportFilters> = {}) {
  const g = { ...f, ...changes };
  const q = new URLSearchParams();
  if (g.period !== "30d") q.set("period", g.period);
  if (g.period === "custom" && g.from) q.set("from", g.from);
  if (g.period === "custom" && g.to) q.set("to", g.to);
  if (g.scenarios.length) q.set("scenario", g.scenarios.join(","));
  if (g.people.length) q.set("person", g.people.join(","));
  if (g.mode !== "all") q.set("mode", g.mode);
  if (g.assignedOnly) q.set("assigned", "1");
  if (g.passMark !== null) q.set("pass", String(g.passMark));
  if (g.compliance !== "all") q.set("compliance", g.compliance);
  if (g.view !== "people") q.set("view", g.view);
  if (g.skillsScenario) q.set("skills", g.skillsScenario);
  return q.toString();
}

/** The period as times (milliseconds, UTC): attempts started in [start, end). Null: no limit. */
export function periodRange(f: ReportFilters, now: Date): { start: number | null; end: number | null } {
  const t = now.getTime();
  if (f.period === "7d") return { start: t - 7 * DAY, end: null };
  if (f.period === "30d") return { start: t - 30 * DAY, end: null };
  if (f.period === "90d") return { start: t - 90 * DAY, end: null };
  if (f.period === "custom") {
    return {
      start: f.from ? Date.parse(`${f.from}T00:00:00Z`) : null,
      end: f.to ? Date.parse(`${f.to}T00:00:00Z`) + DAY : null,
    };
  }
  return { start: null, end: null };
}

export function periodLabel(f: ReportFilters) {
  if (f.period === "7d") return "Last 7 days";
  if (f.period === "30d") return "Last 30 days";
  if (f.period === "90d") return "Last 90 days";
  if (f.period === "all") return "All time";
  if (f.from && f.to) return `${f.from} to ${f.to}`;
  if (f.from) return `From ${f.from}`;
  if (f.to) return `Until ${f.to}`;
  return "All time";
}

// -- the report --------------------------------------------------------------------------

/** "closed": an assignment on an archived scenario, not passed. Employees can't open it any
 * more, so it isn't open work: it counts as neither assigned nor overdue. */
export type Status = "not_started" | "practising" | "passed" | "passed_late" | "overdue" | "closed";
export const STATUS_LABEL: Record<Status, string> = {
  not_started: "Not started",
  practising: "Practising",
  passed: "Passed",
  passed_late: "Passed late",
  overdue: "Overdue",
  closed: "Closed (archived)",
};

/** One person and one scenario: their assignment (if any) and how they've done. */
export type Pair = {
  person: ReportPerson;
  scenario: ReportScenario;
  assigned: boolean;
  dueOn: string | null;
  status: Status;
  firstPassedOn: string | null; // all time
  lastPractised: string | null; // all time
  attempts: number; // in the period
  firstPct: number | null;
  bestPct: number | null;
  latestPct: number | null;
  averagePct: number | null;
  voiceMinutes: number;
  compliance: ComplianceCounts; // in the period
};

/** Attempts with compliance rules in the period, by result. */
export type ComplianceCounts = { checked: number; passed: number; failed: number; review: number };

export type PersonRow = {
  person: ReportPerson;
  sessions: number;
  lastPractised: string | null; // all time
  everPractised: boolean;
  bestPct: number | null;
  latestPct: number | null;
  averagePct: number | null;
  assigned: number;
  passed: number;
  overdue: number;
  voiceMinutes: number;
  compliance: ComplianceCounts;
  compliancePassRate: number | null; // passed / checked, 0-100; null with no rules
};

export type ScenarioRow = {
  scenario: ReportScenario;
  assigned: number;
  assignedPassed: number;
  attempted: number; // people with an attempt in the period
  reachedPassMark: number; // of those, people whose best in the period reached the pass mark
  passRate: number | null; // reachedPassMark / attempted, 0-100
  firstPct: number | null; // average of each person's first attempt in the period
  bestPct: number | null; // average of each person's best
  averagePct: number | null; // average of all attempts
  sessions: number;
  compliance: ComplianceCounts;
  compliancePassRate: number | null;
};

export type Tiles = {
  teamSize: number;
  practised: number; // people with an attempt in the period
  sessions: number;
  averagePct: number | null;
  voiceMinutes: number;
  assignmentsPassed: number;
  assignmentsTotal: number;
  overdue: number;
  compliance: ComplianceCounts;
};

export type Report = {
  filters: ReportFilters;
  tiles: Tiles;
  people: PersonRow[];
  scenarios: ScenarioRow[];
  pairs: Pair[];
  /** The attempts in the filters, newest first. */
  attempts: ReportAttempt[];
};

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const byStart = (a: ReportAttempt, b: ReportAttempt) => a.startedAt.localeCompare(b.startedAt);
const minutes = (a: ReportAttempt) => (a.mode === "voice" && a.voiceSeconds ? a.voiceSeconds / 60 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** An attempt's compliance result: pass, fail, needs review, or null (no rules). */
export const attemptCompliance = (a: ReportAttempt): ComplianceStatus | null => complianceStatus(a.compliance);

export function complianceCounts(attempts: ReportAttempt[]): ComplianceCounts {
  const statuses = attempts.map(attemptCompliance).filter((s): s is ComplianceStatus => s !== null);
  return {
    checked: statuses.length,
    passed: statuses.filter((s) => s === "pass").length,
    failed: statuses.filter((s) => s === "fail").length,
    review: statuses.filter((s) => s === "review").length,
  };
}

const passRate = (c: ComplianceCounts) => (c.checked ? Math.round((c.passed / c.checked) * 100) : null);

/** Whether a date-only due date (YYYY-MM-DD, end of that day UTC) is before a time. */
function afterDue(dueOn: string, time: number) {
  return time >= Date.parse(`${dueOn}T00:00:00Z`) + DAY;
}

/** An assignment's status from all of its attempts (oldest first). */
export function statusFor(
  allAttempts: ReportAttempt[],
  dueOn: string | null,
  passMark: number,
  now: Date,
): { status: Status; firstPassedOn: string | null } {
  const passing = allAttempts.find((a) => a.overallPct >= passMark);
  if (passing) {
    const late = dueOn !== null && afterDue(dueOn, Date.parse(passing.startedAt));
    return { status: late ? "passed_late" : "passed", firstPassedOn: passing.startedAt };
  }
  if (dueOn !== null && afterDue(dueOn, now.getTime())) return { status: "overdue", firstPassedOn: null };
  return { status: allAttempts.length ? "practising" : "not_started", firstPassedOn: null };
}

export function buildReport(data: ReportData, filters: ReportFilters, now: Date): Report {
  const { start, end } = periodRange(filters, now);
  const peopleIn = filters.people.length ? data.people.filter((p) => filters.people.includes(p.id)) : data.people;
  const scenariosIn = filters.scenarios.length
    ? data.scenarios.filter((s) => filters.scenarios.includes(s.id))
    : data.scenarios;
  const personIds = new Set(peopleIn.map((p) => p.id));
  const scenarioIds = new Set(scenariosIn.map((s) => s.id));
  const assignment = new Map(data.assignments.map((a) => [`${a.employeeId}|${a.personaId}`, a]));
  const key = (employeeId: string, personaId: string) => `${employeeId}|${personaId}`;

  // All of each pair's attempts (any time, any mode): an assignment passed earlier stays passed.
  const allByPair = new Map<string, ReportAttempt[]>();
  for (const a of [...data.attempts].sort(byStart)) {
    if (!personIds.has(a.employeeId) || !scenarioIds.has(a.personaId)) continue;
    const k = key(a.employeeId, a.personaId);
    allByPair.set(k, [...(allByPair.get(k) ?? []), a]);
  }

  const inFilters = (a: ReportAttempt) => {
    const t = Date.parse(a.startedAt);
    if (start !== null && t < start) return false;
    if (end !== null && t >= end) return false;
    if (filters.mode !== "all" && a.mode !== filters.mode) return false;
    if (filters.assignedOnly && !assignment.has(key(a.employeeId, a.personaId))) return false;
    if (filters.compliance !== "all" && attemptCompliance(a) !== filters.compliance) return false;
    return personIds.has(a.employeeId) && scenarioIds.has(a.personaId);
  };
  const attempts = data.attempts.filter(inFilters).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const periodByPair = new Map<string, ReportAttempt[]>();
  for (const a of [...attempts].reverse()) {
    const k = key(a.employeeId, a.personaId);
    periodByPair.set(k, [...(periodByPair.get(k) ?? []), a]);
  }

  // Pairs: every assignment in the filters, plus unassigned practice in the period.
  const pairs: Pair[] = [];
  for (const person of peopleIn) {
    for (const scenario of scenariosIn) {
      const k = key(person.id, scenario.id);
      const a = assignment.get(k);
      const inPeriod = periodByPair.get(k) ?? [];
      if (!a && (filters.assignedOnly || inPeriod.length === 0)) continue;
      const all = allByPair.get(k) ?? [];
      const judged = statusFor(all, a?.dueOn ?? null, markFor(filters, scenario), now);
      const passedYet = judged.status === "passed" || judged.status === "passed_late";
      const { status, firstPassedOn } = a && scenario.archived && !passedYet ? { ...judged, status: "closed" as const } : judged;
      const pcts = inPeriod.map((x) => x.overallPct);
      pairs.push({
        person,
        scenario,
        assigned: Boolean(a),
        dueOn: a?.dueOn ?? null,
        status,
        firstPassedOn,
        lastPractised: all.at(-1)?.startedAt ?? null,
        attempts: inPeriod.length,
        firstPct: pcts[0] ?? null,
        bestPct: pcts.length ? Math.max(...pcts) : null,
        latestPct: pcts.at(-1) ?? null,
        averagePct: avg(pcts),
        voiceMinutes: round1(inPeriod.reduce((n, x) => n + minutes(x), 0)),
        compliance: complianceCounts(inPeriod),
      });
    }
  }

  const passedStatus = (s: Status) => s === "passed" || s === "passed_late";
  // Assignments that still count: not closed by archiving the scenario.
  const counts = (p: Pair) => p.assigned && p.status !== "closed";

  const people: PersonRow[] = peopleIn.map((person) => {
    const mine = attempts.filter((a) => a.employeeId === person.id);
    const ever = data.attempts.filter((a) => a.employeeId === person.id && scenarioIds.has(a.personaId)).sort(byStart);
    const assignedPairs = pairs.filter((p) => p.person.id === person.id && counts(p));
    const pcts = [...mine].reverse().map((a) => a.overallPct);
    const compliance = complianceCounts(mine);
    return {
      person,
      sessions: mine.length,
      lastPractised: ever.at(-1)?.startedAt ?? null,
      everPractised: ever.length > 0,
      bestPct: pcts.length ? Math.max(...pcts) : null,
      latestPct: pcts.at(-1) ?? null,
      averagePct: avg(pcts),
      assigned: assignedPairs.length,
      passed: assignedPairs.filter((p) => passedStatus(p.status)).length,
      overdue: assignedPairs.filter((p) => p.status === "overdue").length,
      voiceMinutes: round1(mine.reduce((n, a) => n + minutes(a), 0)),
      compliance,
      compliancePassRate: passRate(compliance),
    };
  });
  // Who to chase first: never practised, then most overdue, then by name.
  people.sort(
    (a, b) =>
      Number(a.everPractised) - Number(b.everPractised) ||
      b.overdue - a.overdue ||
      a.person.name.localeCompare(b.person.name),
  );

  const scenarios: ScenarioRow[] = scenariosIn.map((scenario) => {
    const mine = pairs.filter((p) => p.scenario.id === scenario.id);
    const tried = mine.filter((p) => p.attempts > 0);
    const reached = tried.filter((p) => (p.bestPct ?? 0) >= markFor(filters, scenario)).length;
    const theirs = attempts.filter((a) => a.personaId === scenario.id);
    const all = theirs.map((a) => a.overallPct);
    const compliance = complianceCounts(theirs);
    return {
      scenario,
      assigned: mine.filter(counts).length,
      assignedPassed: mine.filter((p) => counts(p) && passedStatus(p.status)).length,
      attempted: tried.length,
      reachedPassMark: reached,
      passRate: tried.length ? Math.round((reached / tried.length) * 100) : null,
      firstPct: avg(tried.map((p) => p.firstPct ?? 0)),
      bestPct: avg(tried.map((p) => p.bestPct ?? 0)),
      averagePct: avg(all),
      sessions: all.length,
      compliance,
      compliancePassRate: passRate(compliance),
    };
  });
  scenarios.sort((a, b) => b.sessions - a.sessions || a.scenario.title.localeCompare(b.scenario.title));

  const assignedPairs = pairs.filter(counts);
  const tiles: Tiles = {
    teamSize: peopleIn.length,
    practised: new Set(attempts.map((a) => a.employeeId)).size,
    sessions: attempts.length,
    averagePct: avg(attempts.map((a) => a.overallPct)),
    voiceMinutes: round1(attempts.reduce((n, a) => n + minutes(a), 0)),
    assignmentsPassed: assignedPairs.filter((p) => passedStatus(p.status)).length,
    assignmentsTotal: assignedPairs.length,
    overdue: assignedPairs.filter((p) => p.status === "overdue").length,
    compliance: complianceCounts(attempts),
  };

  return { filters, tiles, people, scenarios, pairs, attempts };
}

// -- skills ------------------------------------------------------------------------------

export type SkillsGrid = {
  scenario: ReportScenario;
  skills: string[];
  rows: { person: ReportPerson; attempts: number; cells: (number | null)[] }[];
};

/** People x rubric skills for one scenario: each person's average score (1-5) per skill. */
export function skillsGrid(report: Report, scenario: ReportScenario): SkillsGrid {
  const attempts = report.attempts.filter((a) => a.personaId === scenario.id);
  // The current rubric first, then any older skill names still found in scorecards.
  const skills = [...new Set(scenario.rubric)];
  for (const a of attempts) for (const c of a.criteria) if (!skills.includes(c.name)) skills.push(c.name);
  const people = report.people.map((r) => r.person).filter((p) => attempts.some((a) => a.employeeId === p.id));
  const rows = people.map((person) => {
    const mine = attempts.filter((a) => a.employeeId === person.id);
    const cells = skills.map((skill) => {
      const scores = mine.flatMap((a) => a.criteria.filter((c) => c.name === skill).map((c) => c.score));
      return scores.length ? round1(scores.reduce((x, y) => x + y, 0) / scores.length) : null;
    });
    return { person, attempts: mine.length, cells };
  });
  return { scenario, skills, rows };
}

/** The scenario the skills grid shows: the one picked, else the one with the most practice. */
export function gridScenario(report: Report): ReportScenario | null {
  const picked = report.scenarios.find((s) => s.scenario.id === report.filters.skillsScenario);
  return (picked ?? report.scenarios.find((s) => s.sessions > 0) ?? report.scenarios[0])?.scenario ?? null;
}

export type WeakSkill = { scenario: ReportScenario; skill: string; average: number; count: number };

/** A person's weakest skills in the period: the lowest average scores (ties: more evidence first). */
export function weakestSkills(report: Report, personId: string, limit = 3): WeakSkill[] {
  const scenarios = new Map(report.scenarios.map((s) => [s.scenario.id, s.scenario]));
  const totals = new Map<string, { scenario: ReportScenario; skill: string; sum: number; count: number }>();
  for (const a of report.attempts) {
    const scenario = scenarios.get(a.personaId);
    if (a.employeeId !== personId || !scenario) continue;
    for (const c of a.criteria) {
      const k = `${a.personaId}|${c.name}`;
      const t = totals.get(k) ?? { scenario, skill: c.name, sum: 0, count: 0 };
      t.sum += c.score;
      t.count += 1;
      totals.set(k, t);
    }
  }
  return [...totals.values()]
    .map((t) => ({ scenario: t.scenario, skill: t.skill, average: round1(t.sum / t.count), count: t.count }))
    .sort((a, b) => a.average - b.average || b.count - a.count || a.skill.localeCompare(b.skill))
    .slice(0, limit);
}

export type MissedRule = { scenario: ReportScenario; rule: string; missed: number; checked: number };

/** A person's most-missed compliance rules in the period (after admin corrections). */
export function missedRules(report: Report, personId: string, limit = 3): MissedRule[] {
  const scenarios = new Map(report.scenarios.map((s) => [s.scenario.id, s.scenario]));
  const totals = new Map<string, MissedRule>();
  for (const a of report.attempts) {
    const scenario = scenarios.get(a.personaId);
    if (a.employeeId !== personId || !scenario || !a.compliance) continue;
    for (const r of a.compliance) {
      const k = `${a.personaId}|${r.text}`;
      const t = totals.get(k) ?? { scenario, rule: r.text, missed: 0, checked: 0 };
      t.checked += 1;
      if (r.verdict === "not_followed") t.missed += 1;
      totals.set(k, t);
    }
  }
  return [...totals.values()]
    .filter((t) => t.missed > 0)
    .sort((a, b) => b.missed - a.missed || b.missed / b.checked - a.missed / a.checked || a.rule.localeCompare(b.rule))
    .slice(0, limit);
}

// -- CSV ---------------------------------------------------------------------------------

type Cell = string | number | null | undefined;

/** One CSV cell: quoted when needed; text that a spreadsheet would run as a formula is defused. */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = v;
  if (/^[=+\-@\t\r\n]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A whole CSV file: UTF-8 byte order mark (so Excel reads names right), CRLF line ends. */
export function toCsv(rows: Cell[][]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");
const stamp = (iso: string | null) => (iso ? iso.slice(0, 16).replace("T", " ") + " UTC" : "");

export function peopleCsv(report: Report): string {
  const f = report.filters;
  const rows: Cell[][] = [
    [
      "Employee", "Email", "Scenario", "Assigned", "Due date", "Status", "Attempts", "First %", "Best %",
      "Latest %", "Average %", "First passed on", "Last practised", "Voice minutes", "Compliance passed",
      "Compliance failed", "Compliance needs review", "Pass mark %", "Period",
    ],
  ];
  const sorted = [...report.pairs].sort(
    (a, b) => a.person.name.localeCompare(b.person.name) || a.scenario.title.localeCompare(b.scenario.title),
  );
  for (const p of sorted) {
    rows.push([
      p.person.name, p.person.email, p.scenario.title, p.assigned ? "Yes" : "No", p.dueOn ?? "",
      STATUS_LABEL[p.status], p.attempts, p.firstPct, p.bestPct, p.latestPct, p.averagePct,
      day(p.firstPassedOn), day(p.lastPractised), p.voiceMinutes,
      ...(p.compliance.checked ? [p.compliance.passed, p.compliance.failed, p.compliance.review] : [null, null, null]),
      markFor(f, p.scenario), periodLabel(f),
    ]);
  }
  // People with nothing assigned and no practice still appear, so the file shows the whole team.
  for (const r of report.people) {
    if (report.pairs.some((p) => p.person.id === r.person.id)) continue;
    rows.push([r.person.name, r.person.email, "", "No", "", "No practice", 0, null, null, null, null, "", day(r.lastPractised), 0, null, null, null, f.passMark ?? "", periodLabel(f)]);
  }
  return toCsv(rows);
}

/** Whether an attempt reached its scenario's pass mark (or the report's override). */
export function reachedMark(f: ReportFilters, scenario: ReportScenario | undefined, a: ReportAttempt) {
  const mark = scenario ? markFor(f, scenario) : f.passMark;
  return mark !== null && a.overallPct >= mark;
}

export function attemptsCsv(report: Report, origin: string): string {
  const rows: Cell[][] = [
    [
      "Started", "Employee", "Email", "Scenario", "Mode", "Minutes", "Overall %", "Reached pass mark", "Skill",
      "Skill score (1-5)", "Evidence (employee's words)", "Feedback", "Compliance", "Rule", "Rule type",
      "Rule result", "Rule evidence (employee's words)", "Corrected by admin (reason)", "Scorecard",
    ],
  ];
  const people = new Map(report.people.map((r) => [r.person.id, r.person]));
  const scenarios = new Map(report.scenarios.map((s) => [s.scenario.id, s.scenario]));
  for (const a of report.attempts) {
    const person = people.get(a.employeeId);
    const scenario = scenarios.get(a.personaId);
    const mins =
      a.mode === "voice"
        ? a.voiceSeconds !== null ? round1(a.voiceSeconds / 60) : null
        : a.endedAt ? round1((Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 60_000) : null;
    const base: Cell[] = [
      stamp(a.startedAt), person?.name ?? "Former member", person?.email ?? "", scenario?.title ?? "",
      a.mode === "voice" ? "Voice" : "Text", mins, a.overallPct, reachedMark(report.filters, scenario, a) ? "Yes" : "No",
    ];
    const link = `${origin}/app/practice/${a.sessionId}`;
    const status = attemptCompliance(a);
    const result = status ? STATUS_TEXT[status] : "";
    // One row per skill, then one per compliance rule (skill columns empty on rule rows).
    const criteria = a.criteria.length ? a.criteria : [null];
    for (const c of criteria) {
      rows.push([
        ...base, c?.name ?? "", c?.score ?? null, c ? c.evidence.join(" | ") : "", c?.feedback ?? "", result,
        "", "", "", "", "", link,
      ]);
    }
    for (const r of a.compliance ?? []) {
      rows.push([
        ...base, "", null, "", "", result, r.text, r.kind === "must_say" ? "Must say" : "Must not say",
        VERDICT_LABEL[r.verdict], r.quote ?? "", r.correction?.reason ?? "", link,
      ]);
    }
  }
  return toCsv(rows);
}

/** "northwind-support-people-2026-12-17.csv" */
export function csvFileName(company: string, kind: "people" | "attempts", now: Date) {
  const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "team";
  return `${slug}-${kind}-${now.toISOString().slice(0, 10)}.csv`;
}
