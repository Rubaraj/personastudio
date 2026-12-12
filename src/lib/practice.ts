// Practice shapes and limits shared by the chat (browser) and the server.
// The server enforces every limit; the browser uses them for friendly messages.

/** A session ends after this many persona replies (the opening line counts). */
export const MAX_REPLIES = 20;
/** The longest single message an employee can send. */
export const MAX_EMPLOYEE_CHARS = 800;

export type Speaker = "persona" | "employee";
export type SessionStatus = "active" | "scoring" | "scored" | "score_failed";

export type ChatMessage = { seq: number; speaker: Speaker; text: string };

export type CriterionScore = {
  name: string;
  score: number; // 1 to 5
  evidence: string[]; // the employee's exact words
  feedback: string;
};

export type Scorecard = {
  overallPct: number;
  criteria: CriterionScore[];
  summary: string;
  tips: string[];
  createdAt: string;
};

/**
 * One line the turn route streams to the browser (newline-delimited JSON).
 * `replace` swaps everything shown so far for new text (the leak guard uses it).
 */
export type TurnEvent =
  | { t: "delta"; text: string }
  | { t: "replace"; text: string }
  | { t: "done"; replies: number }
  | { t: "error"; message: string };

/** A short label for an overall score. */
export function scoreLabel(pct: number) {
  if (pct >= 80) return "Strong";
  if (pct >= 60) return "Solid";
  if (pct >= 40) return "Developing";
  return "Needs work";
}

/** A date-time as "Dec 12, 2026, 3:04 PM". */
export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}
