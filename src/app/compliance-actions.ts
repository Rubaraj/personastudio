"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { clientAs, readCurrentUser } from "@/lib/backend";
import { getMembership, getPracticeSession, getScorecard, isUuid } from "@/lib/data";
import type { FormState } from "@/app/actions";
import { REASON_MAX } from "@/lib/compliance";

/**
 * An admin corrects one compliance verdict on a scorecard, with a reason. The AI's verdict
 * stays on the scorecard; the correction is saved alongside (who, when, why) and wins.
 * Row level security does the real check: only the session's company admins can write.
 */
export async function correctCompliance(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const membership = await getMembership(user);
  if (membership?.role !== "admin") return { error: "Only admins can correct a verdict." };

  const sessionId = String(formData.get("sessionId") ?? "");
  const ruleIndex = Number(formData.get("ruleIndex"));
  const verdict = String(formData.get("verdict") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!isUuid(sessionId) || !Number.isInteger(ruleIndex) || ruleIndex < 0 || ruleIndex > 5) {
    return { error: "That rule couldn't be found. Please reload the page." };
  }
  if (verdict !== "followed" && verdict !== "not_followed") return { error: "Choose Followed or Not followed." };
  if (!reason) return { error: "Say why you're changing it, so the employee and other admins can see." };
  if (reason.length > REASON_MAX) return { error: `Keep the reason under ${REASON_MAX} characters.` };

  // Read as the admin: RLS returns the session only within their own company.
  const session = await getPracticeSession(user, sessionId);
  const card = session ? await getScorecard(user, sessionId) : null;
  if (!session || !card?.compliance || ruleIndex >= card.compliance.length) {
    return { error: "That rule couldn't be found. Please reload the page." };
  }

  // Change an earlier correction if there is one; otherwise add one. (The column grants allow
  // exactly these writes: the database sets the time of a new correction itself.)
  const db = clientAs(user);
  const updated = await db
    .from("compliance_reviews")
    .update({ verdict, reason, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("session_id", sessionId)
    .eq("rule_index", ruleIndex)
    .select("session_id");
  let error = updated.error;
  if (!error && (updated.data ?? []).length === 0) {
    ({ error } = await db.from("compliance_reviews").insert({
      session_id: sessionId,
      company_id: session.companyId,
      rule_index: ruleIndex,
      verdict,
      reason,
      reviewed_by: user.id,
    }));
  }
  if (error) {
    console.error("compliance correction failed", error.code);
    return { error: "We couldn't save the correction. Please try again." };
  }
  refresh();
  return { ok: "Correction saved." };
}
