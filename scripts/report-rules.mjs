// Checks the admin team report's rules on hand-made data (no database, runs in CI):
// statuses and the pass mark, filters, the tables, the skills grid, weakest skills and CSV.
//   node scripts/report-rules.mjs
import {
  attemptsCsv,
  buildReport,
  csvCell,
  csvFileName,
  filtersToQuery,
  gridScenario,
  parseFilters,
  peopleCsv,
  skillsGrid,
  statusFor,
  toCsv,
  weakestSkills,
} from "../src/lib/report-core.ts";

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
const refund = { id: "p-refund", title: "Refund for a cracked laptop", personaName: "Emily", archived: false, rubric: ["Empathy", "Ownership", "Next steps"] };
const renewal = { id: "p-renewal", title: "Renewal pushback", personaName: "Marcus", archived: false, rubric: ["Discovery", "Value"] };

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
  check("defaults: last 30 days, pass mark 70, by person", f.period === "30d" && f.passMark === 70 && f.view === "people");
  const g = parseFilters({ period: "custom", from: "2026-12-01", to: "bad", pass: "120", mode: "voice", scenario: "a,b", person: ["x", "<script>"] });
  check("bad values fall back", g.to === null && g.passMark === 70 && g.mode === "voice");
  check("lists split and cleaned", eq(g.scenarios, ["a", "b"]) && eq(g.people, ["x"]));
  check("query round trip", filtersToQuery(parseFilters({ period: "7d", pass: "80" })) === "period=7d&pass=80");
  check("defaults leave an empty query", filtersToQuery(parseFilters({})) === "");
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
  const weak = weakestSkills(r, ana.id);
  check("weakest skill first", weak[0].skill === "Discovery" && weak[0].average === 2, JSON.stringify(weak));
}

// -- CSV ---------------------------------------------------------------------------------
{
  check("formula defused", csvCell("=HYPERLINK(1)") === "'=HYPERLINK(1)" && csvCell("+1") === "'+1" && csvCell("@x") === "'@x");
  check("negative numbers stay numbers", csvCell(-5) === "-5");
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

if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll report rules pass.");
