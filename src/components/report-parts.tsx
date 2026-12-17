import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL, type Status, type Tiles } from "@/lib/report-core";

/** An assignment's status: icon + words, so it never leans on colour alone. */
export function StatusBadge({ status }: { status: Status }) {
  const label = STATUS_LABEL[status];
  if (status === "passed" || status === "passed_late") {
    return (
      <Badge variant="outline">
        <CircleCheck className="text-[#0aac23]" aria-hidden />
        {label}
      </Badge>
    );
  }
  if (status === "overdue") {
    return (
      <Badge variant="destructive">
        <CircleAlert aria-hidden />
        {label}
      </Badge>
    );
  }
  if (status === "practising") {
    return (
      <Badge variant="outline">
        <Clock className="text-muted-foreground" aria-hidden />
        {label}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <CircleDashed aria-hidden />
      {label}
    </Badge>
  );
}

export const pct = (n: number | null) => (n === null ? "–" : `${n}%`);
export const dayText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" }) : "–";
export const minutesText = (m: number) => (m === 0 ? "–" : m < 10 ? `${m} min` : `${Math.round(m)} min`);

function Tile({ label, value, note }: { label: string; value: string; note?: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

const compact = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString("en-US"));

/** The report's headline numbers for the chosen filters. */
export function ReportTiles({ tiles: t, reviewHref }: { tiles: Tiles; reviewHref?: string }) {
  const c = t.compliance;
  return (
    <div className={`grid grid-cols-2 gap-3 md:grid-cols-3 ${c.checked ? "lg:grid-cols-7" : "lg:grid-cols-6"}`}>
      <Tile label="Practised" value={`${t.practised} of ${t.teamSize}`} note="people in this period" />
      <Tile label="Scored sessions" value={compact(t.sessions)} />
      <Tile label="Average score" value={pct(t.averagePct)} />
      <Tile label="Voice minutes" value={compact(Math.round(t.voiceMinutes))} />
      <Tile
        label="Assignments passed"
        value={`${t.assignmentsPassed} of ${t.assignmentsTotal}`}
        note={t.assignmentsTotal ? `${Math.round((t.assignmentsPassed / t.assignmentsTotal) * 100)}%` : undefined}
      />
      <Tile label="Overdue" value={String(t.overdue)} note={t.overdue ? "assignments past their due date" : undefined} />
      {c.checked ? (
        <Tile
          label="Compliance passed"
          value={`${c.passed} of ${c.checked}`}
          note={
            c.review && reviewHref ? (
              <Link href={reviewHref} className="underline underline-offset-2 hover:text-foreground">
                {c.review} {c.review === 1 ? "needs" : "need"} review
              </Link>
            ) : (
              "sessions with rules"
            )
          }
        />
      ) : null}
    </div>
  );
}

// One blue ramp, light to dark for a higher score; dark mode has its own steps, with the
// lowest score nearest the dark surface. Each cell prints its number too.
const HEAT: Record<number, string> = {
  1: "bg-[#cce3fd] text-[#191919] dark:bg-[#0e3d7e] dark:text-white",
  2: "bg-[#9dc8f7] text-[#191919] dark:bg-[#1757ac] dark:text-white",
  3: "bg-[#6aabf1] text-[#191919] dark:bg-[#2370cd] dark:text-white",
  4: "bg-[#2370cd] text-white dark:bg-[#6aabf1] dark:text-[#0b0b0b]",
  5: "bg-[#0e3d7e] text-white dark:bg-[#b6d5f8] dark:text-[#0b0b0b]",
};

/** One skills-grid cell: the average score (1-5), its colour, and a hover note. */
export function HeatCell({ value, href, tip }: { value: number | null; href: string; tip: string }) {
  if (value === null) {
    return (
      <span className="flex h-9 items-center justify-center rounded text-xs text-muted-foreground" title={tip}>
        –
      </span>
    );
  }
  const step = Math.min(5, Math.max(1, Math.round(value)));
  return (
    <Link
      href={href}
      className={`group relative flex h-9 items-center justify-center rounded text-sm font-medium tabular-nums outline-offset-2 ${HEAT[step]}`}
      aria-label={tip}
    >
      {value.toFixed(1)}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden w-max max-w-56 -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-left text-xs font-normal text-popover-foreground shadow-md group-hover:block group-focus-visible:block"
      >
        {tip}
      </span>
    </Link>
  );
}

/** The grid's key: what each colour means. */
export function HeatLegend() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Average skill score:</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`inline-flex h-5 w-7 items-center justify-center rounded font-medium ${HEAT[n]}`}>
          {n}
        </span>
      ))}
      <span>(1 needs work, 5 excellent)</span>
    </div>
  );
}
