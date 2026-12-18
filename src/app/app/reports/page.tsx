import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ReportFilterBar } from "@/components/report-filters";
import { HeatCell, HeatLegend, ReportTiles, StatusBadge, dayText, minutesText, pct } from "@/components/report-parts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ComplianceBadge } from "@/components/compliance";
import { formatWhen } from "@/lib/practice";
import {
  STATUS_LABEL,
  buildReport,
  filtersToQuery,
  gridScenario,
  parseFilters,
  passMarkLabel,
  periodLabel,
  reachedMark,
  sameQuery,
  skillsGrid,
  type Report,
  type Status,
  type View,
} from "@/lib/report-core";
import { ATTEMPT_CAP, loadReportData, requireReportAdmin } from "@/lib/reports";

export const metadata = { title: "Team report · PersonaStudio" };

const TABS: { view: View; label: string }[] = [
  { view: "people", label: "By person" },
  { view: "scenarios", label: "By scenario" },
  { view: "skills", label: "Skills grid" },
  { view: "attempts", label: "Attempts" },
];

export default function ReportsPage({ searchParams }: PageProps<"/app/reports">) {
  return (
    <AppShell wide>
      <TeamReport searchParams={searchParams} />
    </AppShell>
  );
}

async function TeamReport({ searchParams }: { searchParams: PageProps<"/app/reports">["searchParams"] }) {
  const [{ user, membership }, params] = await Promise.all([requireReportAdmin(), searchParams]);
  const filters = parseFilters(params);
  // Keep the address tidy and shareable: the same filters always have the same address.
  const canonical = filtersToQuery(filters);
  const raw = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v === undefined ? [] : [[k, v]])),
  ).toString();
  if (!sameQuery(raw, canonical)) redirect(canonical ? `/app/reports?${canonical}` : "/app/reports");

  const data = await loadReportData(user);
  const report = buildReport(data, filters, new Date());
  const q = canonical ? `?${canonical}` : "";
  const tab = (view: View) => {
    const s = filtersToQuery(filters, { view });
    return s ? `/app/reports?${s}` : "/app/reports";
  };

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Team report</h1>
          <p className="text-sm text-muted-foreground">
            How {membership.companyName} is doing · {periodLabel(filters)} · {passMarkLabel(filters)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`/api/reports/people.csv${q}`} download />}>
            <Download aria-hidden /> People CSV
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`/api/reports/attempts.csv${q}`} download />}>
            <Download aria-hidden /> Attempts CSV
          </Button>
        </div>
      </div>

      <ReportFilterBar filters={filters} people={data.people} scenarios={data.scenarios} action="/app/reports" />

      {data.capped ? (
        <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
          This report reads the newest {ATTEMPT_CAP.toLocaleString("en-US")} scored sessions. Pick a shorter period
          for older practice.
        </p>
      ) : null}

      <ReportTiles
        tiles={report.tiles}
        reviewHref={`/app/reports?${filtersToQuery(filters, { compliance: "review", view: "attempts" })}`}
      />

      <nav aria-label="Report views" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b">
        {TABS.map((t) => (
          <Link
            key={t.view}
            href={tab(t.view)}
            aria-current={filters.view === t.view ? "page" : undefined}
            className="-mb-px shrink-0 border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground"
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {filters.view === "people" ? <ByPerson report={report} q={q} /> : null}
      {filters.view === "scenarios" ? <ByScenario report={report} /> : null}
      {filters.view === "skills" ? <Skills report={report} /> : null}
      {filters.view === "attempts" ? <Attempts report={report} /> : null}
    </div>
  );
}

const th = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
const thNum = `${th} text-right`;
const td = "px-3 py-2.5";
const rate = (n: number | null) => (n === null ? "–" : `${n}%`);
const tdNum = `${td} text-right tabular-nums`;

function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[640px] text-sm">{children}</table>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

function personLink(id: string, q: string) {
  const params = new URLSearchParams(q.replace(/^\?/, ""));
  params.delete("person");
  params.delete("view");
  params.delete("skills");
  const s = params.toString();
  return `/app/reports/people/${encodeURIComponent(id)}${s ? `?${s}` : ""}`;
}

function ByPerson({ report, q }: { report: Report; q: string }) {
  if (report.people.length === 0) return <Empty>No employees yet. Invite your team from the dashboard.</Empty>;
  return (
    <Table>
      <thead className="border-b bg-muted/40">
        <tr>
          <th className={th}>Person</th>
          <th className={thNum}>Sessions</th>
          <th className={th}>Last practised</th>
          <th className={thNum}>Best</th>
          <th className={thNum}>Latest</th>
          <th className={thNum}>Average</th>
          <th className={thNum}>Assignments passed</th>
          <th className={thNum}>Overdue</th>
          {report.tiles.compliance.checked ? <th className={thNum}>Compliance pass rate</th> : null}
        </tr>
      </thead>
      <tbody className="divide-y">
        {report.people.map((r) => (
          <tr key={r.person.id} className="hover:bg-muted/40">
            <td className={td}>
              <Link href={personLink(r.person.id, q)} className="font-medium hover:underline">
                {r.person.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                {r.everPractised ? r.person.email : "Never practised"}
              </p>
            </td>
            <td className={tdNum}>{r.sessions || "–"}</td>
            <td className={td}>{dayText(r.lastPractised)}</td>
            <td className={tdNum}>{pct(r.bestPct)}</td>
            <td className={tdNum}>{pct(r.latestPct)}</td>
            <td className={tdNum}>{pct(r.averagePct)}</td>
            <td className={tdNum}>{r.assigned ? `${r.passed} of ${r.assigned}` : "–"}</td>
            <td className={tdNum}>{r.overdue ? <span className="font-medium text-destructive">{r.overdue}</span> : "–"}</td>
            {report.tiles.compliance.checked ? (
              <td className={tdNum} title={r.compliance.checked ? `${r.compliance.passed} of ${r.compliance.checked} sessions with rules passed` : undefined}>
                {rate(r.compliancePassRate)}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function ByScenario({ report }: { report: Report }) {
  if (report.scenarios.length === 0) return <Empty>No personas yet. Create one from the dashboard.</Empty>;
  return (
    <div className="grid gap-6">
      <Table>
        <thead className="border-b bg-muted/40">
          <tr>
            <th className={th}>Scenario</th>
            <th className={thNum}>Assigned</th>
            <th className={thNum}>Passed (assigned)</th>
            <th className={thNum}>Practised</th>
            <th className={thNum}>Reached pass mark</th>
            <th className={thNum}>First try</th>
            <th className={thNum}>Best</th>
            <th className={thNum}>Average</th>
            {report.tiles.compliance.checked ? <th className={thNum}>Compliance pass rate</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y">
          {report.scenarios.map((s) => (
            <tr key={s.scenario.id} className="hover:bg-muted/40">
              <td className={td}>
                <Link href={`/app/personas/${s.scenario.id}`} className="font-medium hover:underline">
                  {s.scenario.title}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {s.scenario.personaName}
                  {s.scenario.archived ? " · archived" : ""} · {s.sessions} {s.sessions === 1 ? "session" : "sessions"}
                </p>
              </td>
              <td className={tdNum}>{s.assigned || "–"}</td>
              <td className={tdNum}>{s.assigned ? `${s.assignedPassed} of ${s.assigned}` : "–"}</td>
              <td className={tdNum}>{s.attempted || "–"}</td>
              <td className={tdNum}>{s.passRate === null ? "–" : `${s.reachedPassMark} (${s.passRate}%)`}</td>
              <td className={tdNum}>{pct(s.firstPct)}</td>
              <td className={tdNum}>{pct(s.bestPct)}</td>
              <td className={tdNum}>{pct(s.averagePct)}</td>
              {report.tiles.compliance.checked ? (
                <td className={tdNum} title={s.compliance.checked ? `${s.compliance.passed} of ${s.compliance.checked} sessions passed` : undefined}>
                  {rate(s.compliancePassRate)}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </Table>
      <AssignmentList report={report} />
    </div>
  );
}

/** Every assignment in the filters with its status: who to chase, per scenario. */
function AssignmentList({ report }: { report: Report }) {
  const order: Record<Status, number> = { overdue: 0, not_started: 1, practising: 2, passed_late: 3, passed: 4, closed: 5 };
  const rows = report.pairs
    .filter((p) => p.assigned)
    .sort((a, b) => order[a.status] - order[b.status] || a.scenario.title.localeCompare(b.scenario.title) || a.person.name.localeCompare(b.person.name));
  if (rows.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Assignments</CardTitle>
        <CardDescription>
          Status uses every attempt, whatever the period: passed means a score at or above{" "}
          {report.filters.passMark === null ? "the scenario's pass mark" : `${report.filters.passMark}%`}. An archived
          scenario&apos;s open assignments are closed: they don&apos;t count as assigned or overdue.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {rows.map((p) => (
            <li key={`${p.person.id}|${p.scenario.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.person.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {p.scenario.title} · {p.dueOn ? `due ${dayText(`${p.dueOn}T12:00:00Z`)}` : "no due date"}
                  {p.bestPct !== null ? ` · best ${p.bestPct}%` : ""}
                </p>
              </div>
              <StatusBadge status={p.status} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Skills({ report }: { report: Report }) {
  const scenario = gridScenario(report);
  if (!scenario) return <Empty>No personas yet.</Empty>;
  const grid = skillsGrid(report, scenario);
  const link = (id: string) => {
    const s = filtersToQuery(report.filters, { skillsScenario: id });
    return `/app/reports?${s}`;
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario">
        {report.scenarios.map((s) => (
          <Link
            key={s.scenario.id}
            href={link(s.scenario.id)}
            aria-current={s.scenario.id === scenario.id ? "true" : undefined}
            className="rounded-full border px-3 py-1 text-sm hover:bg-muted aria-[current=true]:border-foreground aria-[current=true]:bg-muted aria-[current=true]:font-medium"
          >
            {s.scenario.title} <span className="text-muted-foreground tabular-nums">({s.sessions})</span>
          </Link>
        ))}
      </div>
      {grid.rows.length === 0 ? (
        <Empty>Nobody practised {scenario.title} in this period.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[560px] table-fixed border-separate border-spacing-0.5 p-2 text-sm">
              <thead>
                <tr>
                  <th className={`${th} w-44`}>Person</th>
                  {grid.skills.map((s, i) => (
                    <th key={`${i}-${s}`} className="px-1 py-2 text-center text-xs font-medium text-muted-foreground">
                      {s}
                    </th>
                  ))}
                  <th className={`${thNum} w-20`}>Attempts</th>
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((r) => (
                  <tr key={r.person.id}>
                    <td className="truncate px-3 py-1 font-medium">{r.person.name}</td>
                    {r.cells.map((v, i) => (
                      <td key={i}>
                        <HeatCell
                          value={v}
                          href={personLink(r.person.id, `?${filtersToQuery(report.filters, { scenarios: [scenario.id] })}`)}
                          tip={
                            v === null
                              ? `${r.person.name}: no score for ${grid.skills[i]}`
                              : `${r.person.name} · ${grid.skills[i]}: ${v.toFixed(1)} of 5 over ${r.attempts} ${r.attempts === 1 ? "attempt" : "attempts"}`
                          }
                        />
                      </td>
                    ))}
                    <td className="px-3 text-right tabular-nums">{r.attempts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <HeatLegend />
        </>
      )}
    </div>
  );
}

function Attempts({ report }: { report: Report }) {
  if (report.attempts.length === 0) return <Empty>No scored practice matches these filters.</Empty>;
  const people = new Map(report.people.map((r) => [r.person.id, r.person.name]));
  const scenarios = new Map(report.scenarios.map((s) => [s.scenario.id, s.scenario.title]));
  const scenarioOf = new Map(report.scenarios.map((s) => [s.scenario.id, s.scenario]));
  const shown = report.attempts.slice(0, 300);
  const anyRules = report.attempts.some((a) => a.compliance);
  return (
    <div className="grid gap-2">
      <Table>
        <thead className="border-b bg-muted/40">
          <tr>
            <th className={th}>When</th>
            <th className={th}>Person</th>
            <th className={th}>Scenario</th>
            <th className={th}>Practice</th>
            <th className={thNum}>Score</th>
            <th className={th}>Pass mark</th>
            {anyRules ? <th className={th}>Compliance</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y">
          {shown.map((a) => (
            <tr key={a.sessionId} className="hover:bg-muted/40">
              <td className={td}>
                <Link href={`/app/practice/${a.sessionId}`} className="hover:underline">
                  {formatWhen(a.startedAt)}
                </Link>
              </td>
              <td className={td}>{people.get(a.employeeId) ?? "Former member"}</td>
              <td className={td}>{scenarios.get(a.personaId) ?? ""}</td>
              <td className={td}>
                {a.mode === "voice" ? `Voice${a.voiceSeconds ? ` · ${minutesText(Math.round(a.voiceSeconds / 6) / 10)}` : ""}` : "Text"}
              </td>
              <td className={tdNum}>{a.overallPct}%</td>
              <td className={td}>
                {reachedMark(report.filters, scenarioOf.get(a.personaId), a) ? STATUS_LABEL.passed : <span className="text-muted-foreground">Below</span>}
              </td>
              {anyRules ? (
                <td className={td}>
                  {a.compliance ? <ComplianceBadge results={a.compliance} short /> : <span className="text-muted-foreground">–</span>}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </Table>
      {report.attempts.length > shown.length ? (
        <p className="text-xs text-muted-foreground">
          Showing the newest {shown.length} of {report.attempts.length}. The Attempts CSV has them all.
        </p>
      ) : null}
    </div>
  );
}
