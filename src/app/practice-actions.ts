"use server";

import { redirect } from "next/navigation";
import { clientAs, readCurrentUser, serviceClient } from "@/lib/backend";
import { getMembership, getPersona, getPracticeSession, isUuid, listMessages, listSessions } from "@/lib/data";
import {
  addMessage,
  createSession,
  loadPersonaForPractice,
  moveStatus,
  updateReplies,
} from "@/lib/practice-server";
import { openingLine } from "@/lib/roleplay";
import { scoreConversation } from "@/lib/scoring";
import { VOICE_BUSY_AT, liveVoiceCalls, voiceConfigured } from "@/lib/voice";

/**
 * Starts a text practice session with a persona, and the persona's opening line. If the
 * user already has an unfinished session with this persona, it opens that one instead.
 */
export async function startPractice(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const personaId = String(formData.get("personaId") ?? "");
  if (!isUuid(personaId)) redirect("/app");

  // Access check as the user: row level security hides other companies' personas, and
  // archived ones from employees.
  const [membership, persona] = await Promise.all([getMembership(user), getPersona(user, personaId)]);
  if (!membership || !persona || persona.archived) redirect("/app");

  const unfinished = (await listSessions(user, { personaId, employeeId: user.id, limit: 5 })).find(
    (s) => s.status === "active" && s.mode === "text",
  );
  if (unfinished) redirect(`/app/practice/${unfinished.id}`);

  const { data: allowed, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "turn" });
  if (error || !allowed) redirect(`/app/personas/${personaId}?notice=practice_limit`);

  const sessionId = await createSession(membership.companyId, personaId, user.id);
  try {
    const toPlay = await loadPersonaForPractice(personaId, membership.companyId);
    if (toPlay) {
      const session = await getPracticeSession(user, sessionId);
      if (session && (await addMessage(session, 0, "persona", await openingLine(toPlay)))) {
        await updateReplies(session);
      }
    }
  } catch (e) {
    // The chat still opens; the employee can speak first instead.
    console.error("opening line failed", e instanceof Error ? e.name : "unknown");
  }
  redirect(`/app/practice/${sessionId}`);
}

/**
 * Starts a voice practice call with a persona (or reopens the user's unfinished one). The
 * page then asks for a call link; the persona speaks first once the call connects.
 */
export async function startVoicePractice(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const personaId = String(formData.get("personaId") ?? "");
  if (!isUuid(personaId)) redirect("/app");
  const back = `/app/personas/${personaId}`;

  const [membership, persona] = await Promise.all([getMembership(user), getPersona(user, personaId)]);
  if (!membership || !persona || persona.archived) redirect("/app");
  if (!voiceConfigured()) redirect(`${back}?notice=voice_unavailable`);

  const mine = (await listSessions(user, { personaId, employeeId: user.id, limit: 10 })).filter(
    (s) => s.status === "active" && s.mode === "voice",
  );
  // A call that never connected (the page was closed, say) is still unused: use it.
  const unused = mine.find((s) => !s.relayStartedAt);
  if (unused) redirect(`/app/practice/${unused.id}`);
  // One session is one call, so a call that connected and was never scored is over. If the
  // employee said nothing, there's nothing to score: clear it away. Otherwise it stays in
  // their attempts, where they can still get its score.
  for (const old of mine) {
    const messages = await listMessages(user, old.id);
    if (messages.some((m) => m.speaker === "employee")) continue;
    await serviceClient()
      .from("practice_sessions")
      .delete()
      .eq("id", old.id)
      .eq("employee_id", user.id)
      .eq("mode", "voice")
      .eq("status", "active");
  }

  // The voice model takes a limited number of calls at once, across every company.
  if ((await liveVoiceCalls()) >= VOICE_BUSY_AT) redirect(`${back}?notice=voice_busy`);
  const { data: allowed, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "voice" });
  if (error || !allowed) redirect(`${back}?notice=voice_limit`);

  const sessionId = await createSession(membership.companyId, personaId, user.id, "voice");
  redirect(`/app/practice/${sessionId}`);
}

/**
 * Ends a session and scores it (also retries a failed scoring). Only the employee who
 * practised can do this, and a session is only ever scored once.
 */
export async function endPractice(formData: FormData) {
  const user = await readCurrentUser();
  if (!user) redirect("/signin");
  const sessionId = String(formData.get("sessionId") ?? "");
  const session = await getPracticeSession(user, sessionId);
  if (!session || session.employeeId !== user.id) redirect("/app");
  const page = `/app/practice/${session.id}`;
  if (session.status === "scored") redirect(page);

  const transcript = await listMessages(user, session.id);
  if (!transcript.some((m) => m.speaker === "employee")) {
    // Nothing to score: drop the empty session rather than give a meaningless score.
    if (await moveStatus(session.id, ["active"], "scoring")) {
      await serviceClient().from("practice_sessions").delete().eq("id", session.id).eq("status", "scoring");
    }
    redirect(`/app/personas/${session.personaId}?notice=practice_empty`);
  }

  // Claim the session for scoring. A double click, or a second tab, finds it already claimed.
  // A session stuck in "scoring" for 2 minutes (a crash mid-way) can be claimed again.
  const now = new Date().toISOString();
  const claimed =
    (await moveStatus(session.id, ["active", "score_failed"], "scoring", { ended_at: session.endedAt ?? now })) ||
    (await moveStatus(session.id, ["scoring"], "scoring", { ended_at: now }, new Date(Date.now() - 120_000).toISOString()));
  if (!claimed) redirect(page);

  const { data: allowed, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "score" });
  if (error || !allowed) {
    await moveStatus(session.id, ["scoring"], "score_failed");
    redirect(`${page}?notice=score_limit`);
  }

  let scored = false;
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
      model: result.model,
    });
    if (saveError && saveError.code !== "23505") throw new Error(`save failed ${saveError.code}`);
    await moveStatus(session.id, ["scoring"], "scored");
    // The first scored session completes the assignment, if there is one.
    await db
      .from("assignments")
      .update({ completed_at: now })
      .eq("persona_id", session.personaId)
      .eq("employee_id", session.employeeId)
      .is("completed_at", null);
    scored = true;
  } catch (e) {
    console.error("scoring failed", e instanceof Error ? e.message : "unknown");
    await moveStatus(session.id, ["scoring"], "score_failed");
  }
  redirect(scored ? page : `${page}?notice=score_failed`);
}
