import { CircleCheck, CircleX, ShieldCheck, TriangleAlert } from "lucide-react";
import { CorrectVerdict } from "@/components/compliance-correct";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  STATUS_TEXT,
  VERDICT_LABEL,
  complianceStatus,
  statusSummary,
  type ComplianceShown,
  type ComplianceStatus,
  type ComplianceVerdict,
} from "@/lib/compliance";
import { RULE_KIND_LABEL, type ComplianceRule } from "@/lib/personas";
import { formatWhen } from "@/lib/practice";

// Status colours come from the dataviz status palette and always sit beside an icon and a
// label, never colour alone: good #0aac23, warning #fbb315, critical uses the theme's red.

/** The rules an employee must follow, for the briefing. Nothing when there are none. */
export function RulesList({ rules, compact = false }: { rules: ComplianceRule[]; compact?: boolean }) {
  if (rules.length === 0) return null;
  return (
    <div className={compact ? "grid gap-2" : "grid gap-3"}>
      <p className="flex items-center gap-2 text-sm font-medium">
        <ShieldCheck className="size-4" aria-hidden /> Rules for this call
      </p>
      <ul className="grid gap-2">
        {rules.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-sm">
            <Badge variant="outline" className="mt-0.5 w-24 shrink-0 justify-center">
              {RULE_KIND_LABEL[r.kind]}
            </Badge>
            <span>{r.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VerdictIcon({ verdict, className = "" }: { verdict: ComplianceVerdict; className?: string }) {
  if (verdict === "followed") return <CircleCheck className={`text-[#0aac23] ${className}`} aria-hidden />;
  if (verdict === "not_followed") return <CircleX className={`text-destructive ${className}`} aria-hidden />;
  return <TriangleAlert className={`text-[#c98a00] dark:text-[#fbb315] ${className}`} aria-hidden />;
}

/** "Compliance: Pass (3 of 3)" and friends, for the scorecard header and the report. */
export function ComplianceBadge({
  results,
  short = false,
}: {
  results: { verdict: ComplianceVerdict }[] | null;
  short?: boolean;
}) {
  const status = complianceStatus(results);
  if (!status || !results) return null;
  const icon: Record<ComplianceStatus, ComplianceVerdict> = {
    pass: "followed",
    fail: "not_followed",
    review: "needs_review",
  };
  return (
    <Badge variant={status === "fail" ? "destructive" : "outline"}>
      {status === "fail" ? <CircleX aria-hidden /> : <VerdictIcon verdict={icon[status]} />}
      {short ? STATUS_TEXT[status] : `Compliance: ${statusSummary(results)}`}
    </Badge>
  );
}

/** One row per rule: how it went, the employee's words, the tip, and any correction. */
export function ComplianceCard({
  results,
  sessionId,
  canCorrect,
}: {
  results: ComplianceShown[];
  sessionId: string;
  canCorrect: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-4" aria-hidden /> Compliance rules
        </CardTitle>
        <CardDescription>
          Checked separately from your skills. Any rule not followed means a Fail.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ul className="grid gap-4">
          {results.map((r, i) => (
            <li key={i} className="grid gap-2 border-b pb-4 last:border-b-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <VerdictIcon verdict={r.verdict} className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{r.text}</p>
                    <p className="text-xs text-muted-foreground">
                      {RULE_KIND_LABEL[r.kind]} · {VERDICT_LABEL[r.verdict]}
                    </p>
                  </div>
                </div>
                {canCorrect ? (
                  <CorrectVerdict sessionId={sessionId} ruleIndex={i} current={r.verdict} />
                ) : null}
              </div>
              {r.quote ? (
                <p className="border-l-2 pl-3 text-sm italic text-muted-foreground">You said: &ldquo;{r.quote}&rdquo;</p>
              ) : r.kind === "must_say" && r.aiVerdict !== "followed" && !r.correction ? (
                <p className="text-sm text-muted-foreground">Not found in the conversation.</p>
              ) : null}
              {r.note ? <p className="text-sm leading-relaxed">{r.note}</p> : null}
              {r.verdict === "not_followed" && r.tip ? (
                <p className="text-sm">
                  <span className="font-medium">Try instead:</span> {r.tip}
                </p>
              ) : null}
              {r.correction ? (
                <p className="rounded-md bg-muted px-3 py-2 text-sm">
                  Corrected by an admin ({formatWhen(r.correction.reviewedAt)}). The AI said &ldquo;
                  {VERDICT_LABEL[r.aiVerdict]}&rdquo;. Reason: {r.correction.reason}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Practice feedback, not a legal compliance check.</p>
      </CardContent>
    </Card>
  );
}
