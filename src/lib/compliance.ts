// Compliance results: shapes, the session's Pass / Fail, and admin corrections. No server or
// framework imports, so the scorer, the scorecard, the team report and the test scripts all
// use exactly this code.
import type { ComplianceRule } from "./personas";

/** The longest reason an admin can give when correcting a verdict (the database agrees). */
export const REASON_MAX = 300;

export type ComplianceVerdict = "followed" | "not_followed" | "needs_review";
export const VERDICTS: readonly ComplianceVerdict[] = ["followed", "not_followed", "needs_review"];

export const VERDICT_LABEL: Record<ComplianceVerdict, string> = {
  followed: "Followed",
  not_followed: "Not followed",
  needs_review: "Needs review",
};

/** One rule's result, as saved on the scorecard. The rule is copied as it was when scored. */
export type ComplianceResult = ComplianceRule & {
  verdict: ComplianceVerdict;
  /** The employee's exact words that show it, or null. */
  quote: string | null;
  /** One sentence on why, from the coach. */
  note: string;
};

/** An admin's correction of one rule's verdict. */
export type ComplianceReview = {
  ruleIndex: number;
  verdict: "followed" | "not_followed";
  reason: string;
  reviewedAt: string;
};

/** A result as shown: the verdict after any correction, with the AI's own kept alongside. */
export type ComplianceShown = ComplianceResult & {
  aiVerdict: ComplianceVerdict;
  correction: { reason: string; reviewedAt: string } | null;
};

export type ComplianceStatus = "pass" | "fail" | "review";

export const STATUS_TEXT: Record<ComplianceStatus, string> = {
  pass: "Pass",
  fail: "Fail",
  review: "Needs review",
};

/** Results from a database row (untrusted shape), or null when the session had no rules. */
export function toResults(value: unknown): ComplianceResult[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.map((v) => {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return {
      text: typeof o.text === "string" ? o.text : "",
      kind: o.kind === "must_not_say" ? "must_not_say" : "must_say",
      tip: typeof o.tip === "string" ? o.tip : "",
      verdict: VERDICTS.includes(o.verdict as ComplianceVerdict) ? (o.verdict as ComplianceVerdict) : "needs_review",
      quote: typeof o.quote === "string" && o.quote ? o.quote : null,
      note: typeof o.note === "string" ? o.note : "",
    };
  });
}

/** Applies admin corrections. The last correction for a rule wins. */
export function applyReviews(results: ComplianceResult[], reviews: ComplianceReview[]): ComplianceShown[] {
  return results.map((r, i) => {
    const review = reviews.filter((v) => v.ruleIndex === i).at(-1);
    return {
      ...r,
      aiVerdict: r.verdict,
      verdict: review ? review.verdict : r.verdict,
      correction: review ? { reason: review.reason, reviewedAt: review.reviewedAt } : null,
    };
  });
}

/** The session's result: any rule not followed is a Fail; then any unclear one needs review. */
export function complianceStatus(results: { verdict: ComplianceVerdict }[] | null): ComplianceStatus | null {
  if (!results || results.length === 0) return null;
  if (results.some((r) => r.verdict === "not_followed")) return "fail";
  if (results.some((r) => r.verdict === "needs_review")) return "review";
  return "pass";
}

/** "Pass (3 of 3)", "Fail, 1 rule not followed", "Needs review, 2 rules". */
export function statusSummary(results: { verdict: ComplianceVerdict }[]) {
  const status = complianceStatus(results);
  const count = (v: ComplianceVerdict) => results.filter((r) => r.verdict === v).length;
  const rules = (n: number) => `${n} rule${n === 1 ? "" : "s"}`;
  if (status === "fail") return `Fail, ${rules(count("not_followed"))} not followed`;
  if (status === "review") return `Needs review, ${rules(count("needs_review"))}`;
  return `Pass (${count("followed")} of ${results.length})`;
}
