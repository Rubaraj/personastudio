// Checks the admin team report's rules on hand-made data (no database, runs in CI):
// statuses and the pass mark, filters, the tables, the skills grid, weakest skills, CSV and
// compliance (pass rates, the filter, most-missed rules and admin corrections).
//   node scripts/report-rules.mjs
import {
  attemptsCsv,
  buildReport,
  csvCell,
  csvFileName,
  filtersToQuery,
  gridScenario,
  isCalendarDate,
  missedRules,
  parseFilters,
  peopleCsv,
  reportPeople,
  sameQuery,
  skillsGrid,
  statusFor,
  toCsv,
  weakestSkills,
} from "../src/lib/report-core.ts";
import { applyReviews } from "../src/lib/compliance.ts";
import { assignmentStatusText } from "../src/lib/personas.ts";

let failed = 0;
function check(name, ok, detail = "") {
  if (ok) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const NOW = new Date("2026-12-17T12:00:00Z");
const daysAgo = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const ana = { id: "u-ana", name: "Ana Lopez", email: "ana@example.com" };
const ben = { id: "u-ben", name: "Ben Ortiz", email: "ben@example.com" };
const cara = { id: "u-cara", name: "Cara Diaz", email: "cara@example.com" };
const dev = { id: "u-dev", name: "Dev Shah", email: "dev@example.com" };
const refund = { id: "p-refund", title: "Refund for a cracked laptop", personaName: "Emily", archived: false, rubric: ["Empathy", "Ownership", "Next steps"], passMark: 70 };
const renewal = { id: "p-renewal", title: "Renewal pushback", personaName: "Marcus", archived: false, rubric: ["Discovery", "Value"], passMark: 70 };

let n = 0;
function attempt(person, scenario, days, pct, scores, extra = {}) {
  n++;
  return {
    sessionId: `s${n}`,
    personaId: scenario.id,
    employeeId: person.id,
    mode: "text",
    startedAt: daysAgo(days),
    endedAt: new Date(Date.parse(daysAgo(days)) + 6 * 60_000).toISOString(),
    voiceSeconds: null,
    overallPct: pct,
    criteria: scenario.rubric.map((name, i) => ({ name, score: scores[i], evidence: [`said ${name}`], feedback: "ok" })),
    ...extra,
  };
}

const data = {
  people: [ana, ben, cara, dev],
  scenarios: [refund, renewal],
  assignments: [
    { personaId: refund.id, employeeId: ana.id, dueOn: "2026-12-20" }, // passes on time
    { personaId: refund.id, employeeId: ben.id, dueOn: "2026-12-01" }, // passes after the due date
    { personaId: refund.id, employeeId: cara.id, dueOn: "2026-12-10" }, // overdue
    { personaId: refund.id, employeeId: dev.id, dueOn: null }, // not started
    { personaId: renewal.id, employeeId: ana.id, dueOn: null }, // practising (below the pass mark)
  ],
  attempts: [
    attempt(ana, refund, 20, 60, [3, 3, 3]),
    attempt(ana, refund, 3, 85, [5, 4, 4]),
    attempt(ben, refund, 10, 75, [4, 4, 3]), // Dec 7: after the Dec 1 due date
    attempt(cara, refund, 40, 50, [2, 3, 2]), // outside the last 30 days
    attempt(ana, renewal, 5, 65, [2, 4], { mode: "voice", voiceSeconds: 300 }),
    attempt(ben, renewal, 2, 90, [5, 4]), // unassigned practice
  ],
};

// -- filters ---------------------------------------------------------------------------
{
  const f = parseFilters({});
  check("defaults: last 30 days, each scenario's own pass mark, by person", f.period === "30d" && f.passMark === null && f.view === "people");
  const g = parseFilters({ period: "custom", from: "2026-12-01", to: "bad", pass: "120", mode: "voice", scenario: "a,b", person: ["x", "<script>"] });
  check("bad values fall back", g.to === null && g.passMark === null && g.mode === "voice");
  check("lists split and cleaned", eq(g.scenarios, ["a", "b"]) && eq(g.people, ["x"]));
  check("query round trip", filtersToQuery(parseFilters({ period: "7d", pass: "80" })) === "period=7d&pass=80");
  // The page only redirects when the filters differ, never for the order alone: Amplify hands
  // the page "pass=80&period=7d", and redirecting to "period=7d&pass=80" looped forever.
  check("same query in another order", sameQuery("pass=80&period=7d", "period=7d&pass=80"));
  check("a different query", !sameQuery("pass=80&period=7d&mode=x", "period=7d&pass=80") && !sameQuery("scenario=a&scenario=b", "scenario=a%2Cb"));
  check("defaults leave an empty query", filtersToQuery(parseFilters({})) === "");
  // Issue #56: "2026-99-99" passed the YYYY-MM-DD shape test, then matched every date.
  check("real calendar dates only", isCalendarDate("2026-12-01") && isCalendarDate("2028-02-29")
    && !isCalendarDate("2026-99-99") && !isCalendarDate("2026-02-30") && !isCalendarDate("2027-02-29") && !isCalendarDate(""));
  const h = parseFilters({ period: "custom", from: "2026-99-99", to: "2026-02-30" });
  check("an impossible custom date is ignored", h.from === null && h.to === null);
}

// -- statuses ----------------------------------------------------------------------------
{
  const r = buildReport(data, parseFilters({}), NOW);
  const status = (p, s) => r.pairs.find((x) => x.person.id === p.id && x.scenario.id === s.id)?.status;
  check("passed on time", status(ana, refund) === "passed");
  check("passed after the due date", status(ben, refund) === "passed_late");
  check("overdue: due date gone, not passed", status(cara, refund) === "overdue");
  check("not started", status(dev, refund) === "not_started");
  check("practising: below the pass mark", status(ana, renewal) === "practising");
  check("unassigned practice listed", r.pairs.some((x) => x.person.id === ben.id && x.scenario.id === renewal.id && !x.assigned));

  const strict = buildReport(data, parseFilters({ pass: "90" }), NOW);
  const s2 = strict.pairs.find((x) => x.person.id === ana.id && x.scenario.id === refund.id).status;
  check("a higher pass mark flips a pass back to practising", s2 === "practising");

  const easy = buildReport(data, parseFilters({ pass: "50" }), NOW);
  const s3 = easy.pairs.find((x) => x.person.id === cara.id && x.scenario.id === refund.id).status;
  check("an attempt outside the period still counts for the assignment", s3 === "passed");

  const st = statusFor([], "2026-12-17", 70, NOW);
  check("due today is not overdue yet", st.status === "not_started");
}

// -- tables and tiles ----------------------------------------------------------------------
{
  const r = buildReport(data, parseFilters({}), NOW);
  const t = r.tiles;
  check("tiles: sessions in the period", t.sessions === 5, JSON.stringify(t));
  check("tiles: people who practised", t.practised === 2 && t.teamSize === 4);
  check("tiles: assignments passed of total", t.assignmentsPassed === 2 && t.assignmentsTotal === 5);
  check("tiles: overdue", t.overdue === 1);
  check("tiles: voice minutes", t.voiceMinutes === 5);
  check("never practised first", r.people[0].person.id === dev.id, r.people.map((p) => p.person.id).join());
  check("then the overdue person", r.people[1].person.id === cara.id);
  const anaRow = r.people.find((p) => p.person.id === ana.id);
  check("best, latest, average", anaRow.bestPct === 85 && anaRow.latestPct === 85 && anaRow.averagePct === 70, JSON.stringify(anaRow));
  const refundRow = r.scenarios.find((s) => s.scenario.id === refund.id);
  check("scenario row", refundRow.assigned === 4 && refundRow.assignedPassed === 2 && refundRow.attempted === 2 && refundRow.passRate === 100, JSON.stringify(refundRow));

  const voice = buildReport(data, parseFilters({ mode: "voice" }), NOW);
  check("mode filter", voice.attempts.length === 1 && voice.attempts[0].mode === "voice");
  const assigned = buildReport(data, parseFilters({ assigned: "1" }), NOW);
  check("assigned only drops unassigned practice", !assigned.attempts.some((a) => a.employeeId === ben.id && a.personaId === renewal.id));
  const custom = buildReport(data, parseFilters({ period: "custom", from: "2026-12-07", to: "2026-12-07" }), NOW);
  check("custom period includes its whole last day", custom.attempts.length === 1 && custom.attempts[0].employeeId === ben.id);
  const all = buildReport(data, parseFilters({ period: "all" }), NOW);
  check("all time", all.attempts.length === 6);
  const onePerson = buildReport(data, parseFilters({ person: ana.id }), NOW);
  check("people filter", onePerson.people.length === 1 && onePerson.attempts.every((a) => a.employeeId === ana.id));
}

// -- pass marks (issue #50) ---------------------------------------------------------------
{
  const status = (r, person, scenario) => r.pairs.find((x) => x.person.id === person.id && x.scenario.id === scenario.id)?.status;
  // Each scenario is judged by its own mark: Ana's 65% passes a renewal whose mark is 60.
  const own = { ...data, scenarios: [refund, { ...renewal, passMark: 60 }] };
  const r = buildReport(own, parseFilters({}), NOW);
  check("own mark: 65% passes a 60% scenario", status(r, ana, renewal) === "passed", status(r, ana, renewal));
  check("own mark: the other scenario keeps 70%", status(r, ana, refund) === "passed" && status(r, cara, refund) === "overdue");
  // The report's override applies to every scenario: Ana's 85% doesn't reach 90.
  const o = buildReport(own, parseFilters({ pass: "90" }), NOW);
  check("override: 90% for every scenario", status(o, ana, refund) === "practising" && status(o, ana, renewal) === "practising");
  check("override: an empty field means each scenario's own", parseFilters({ pass: "" }).passMark === null);
  const csv = peopleCsv(r).split("\r\n");
  const markCol = csv[0].split(",").indexOf("Pass mark %");
  const anaRenewal = csv.find((l) => l.startsWith("Ana Lopez") && l.includes("Renewal pushback")).split(",");
  const anaRefund = csv.find((l) => l.startsWith("Ana Lopez") && l.includes("Refund")).split(",");
  check("CSV: each row has its scenario's mark", anaRenewal[markCol] === "60" && anaRefund[markCol] === "70", `${anaRenewal[markCol]} ${anaRefund[markCol]}`);

  // An archived scenario's open assignments are closed: not assigned, not overdue.
  const archived = { ...data, scenarios: [{ ...refund, archived: true }, renewal] };
  const a = buildReport(archived, parseFilters({}), NOW);
  const before = buildReport(data, parseFilters({}), NOW);
  check("archived: an open assignment is closed", status(a, cara, refund) === "closed" && status(a, dev, refund) === "closed");
  check("archived: passed assignments stay passed", status(a, ana, refund) === "passed" && status(a, ben, refund) === "passed_late");
  check("archived: closed ones leave the overdue and assignment counts",
    a.tiles.overdue === before.tiles.overdue - 1 && a.tiles.assignmentsTotal === before.tiles.assignmentsTotal - 2 &&
    a.tiles.assignmentsPassed === before.tiles.assignmentsPassed,
    JSON.stringify([a.tiles, before.tiles].map((t) => [t.overdue, t.assignmentsTotal, t.assignmentsPassed])));

  // Who the report covers: employees, plus admins who practised or were assigned something.
  const members = [
    { user_id: "e1", display_name: "Emp", email: "e1@x", role: "employee" },
    { user_id: "a1", display_name: "Assigned admin", email: "a1@x", role: "admin" },
    { user_id: "a2", display_name: "Practising admin", email: "a2@x", role: "admin" },
    { user_id: "a3", display_name: "Other admin", email: "a3@x", role: "admin" },
  ];
  const who = reportPeople(members, [{ employeeId: "a2" }], [{ employeeId: "a1" }]).map((x) => x.id);
  check("people: an assigned admin is in the report", eq(who, ["e1", "a1", "a2"]), who.join());

  // The words on the dashboard and persona page agree with the report.
  const at = new Date("2026-12-17T12:00:00Z");
  check("status words", eq([
    assignmentStatusText({ completedAt: "2026-12-10T00:00:00Z", dueOn: null }, 85, at),
    assignmentStatusText({ completedAt: null, dueOn: "2026-12-10" }, 40, at),
    assignmentStatusText({ completedAt: null, dueOn: "2026-12-17" }, null, at),
    assignmentStatusText({ completedAt: null, dueOn: null }, null, at),
    // Issue #81: on an archived persona, not passed is closed, as in the report.
    assignmentStatusText({ completedAt: null, dueOn: "2026-12-10", archived: true }, 40, at),
    assignmentStatusText({ completedAt: null, dueOn: "2026-12-10", archived: true }, null, at),
    assignmentStatusText({ completedAt: "2026-12-10T00:00:00Z", dueOn: null, archived: true }, 85, at),
  ], ["Passed · best 85%", "Practised, best 40% · Overdue", "Due Dec 17, 2026", "No due date",
      "Practised, best 40% · Closed (archived)", "Closed (archived)", "Passed · best 85%"]));
}

// -- skills ------------------------------------------------------------------------------
{
  const renamed = attempt(ana, refund, 1, 80, [4, 4, 4]);
  renamed.criteria[2].name = "Clear next steps"; // the admin renamed a skill later
  const r = buildReport({ ...data, attempts: [...data.attempts, renamed] }, parseFilters({}), NOW);
  const grid = skillsGrid(r, refund);
  check("grid: rubric first, then older names", eq(grid.skills, ["Empathy", "Ownership", "Next steps", "Clear next steps"]), grid.skills.join());
  const anaCells = grid.rows.find((x) => x.person.id === ana.id).cells;
  check("grid: averages per skill", eq(anaCells, [4, 3.7, 3.5, 4]), JSON.stringify(anaCells));
  check("grid scenario defaults to the most practised", gridScenario(r).id === refund.id);
  const twice = skillsGrid(r, { ...refund, rubric: ["Empathy", "Empathy", "Ownership"] }); // saved before #49
  check("grid: a repeated rubric name is one column",
    eq(twice.skills.slice(0, 2), ["Empathy", "Ownership"]) && new Set(twice.skills).size === twice.skills.length, twice.skills.join());
  const weak = weakestSkills(r, ana.id);
  check("weakest skill first", weak[0].skill === "Discovery" && weak[0].average === 2, JSON.stringify(weak));
}

// -- CSV ---------------------------------------------------------------------------------
{
  check("formula defused", csvCell("=HYPERLINK(1)") === "'=HYPERLINK(1)" && csvCell("+1") === "'+1" && csvCell("@x") === "'@x");
  check("negative numbers stay numbers", csvCell(-5) === "-5");
  // Issue #55: a line break before the formula still starts a formula in some spreadsheets.
  check("a formula after a line break is defused too", csvCell("\n=HYPERLINK(1)") === `"'\n=HYPERLINK(1)"`);
  check("quotes, commas and line breaks quoted", csvCell('a "b", c\nd') === '"a ""b"", c\nd"');
  check("BOM and CRLF", toCsv([["a", "b"]]) === "﻿a,b\r\n");
  const r = buildReport(data, parseFilters({}), NOW);
  const people = peopleCsv(r).replace("﻿", "").trim().split("\r\n");
  check("people CSV header", people[0].startsWith("Employee,Email,Scenario,Assigned,Due date,Status"));
  check("people CSV: one row per person per scenario", people.length === 1 + r.pairs.length, String(people.length));
  const attempts = attemptsCsv(r, "https://example.com").replace("﻿", "").trim().split("\r\n");
  const skillRows = r.attempts.reduce((k, a) => k + a.criteria.length, 0);
  check("attempts CSV: one row per attempt per skill", attempts.length === 1 + skillRows, `${attempts.length} vs ${1 + skillRows}`);
  check("attempts CSV links the scorecard", attempts[1].includes("https://example.com/app/practice/"));
  check("file name", csvFileName("Northwind Support (Demo)", "people", NOW) === "northwind-support-demo-people-2026-12-17.csv");
}

// -- compliance ---------------------------------------------------------------------------
{
  const rule = (text, kind, verdict, quote = null) => ({ text, kind, tip: "", verdict, quote, note: "" });
  const rec = "Tell the customer the call is recorded";
  const promise = "Never promise a refund date";
  const results = (a, b) => applyReviews([rule(rec, "must_say", a, a === "followed" ? "this call is recorded" : null), rule(promise, "must_not_say", b, b === "not_followed" ? "=refund by Friday, \"promise\"" : null)], []);
  const withRules = [
    attempt(ana, refund, 3, 80, [4, 4, 4], { compliance: results("followed", "followed") }), // pass
    attempt(ana, refund, 2, 70, [4, 3, 4], { compliance: results("followed", "not_followed") }), // fail
    attempt(ben, refund, 2, 60, [3, 3, 3], { compliance: results("needs_review", "followed") }), // review
    attempt(ben, refund, 1, 65, [3, 3, 4], { compliance: results("not_followed", "not_followed") }), // fail
  ];
  const d2 = { ...data, attempts: [...data.attempts, ...withRules] };
  const r = buildReport(d2, parseFilters({}), NOW);
  check("tile counts sessions with rules by result", eq(r.tiles.compliance, { checked: 4, passed: 1, failed: 2, review: 1 }), JSON.stringify(r.tiles.compliance));
  const anaRow = r.people.find((x) => x.person.id === ana.id);
  check("person pass rate: 1 of 2", anaRow.compliancePassRate === 50, String(anaRow.compliancePassRate));
  const cara = r.people.find((x) => x.person.id === "u-cara");
  check("no rules: pass rate blank", cara.compliancePassRate === null);
  const refundRow = r.scenarios.find((x) => x.scenario.id === refund.id);
  check("scenario pass rate: 1 of 4", refundRow.compliancePassRate === 25, String(refundRow.compliancePassRate));
  check("filter: failed only", buildReport(d2, parseFilters({ compliance: "fail" }), NOW).attempts.length === 2);
  check("filter: needs review only", buildReport(d2, parseFilters({ compliance: "review" }), NOW).attempts.length === 1);
  check("filter round trip", filtersToQuery(parseFilters({ compliance: "review" })) === "compliance=review");
  check("filter: bad value falls back", parseFilters({ compliance: "maybe" }).compliance === "all");
  const missed = missedRules(r, ben.id);
  check("most-missed rules: ties by name", eq(missed.map((m) => [m.rule, m.missed, m.checked]), [[promise, 1, 2], [rec, 1, 2]]), JSON.stringify(missed));
  check("most-missed rules: counts", eq(missedRules(r, ana.id).map((m) => [m.rule, m.missed, m.checked]), [[promise, 1, 2]]), JSON.stringify(missedRules(r, ana.id)));
  // An admin correction turns Ben's review into a pass.
  const corrected = { ...withRules[2], compliance: applyReviews(withRules[2].compliance.map((x) => ({ text: x.text, kind: x.kind, tip: x.tip, verdict: x.aiVerdict, quote: x.quote, note: x.note })), [{ ruleIndex: 0, verdict: "followed", reason: "Said it, paraphrased", reviewedAt: daysAgo(0) }]) };
  const r2 = buildReport({ ...d2, attempts: d2.attempts.map((a) => (a.sessionId === corrected.sessionId ? corrected : a)) }, parseFilters({}), NOW);
  check("a correction changes the result", eq(r2.tiles.compliance, { checked: 4, passed: 2, failed: 2, review: 0 }), JSON.stringify(r2.tiles.compliance));
  // CSVs
  const people = peopleCsv(r).replace("\uFEFF", "").trim().split("\r\n");
  check("people CSV has compliance columns", people[0].includes("Compliance passed,Compliance failed,Compliance needs review"));
  const anaRefund = people.find((l) => l.startsWith("Ana Lopez") && l.includes(refund.title));
  check("people CSV counts Ana's results", anaRefund.includes(",1,1,0,70,"), anaRefund);
  const csv = attemptsCsv(r2, "https://example.com");
  const lines = csv.replace("\uFEFF", "").trim().split("\r\n");
  const header = lines[0].split(",");
  const ruleRows = r2.attempts.reduce((k, a) => k + (a.compliance?.length ?? 0), 0);
  const skillRows = r2.attempts.reduce((k, a) => k + a.criteria.length, 0);
  check("attempts CSV: a row per skill and per rule", lines.length === 1 + skillRows + ruleRows, `${lines.length} vs ${1 + skillRows + ruleRows}`);
  check("attempts CSV: rule rows show the result and quote, defused", csv.includes("Not followed,\"'=refund by Friday, \"\"promise\"\"\""));
  check("attempts CSV: correction reason shown", csv.includes("Said it, paraphrased"));
  check("attempts CSV header has rule columns", header.includes("Rule result") && header.at(-1) === "Scorecard");
}

if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll report rules pass.");
