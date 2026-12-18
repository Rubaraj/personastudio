import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { filtersToQuery, type ReportFilters, type ReportPerson, type ReportScenario } from "@/lib/report-core";

const control =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

/** A dropdown of checkboxes (works without JavaScript: it's a plain form field). */
function Pick({
  label,
  name,
  options,
  chosen,
}: {
  label: string;
  name: string;
  options: { id: string; label: string }[];
  chosen: string[];
}) {
  const summary =
    chosen.length === 0 ? "All" : chosen.length === 1 ? (options.find((o) => o.id === chosen[0])?.label ?? "1 chosen") : `${chosen.length} chosen`;
  return (
    <div className="grid gap-1 text-xs text-muted-foreground">
      {label}
      <details className="group relative">
        <summary className={`${control} flex w-44 cursor-pointer list-none items-center justify-between gap-2 text-foreground [&::-webkit-details-marker]:hidden`}>
          <span className="truncate">{summary}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="absolute z-20 mt-1 grid max-h-64 w-64 gap-0.5 overflow-y-auto rounded-lg border bg-popover p-2 text-sm text-popover-foreground shadow-md">
          <p className="px-1 pb-1 text-xs text-muted-foreground">Leave all unticked for everyone.</p>
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-muted">
              <input type="checkbox" name={name} value={o.id} defaultChecked={chosen.includes(o.id)} className="size-4 accent-current" />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

/**
 * The report's controls: a plain GET form, so every view has its own address that can be
 * bookmarked or shared, and the CSV buttons download exactly what's shown.
 * The fields only set their starting values, so the form is keyed by the filters: a link that
 * changes them (Reset, "N need review", a tab) draws it again with the new values.
 */
export function ReportFilterBar({
  filters: f,
  people,
  scenarios,
  action,
  showPeople = true,
}: {
  filters: ReportFilters;
  people: ReportPerson[];
  scenarios: ReportScenario[];
  action: string;
  showPeople?: boolean;
}) {
  return (
    <form key={filtersToQuery(f)} method="get" action={action} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
      <input type="hidden" name="view" value={f.view === "people" ? "" : f.view} />
      {/* The skills grid's chosen scenario, kept when the filters change. */}
      {f.skillsScenario ? <input type="hidden" name="skills" value={f.skillsScenario} /> : null}
      <Field label="Period">
        <select name="period" defaultValue={f.period} className={control}>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="all">All time</option>
          <option value="custom">Custom dates</option>
        </select>
      </Field>
      <Field label="From (custom)">
        <input type="date" name="from" defaultValue={f.from ?? ""} className={control} />
      </Field>
      <Field label="To (custom)">
        <input type="date" name="to" defaultValue={f.to ?? ""} className={control} />
      </Field>
      <Pick
        label="Scenarios"
        name="scenario"
        options={scenarios.map((s) => ({ id: s.id, label: s.archived ? `${s.title} (archived)` : s.title }))}
        chosen={f.scenarios}
      />
      {showPeople ? (
        <Pick label="People" name="person" options={people.map((p) => ({ id: p.id, label: p.name }))} chosen={f.people} />
      ) : null}
      <Field label="Practice">
        <select name="mode" defaultValue={f.mode} className={control}>
          <option value="all">Text and voice</option>
          <option value="text">Text only</option>
          <option value="voice">Voice only</option>
        </select>
      </Field>
      <Field label="Compliance">
        <select name="compliance" defaultValue={f.compliance} className={control}>
          <option value="all">Any result</option>
          <option value="fail">Failed only</option>
          <option value="review">Needs review only</option>
        </select>
      </Field>
      <Field label="Pass mark % (override)">
        <input
          type="number"
          name="pass"
          min={50}
          max={100}
          step={1}
          placeholder="Own"
          title="Leave empty to judge each scenario by its own pass mark"
          defaultValue={f.passMark ?? ""}
          className={`${control} w-20 tabular-nums`}
        />
      </Field>
      <label className="flex h-8 items-center gap-2 text-sm">
        <input type="checkbox" name="assigned" value="1" defaultChecked={f.assignedOnly} className="size-4" />
        Assigned only
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm">Apply</Button>
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={action} />}>
          Reset
        </Button>
      </div>
    </form>
  );
}
