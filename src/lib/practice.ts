// Practice shapes and limits shared by the chat (browser) and the server.
// The server enforces every limit; the browser uses them for friendly messages.
import type { ComplianceShown } from "./compliance";

/** A session ends after this many persona replies (the opening line counts). */
export const MAX_REPLIES = 20;
/** The longest single message an employee can send. */
export const MAX_EMPLOYEE_CHARS = 800;

export type Speaker = "persona" | "employee";
// "empty": the employee never spoke, so there was nothing to score. Kept (not deleted) so a
// call's voice minutes still count; left out of every list.
export type SessionStatus = "active" | "scoring" | "scored" | "score_failed" | "empty";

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
  /** Compliance rules and how each went, after any admin correction; null when none. */
  compliance: ComplianceShown[] | null;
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

/** A call needs at least this much of today's voice minutes left to start. */
export const MIN_CALL_SECONDS = 60;
/** The limit of a call that connected before calls had their own (a relay that couldn't renew). */
export const OLD_RELAY_MAX_SECONDS = 420;

/**
 * A voice call that has connected is over once the relay has recorded its length, or 2
 * minutes after its own limit (for the goodbye and the relay's report), even if it was never
 * scored: one session is one call.
 */
export function callIsOver(
  s: { mode: string; relayStartedAt: string | null; voiceSeconds: number | null; callCapSeconds: number | null },
  now = Date.now(),
) {
  if (s.mode !== "voice" || s.relayStartedAt === null) return false;
  const limit = ((s.callCapSeconds ?? OLD_RELAY_MAX_SECONDS) + 120) * 1000;
  return s.voiceSeconds !== null || now - Date.parse(s.relayStartedAt) > limit;
}
