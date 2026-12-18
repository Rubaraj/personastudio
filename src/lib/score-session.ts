import "server-only";

import { serviceClient } from "@/lib/backend";
import type { PracticeSession } from "@/lib/data";
import type { ChatMessage } from "@/lib/practice";
import { loadPersonaForPractice, moveStatus } from "@/lib/practice-server";
import { scoreConversation } from "@/lib/scoring";

export type ScoreOutcome =
  | "scored" // a scorecard exists now (made here, or already there)
  | "empty" // the employee never spoke: the session is marked empty instead
  | "busy" // someone else is scoring it right now (another tab, or the server after a call)
  | "limit" // the daily scoring limit is used up
  | "failed"; // the AI or the save failed; it can be retried

/**
 * Ends a session and scores it, on the server. Used by the "Get my score" button (as the
 * signed-in employee) and by the voice relay's end-of-call report (no browser needed), so a
 * dropped call is still scored. A session is only ever scored once: the status change from
 * active to scoring is the lock.
 *
 * Callers must first prove access (the employee's own session, or a request from the relay),
 * and pass `charge`, which takes one scorecard from the employee's daily AI limit.
 */
export async function scoreSession(
  session: PracticeSession,
  transcript: ChatMessage[],
  charge: () => Promise<boolean>,
): Promise<ScoreOutcome> {
  if (session.status === "scored") return "scored";
  if (session.status === "empty") return "empty";

  if (!transcript.some((m) => m.speaker === "employee")) {
    // Nothing to score: mark it empty rather than give a meaningless score. It isn't deleted,
    // so the voice minutes a call used still count against the day's budget.
    await moveStatus(session.id, ["active"], "empty");
    return "empty";
  }

  // Claim the session for scoring. A double click, a second tab or the relay's report finds it
  // already claimed. The lock has its own time (scoring_started_at), so ended_at stays the
  // conversation's real end. A lock older than 2 minutes (a crash mid-way) can be taken over.
  const now = new Date().toISOString();
  const lock = { scoring_started_at: now };
  const claimed =
    (await moveStatus(session.id, ["active", "score_failed"], "scoring", {
      set: { ended_at: session.endedAt ?? now, ...lock },
    })) ||
    (await moveStatus(session.id, ["scoring"], "scoring", {
      set: lock,
      scoringStartedBefore: new Date(Date.now() - 120_000).toISOString(),
    }));
  if (!claimed) return "busy";
  // Giving up only counts while the lock is still ours: if another request took it over
  // meanwhile, its scoring goes on.
  const ours = { scoringStartedAt: now };

  if (!(await charge().catch(() => false))) {
    await moveStatus(session.id, ["scoring"], "score_failed", ours);
    return "limit";
  }

  try {
    const persona = await loadPersonaForPractice(session.personaId, session.companyId);
    if (!persona) throw new Error("persona gone");
    const result = await scoreConversation({ ...persona, transcript });
    const db = serviceClient();
    const { error: saveError } = await db.from("scorecards").insert({
      session_id: session.id,
      company_id: session.companyId,
      employee_id: session.employeeId,
      persona_id: session.personaId,
      overall_pct: result.overallPct,
      criteria: result.criteria,
      summary: result.summary,
      tips: result.tips,
      compliance: result.compliance,
      model: result.model,
    });
    if (saveError && saveError.code !== "23505") throw new Error(`save failed ${saveError.code}`);
    // A scorecard exists (this one, or one saved meanwhile): scored, whoever holds the lock.
    // Even after a stale takeover failed meanwhile: this attempt ran past the lock's 2 minutes,
    // another took over and gave up ("score_failed"), then this one saved the card.
    await moveStatus(session.id, ["scoring", "score_failed"], "scored");
    // The first attempt at or above the persona's pass mark completes the assignment, if any.
    if (result.overallPct >= persona.passMark) {
      await db
        .from("assignments")
        .update({ completed_at: now })
        .eq("persona_id", session.personaId)
        .eq("employee_id", session.employeeId)
        .is("completed_at", null);
    }
    return "scored";
  } catch (e) {
    console.error("scoring failed", e instanceof Error ? e.message : "unknown");
    await moveStatus(session.id, ["scoring"], "score_failed", ours);
    return "failed";
  }
}
