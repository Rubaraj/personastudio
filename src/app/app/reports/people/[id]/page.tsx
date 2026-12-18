import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ReportFilterBar } from "@/components/report-filters";
import { StatusBadge, dayText, minutesText, pct } from "@/components/report-parts";
import { ScoreTrend } from "@/components/score-trend";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWhen } from "@/lib/practice";
import {
  buildReport,
  filtersToQuery,
  markFor,
  missedRules,
  parseFilters,
  passMarkLabel,
  periodLabel,
  weakestSkills,
} from "@/lib/report-core";
import { ComplianceBadge } from "@/components/compliance";
import { loadReportData, requireReportAdmin } from "@/lib/reports";

export const metadata = { title: "Team report · PersonaStudio" };

export default function PersonReportPage({ params, searchParams }: PageProps<"/app/reports/people/[id]">) {
  return (
    <AppShell wide back={false}>
      <PersonReport params={params} searchParams={searchParams} />
    </AppShell>
  );
}

async function PersonReport({
  params,
  searchParams,
}: {
  params: PageProps<"/app/reports/people/[id]">["params"];
  searchParams: PageProps<"/app/reports/people/[id]">["searchParams"];
}) {
  const [{ user }, { id }, query] = await Promise.all([requireReportAdmin(), params, searchParams]);
  const data = await loadReportData(user);
  const person = data.people.find((p) => p.id === id);
  if (!person) notFound();

  const shared = parseFilters(query);
  const filters = { ...shared, people: [person.id], view: "people" as const, skillsScenario: null };
  const report = buildReport(data, filters, new Date());
  const row = report.people[0];
  const backQuery = filtersToQuery({ ...shared, people: [], view: "people", skillsScenario: null });
  const attempts = report.attempts; // newest first
  const points = [...attempts].reverse().map((a) => ({
    at: a.startedAt,
    pct: a.overallPct,
    scenario: report.scenarios.find((s) => s.scenario.id === a.personaId)?.scenario.title ?? "",
    passMark: (() => {
      const s = report.scenarios.find((x) => x.scenario.id === a.personaId)?.scenario;
      return s ? markFor(filters, s) : (filters.passMark ?? 70);
    })(),
    href: `/app/practice/${a.sessionId}`,
  }));
  // One pass-mark line when every point shares a mark; otherwise each point says its own.
  const marks = new Set(points.map((p) => p.passMark));
  const lineMark = marks.size === 1 ? [...marks][0] : null;
  const weak = weakestSkills(report, person.id);
  const missed = missedRules(report, person.id);
  const pairs = report.pairs.filter((p) => p.assigned || p.attempts > 0);

  return (
    <div className="grid gap-6">
      <Link href={`/app/reports${backQuery ? `?${backQuery}` : ""}`} className="text-sm text-muted-foreground hover:text-foreground">
        ← Team report
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{person.name}</h1>
        <p className="text-sm text-muted-foreground">
          {person.email ? `${person.email} · ` : ""}
          {periodLabel(filters)} · {passMarkLabel(filters)}
        </p>
      </div>

      <ReportFilterBar
        filters={filters}
        people={data.people}
        scenarios={data.scenarios}
        action={`/app/reports/people/${encodeURIComponent(person.id)}`}
        showPeople={false}
      />

      <div className={`grid grid-cols-2 gap-3 ${row?.compliance.checked ? "md:grid-cols-5" : "md:grid-cols-4"}`}>
        {[
          { label: "Sessions", value: String(row?.sessions ?? 0) },
          { label: "Latest score", value: pct(row?.latestPct ?? null) },
          { label: "Average score", value: pct(row?.averagePct ?? null) },
          { label: "Assignments passed", value: row?.assigned ? `${row.passed} of ${row.assigned}` : "–" },
          ...(row?.compliance.checked
            ? [{ label: "Compliance passed", value: `${row.compliance.passed} of ${row.compliance.checked}` }]
            : []),
        ].map((t) => (
          <div key={t.label} className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-2xl font-semibold">{t.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Score over time</CardTitle>
            <CardDescription>Each point is a scored session. Click one to open its scorecard.</CardDescription>
          </CardHeader>
          <CardContent>
            {points.length === 0 ? (
              <p className="text-sm text-muted-foreground">No scored practice in this period.</p>
            ) : (
              <ScoreTrend points={points} passMark={lineMark} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Skills to work on</CardTitle>
            <CardDescription>The lowest average rubric scores in this period.</CardDescription>
          </CardHeader>
          <CardContent>
            {weak.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing scored yet.</p>
            ) : (
              <ol className="grid gap-3">
                {weak.map((w) => (
                  <li key={`${w.scenario.id}|${w.skill}`} className="grid gap-0.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">{w.skill}</span>
                      <span className="text-sm tabular-nums">{w.average.toFixed(1)} of 5</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {w.scenario.title} · {w.count} {w.count === 1 ? "score" : "scores"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {missed.length ? (
              <div className="mt-5 grid gap-3 border-t pt-4">
                <p className="text-sm font-medium">Compliance rules missed</p>
                <ol className="grid gap-3">
                  {missed.map((m) => (
                    <li key={`${m.scenario.id}|${m.rule}`} className="grid gap-0.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{m.rule}</span>
                        <span className="shrink-0 text-sm tabular-nums">
                          {m.missed} of {m.checked}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground">{m.scenario.title}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Scenarios</CardTitle>
          <CardDescription>Assignment status uses every attempt; scores are for this period.</CardDescription>
        </CardHeader>
        <CardContent>
          {pairs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing assigned or practised.</p>
          ) : (
            <ul className="divide-y">
              {pairs.map((p) => (
                <li key={p.scenario.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.scenario.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {p.assigned ? (p.dueOn ? `Due ${dayText(`${p.dueOn}T12:00:00Z`)}` : "Assigned, no due date") : "Not assigned"}
                      {p.attempts ? ` · ${p.attempts} ${p.attempts === 1 ? "attempt" : "attempts"} · first ${pct(p.firstPct)}, best ${pct(p.bestPct)}` : ""}
                    </p>
                  </div>
                  {p.assigned ? <StatusBadge status={p.status} /> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Attempts</CardTitle>
        </CardHeader>
        <CardContent>
          {attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scored practice in this period.</p>
          ) : (
            <ul className="divide-y">
              {attempts.map((a) => (
                <li key={a.sessionId}>
                  <Link href={`/app/practice/${a.sessionId}`} className="flex items-center justify-between gap-4 rounded-md py-2.5 hover:bg-muted/50">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {report.scenarios.find((s) => s.scenario.id === a.personaId)?.scenario.title}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatWhen(a.startedAt)} ·{" "}
                        {a.mode === "voice" ? `Voice${a.voiceSeconds ? `, ${minutesText(Math.round(a.voiceSeconds / 6) / 10)}` : ""}` : "Text"}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-3">
                      {a.compliance ? <ComplianceBadge results={a.compliance} short /> : null}
                      <span className="font-medium tabular-nums">{a.overallPct}%</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
