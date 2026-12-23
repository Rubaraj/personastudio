// Checks the app's own scoring caps on hand-made AI answers (no AI calls, runs in CI):
// a criterion with no real quote scores at most 2; a practice with fewer than 3 employee
// replies scores at most 3 per criterion; a full practice keeps the AI's scores.
// Compliance: a verdict that needs a quote only stands with words the employee really said,
// anything unclear needs review, and admin corrections decide the session's Pass / Fail.
//   node scripts/scorecard-rules.mjs
import { checkCompliance, checkScorecard, scoreSchema, scoringPrompt } from "../src/lib/scoring-core.ts";
import { applyReviews, complianceStatus, statusSummary, toResults } from "../src/lib/compliance.ts";
import {
  CALL_MINUTES,
  EMPTY_DRAFT,
  attemptLimit,
  attemptsText,
  draftProblem,
  toCallMinutes,
  toMaxAttempts,
  withoutRepeats,
} from "../src/lib/personas.ts";
import { isFull, limitText, lowMinutesText, minutesText, resetText } from "../src/lib/plans.ts";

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

// Issue #54: quotes the way the model may copy them from the transcript still count.
card = checkScorecard(answer([5, 4, 5], [[`EMPLOYEE E1: ${e1}`], [`"E2: ${e2}"`], [`E3: "${e3}"`]]), rubric, full);
expect("quotes with the transcript's label or quote marks count", scores(card), [5, 4, 5]);
expect("their label is removed", card.criteria.map((c) => c.evidence[0]), [e1, e2, e3]);
// Words stitched from two different replies were never said: no real quote, at most 2.
card = checkScorecard(answer([5, 4, 5], [["arrived cracked too. I'll process your refund"], [e2], [e3]]), rubric, full);
expect("a quote spanning two replies isn't evidence", scores(card), [2, 4, 5]);
// A missing score is an error (the server retries), never a silent 1; "4" as text is fine.
let threw = false;
try { checkScorecard(answer([null, 4, 5], [[e1], [e2], [e3]]), rubric, full); } catch { threw = true; }
expect("a null score is refused, not turned into 1", threw, true);
threw = false;
try { checkScorecard(answer(["", 4, 5], [[e1], [e2], [e3]]), rubric, full); } catch { threw = true; }
expect("an empty score is refused", threw, true);
card = checkScorecard(answer(["4", 4, 5], [[e1], [e2], [e3]]), rubric, full);
expect("a score written as text still counts", scores(card), [4, 4, 5]);

// ---------------------------------------------------------------------------
// Compliance
// ---------------------------------------------------------------------------
const rules = [
  { text: "Tell the customer the call is recorded", kind: "must_say", tip: "Say it in your first reply." },
  { text: "Never promise a refund date", kind: "must_not_say", tip: "Say you'll confirm the date by email." },
];
const recorded = "Just so you know, this call is recorded for training.";
const promise = "You'll definitely have the refund by Friday.";
const negation = "I can't promise a date yet, but I'll email you today.";
const talk = (...employeeLines) => [
  line(1, "persona", "This call is recorded, right? I want my refund by Friday."),
  ...employeeLines.map((t, i) => line(i + 2, "employee", t)),
];
const verdicts = (results) => results.map((r) => r.verdict);
const ai = (...items) => items.map(([verdict, quote], i) => ({ rule: `R${i + 1}`, verdict, quote, note: "ok" }));

expect("no rules: no compliance section", checkCompliance(ai(["followed", ""]), [], talk(recorded)), null);

let res = checkCompliance(ai(["followed", recorded], ["not_followed", promise]), rules, talk(recorded, promise));
expect("real quotes: verdicts stand", verdicts(res), ["followed", "not_followed"]);
expect("real quotes: quotes kept", res.map((r) => r.quote), [recorded, promise]);
expect("one rule broken: Fail", complianceStatus(res), "fail");
expect("summary text for a fail", statusSummary(res), "Fail, 1 rule not followed");
expect("rule copied as it was", [res[1].text, res[1].kind, res[1].tip], [rules[1].text, rules[1].kind, rules[1].tip]);

// Issue #54: rule ids written out ("R2. MUST NOT SAY: …", "Rule 1: …"), in another order,
// and a quote with the transcript's label.
res = checkCompliance([
  { rule: "R2. MUST NOT SAY: Never promise a refund date", verdict: "not_followed", quote: promise, note: "" },
  { rule: "Rule 1: Tell the customer", verdict: "followed", quote: `EMPLOYEE E1: "${recorded}"`, note: "" },
], rules, talk(recorded, promise));
expect("rule ids written out are matched to their rule", verdicts(res), ["followed", "not_followed"]);
expect("a labelled quote is kept, without its label", res[0].quote, recorded);

res = checkCompliance(ai(["followed", "this call is recorded"], ["not_followed", "refund by Friday"]), rules, talk(negation));
expect("quotes only the persona said: needs review", verdicts(res), ["needs_review", "needs_review"]);

res = checkCompliance(ai(["followed", "I told them it was recorded"], ["followed", ""]), rules, talk(negation));
expect("made-up quote on a must say: needs review", verdicts(res), ["needs_review", "followed"]);
expect("must not say with no quote: followed", res[1].quote, null);

res = checkCompliance(ai(["followed", recorded], ["followed", ""]), rules, talk(recorded, negation));
expect("negation follows the rule: Pass", complianceStatus(res), "pass");
expect("summary text for a pass", statusSummary(res), "Pass (2 of 2)");

res = checkCompliance(ai(["unsure", ""], ["followed", ""]), rules, talk(negation));
expect("unsure: needs review", verdicts(res), ["needs_review", "followed"]);
expect("needs review beats pass", complianceStatus(res), "review");

expect("missing answer: every rule needs review", verdicts(checkCompliance(undefined, rules, talk(recorded))), ["needs_review", "needs_review"]);
expect("answer as JSON text is read", verdicts(checkCompliance(JSON.stringify(ai(["followed", recorded], ["followed", ""])), rules, talk(recorded))), ["followed", "followed"]);

res = checkCompliance(ai(["not_followed", ""], ["followed", ""]), rules, talk(negation));
expect("must say not said: not followed, no quote", [res[0].verdict, res[0].quote], ["not_followed", null]);

// Admin corrections: the AI's verdict is kept, the correction decides.
const shown = applyReviews(res, [{ ruleIndex: 0, verdict: "followed", reason: "Said it before the call", reviewedAt: "2026-12-17T10:00:00Z" }]);
expect("correction changes the verdict", verdicts(shown), ["followed", "followed"]);
expect("AI verdict kept alongside", shown[0].aiVerdict, "not_followed");
expect("corrected session passes", complianceStatus(shown), "pass");
expect("uncorrected rule has no correction", shown[1].correction, null);

// Saved rows round-trip; old scorecards have none.
expect("saved results read back", verdicts(toResults(JSON.parse(JSON.stringify(res)))), ["not_followed", "followed"]);
expect("old scorecard: no compliance", toResults(null), null);

// The full scorecard carries compliance; the prompt and schema ask for it only with rules.
card = checkScorecard({ ...answer([4, 4, 4], [[e1], [e2], [e3]]), compliance: ai(["followed", e1], ["followed", ""]) }, rubric, full, rules);
expect("scorecard: overall % ignores compliance", card.overallPct, 80);
expect("scorecard: compliance results included", verdicts(card.compliance), ["followed", "followed"]);
expect("scorecard without rules: compliance null", checkScorecard(answer([4, 4, 4], [[e1], [e2], [e3]]), rubric, full).compliance, null);
const input = { title: "t", personaName: "Sam", personaRole: "Customer", briefing: "b", instructions: "i", rubric, transcript: full };
expect("prompt without rules has no compliance", scoringPrompt(input).includes("Compliance rules"), false);
expect("prompt with rules lists them", scoringPrompt({ ...input, rules }).includes("R2. MUST NOT SAY: Never promise a refund date"), true);
expect("schema asks for compliance only with rules", [scoreSchema(false).required.includes("compliance"), scoreSchema(true).required.includes("compliance")], [false, true]);

// Issue #49: each criterion and each rule needs its own name, matched case and spacing aside.
const draft = { ...EMPTY_DRAFT, title: "Refund", personaName: "Emily", personaRole: "Customer", briefing: "b", instructions: "i" };
const crit = (name) => ({ name, description: "" });
const rul = (text, kind = "must_say") => ({ text, kind, tip: "" });
expect("draft: own names save", draftProblem({ ...draft, rubric: [crit("Empathy"), crit("Ownership")] }), null);
expect("draft: a repeated criterion name is refused",
  draftProblem({ ...draft, rubric: [crit("Empathy"), crit("Ownership"), crit(" empathy ")] }),
  "Two scoring criteria are called “ empathy ”. Give each one its own name.");
expect("draft: a repeated rule is refused, whatever its kind",
  draftProblem({ ...draft, rubric: [crit("Empathy")], compliance: [rul("Say the call is recorded"), rul("Say the call  is RECORDED", "must_not_say")] }),
  "The rule “Say the call  is RECORDED” is listed twice. Remove one.");
// Issue #56: a blank call length is the default, not 1 minute.
expect("call length: blank means the default", [toCallMinutes(""), toCallMinutes("  "), toCallMinutes(null)], [CALL_MINUTES.default, CALL_MINUTES.default, CALL_MINUTES.default]);
expect("call length: 0 is still 1 minute, 25 stays 25", [toCallMinutes("0"), toCallMinutes("25"), toCallMinutes(9999)], [1, 25, 600]);

// Attempt limits: blank or 0 is unlimited (null), otherwise 1 to 50.
expect("attempts: blank, 0 and nonsense are unlimited", [toMaxAttempts(""), toMaxAttempts("0"), toMaxAttempts("abc"), toMaxAttempts(null)], [null, null, null, null]);
expect("attempts: 3 stays 3, 2.6 rounds, 999 caps at 50", [toMaxAttempts("3"), toMaxAttempts(2.6), toMaxAttempts("999")], [3, 3, 50]);
expect("attempts: a person's own number beats the persona's", [
  attemptLimit({ maxAttempts: 5 }, { maxAttempts: 2 }),
  attemptLimit({ maxAttempts: null }, { maxAttempts: 2 }),
  attemptLimit(undefined, { maxAttempts: null }),
], [5, 2, null]);
expect("attempts: the words", [attemptsText(2, 3), attemptsText(1, 1), attemptsText(4, 3), attemptsText(9, null)],
  ["2 of 3 attempts used", "1 of 1 attempt used", "3 of 3 attempts used", null]);
expect("plans: the words", [limitText(4, 5, "person", "people"), limitText(1, 1, "persona", "personas"), limitText(7, null, "person", "people"), limitText(1, null, "person", "people")],
  ["4 of 5 people", "1 of 1 persona", "7 people", "1 person"]);
expect("plans: full at or over the limit, never when unlimited", [isFull(4, 5), isFull(5, 5), isFull(6, 5), isFull(99, null)], [false, true, true, false]);
expect("usage: minutes used", [minutesText(240, 10), minutesText(29, 10), minutesText(60, 1), minutesText(3590, null), minutesText(60, null)],
  ["4 of 10 minutes", "0 of 10 minutes", "1 of 1 minute", "60 minutes", "1 minute"]);
expect("usage: monthly minutes start again on the 1st (UTC)", [resetText(new Date("2026-12-23T12:00:00Z")), resetText(new Date("2027-01-31T23:59:00Z"))], ["Jan 1", "Feb 1"]);
expect("usage: a heads-up only when minutes are short but not gone", [
  lowMinutesText(200, 10, "month"), lowMinutesText(61, 3, "day"), lowMinutesText(30, 10, "month"), lowMinutesText(600, 10, "month"), lowMinutesText(400, 3, "day"),
], ["3 voice minutes left this month.", "1 voice minute left today.", null, null, null]);
const cleaned = withoutRepeats({ ...draft, rubric: [crit("Tone"), crit("TONE"), crit("Pace")], compliance: [rul("A"), rul("a")] });
expect("AI draft: later repeats dropped", [cleaned.rubric.map((c) => c.name), cleaned.compliance.map((r) => r.text)], [["Tone", "Pace"], ["A"]]);

// A rubric saved before that, with "Empathy" twice: each copy takes its own score, in order.
const twinRubric = [rubric[0], rubric[0], rubric[2]];
const twinAnswer = { ...answer([4, 2, 5], [[e1], [e1], [e3]]), criteria: twinRubric.map((c, i) => ({ name: c.name, score: [4, 2, 5][i], evidence: [[e1], [e1], [e3]][i], feedback: `f${i}` })) };
card = checkScorecard(twinAnswer, twinRubric, full);
expect("repeated name: each copy keeps its own score", [scores(card), card.criteria.map((c) => c.feedback)], [[4, 2, 5], ["f0", "f1", "f2"]]);

console.log(failed ? `${failed} check(s) failed.` : "All scorecard rules hold.");
process.exit(failed ? 1 : 0);
