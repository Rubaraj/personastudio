// Checks the app's own scoring caps on hand-made AI answers (no AI calls, runs in CI):
// a criterion with no real quote scores at most 2; a practice with fewer than 3 employee
// replies scores at most 3 per criterion; a full practice keeps the AI's scores.
//   node scripts/scorecard-rules.mjs
import { checkScorecard } from "../src/lib/scoring-core.ts";

const rubric = [
  { name: "Empathy", description: "Acknowledges feelings" },
  { name: "Ownership", description: "Takes responsibility" },
  { name: "Next steps", description: "Clear who, what and when" },
];
const line = (seq, speaker, text) => ({ seq, speaker, text });
const opening = line(1, "persona", "My laptop arrived cracked again. I want a refund.");
const e1 = "I'm really sorry the replacement arrived cracked too.";
const e2 = "I'll process your refund myself right now.";
const e3 = "You'll get a confirmation email within the hour, and the refund in 3 days.";
const answer = (scores, evidence) => ({
  summary: "Good handling.",
  tips: ["Confirm the timeline."],
  criteria: rubric.map((c, i) => ({ name: c.name, score: scores[i], evidence: evidence[i], feedback: "ok" })),
});

let failed = 0;
function expect(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`}`);
}
const scores = (card) => card.criteria.map((c) => c.score);

// One employee line, the AI gives 5s: capped at 3 (and 2 where its quote isn't real).
const short = [opening, line(2, "employee", e1)];
let card = checkScorecard(answer([5, 5, 5], [[e1], [e1], ["something never said"]]), rubric, short);
expect("short practice: capped at 3, no real quote capped at 2", scores(card), [3, 3, 2]);
expect("short practice: overall follows the caps", card.overallPct, 53);

// Three employee lines: a full practice, the AI's scores stand where there's evidence.
const full = [opening, line(2, "employee", e1), line(3, "persona", "Fine."), line(4, "employee", e2), line(5, "persona", "When?"), line(6, "employee", e3)];
card = checkScorecard(answer([5, 4, 5], [[e1], [e2], [e3]]), rubric, full);
expect("full practice: scores kept", scores(card), [5, 4, 5]);

// Full practice, but one criterion has no quote at all: at most 2 there.
card = checkScorecard(answer([5, 4, 4], [[e1], [e2], []]), rubric, full);
expect("full practice: no quote capped at 2", scores(card), [5, 4, 2]);

// Low scores are never raised.
card = checkScorecard(answer([1, 2, 1], [[], [], []]), rubric, short);
expect("low scores unchanged", scores(card), [1, 2, 1]);

console.log(failed ? `${failed} check(s) failed.` : "All scorecard rules hold.");
process.exit(failed ? 1 : 0);
