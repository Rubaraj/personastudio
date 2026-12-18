import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { scoreLabel, type Scorecard } from "@/lib/practice";
import { SHORT_PRACTICE_MAX, SHORT_PRACTICE_REPLIES } from "@/lib/scoring-core";
import { ComplianceBadge, ComplianceCard } from "@/components/compliance";

/** Five small blocks, filled up to the score. */
function ScoreBar({ score }: { score: number }) {
  return (
    <div className="flex gap-1" role="img" aria-label={`${score} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={cn("h-2 w-5 rounded-full sm:w-7", n <= score ? "bg-primary" : "bg-muted")} />
      ))}
    </div>
  );
}

/** The result of a practice session: overall score, then each criterion with evidence. */
export function ScorecardView({
  card,
  short = false,
  sessionId,
  canCorrect = false,
}: {
  card: Scorecard;
  short?: boolean;
  sessionId: string;
  /** Admins of the company can correct compliance verdicts. */
  canCorrect?: boolean;
}) {
  // Older scorecards were made before the caps: only say "capped" when the scores show it.
  const capped = short && card.criteria.every((c) => c.score <= SHORT_PRACTICE_MAX);
  return (
    <div className="grid gap-6">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 pt-6 text-center sm:flex-row sm:gap-6 sm:text-left">
          <div className="text-center">
            <p className="text-5xl font-semibold tracking-tight tabular-nums">{card.overallPct}%</p>
            <p className="mt-1 text-sm font-medium text-muted-foreground">{scoreLabel(card.overallPct)}</p>
          </div>
          <div className="grid min-w-0 flex-1 gap-2">
            {card.compliance ? (
              <div className="flex justify-center sm:justify-start">
                <ComplianceBadge results={card.compliance} />
              </div>
            ) : null}
            <p className="text-sm leading-relaxed">{card.summary}</p>
            {capped ? (
              <p className="text-sm text-muted-foreground">
                Short practice: each skill is capped at {SHORT_PRACTICE_MAX} out of 5. Try at least{" "}
                {SHORT_PRACTICE_REPLIES} replies for a full score.
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {card.criteria.map((c, i) => (
          <Card key={`${i}-${c.name}`}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">{c.name}</CardTitle>
              <div className="flex items-center gap-3">
                <ScoreBar score={c.score} />
                <span className="text-sm font-medium tabular-nums">{c.score}/5</span>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              {c.feedback ? <p className="text-sm leading-relaxed">{c.feedback}</p> : null}
              {c.evidence.length > 0 ? (
                <ul className="grid gap-2">
                  {c.evidence.map((q, i) => (
                    <li key={i} className="border-l-2 pl-3 text-sm italic text-muted-foreground">
                      You said: &ldquo;{q}&rdquo;
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {card.compliance ? (
        <ComplianceCard results={card.compliance} sessionId={sessionId} canCorrect={canCorrect} />
      ) : null}

      {card.tips.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Try next time</CardTitle>
            <CardDescription>Small changes that would raise your score.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid list-disc gap-2 pl-5 text-sm">
              {card.tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
