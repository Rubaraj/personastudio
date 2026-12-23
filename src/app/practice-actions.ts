"use server";

import { redirect } from "next/navigation";
import { clientAs, readCurrentUser } from "@/lib/backend";
import { getMembership, getPersona, getPracticeSession, isUuid, listMessages, listSessions } from "@/lib/data";
import {
  NoAttemptsLeft,
  addMessage,
  createSession,
  loadPersonaForPractice,
  moveStatus,
  updateReplies,
} from "@/lib/practice-server";
import { openingLine } from "@/lib/roleplay";
import { scoreSession } from "@/lib/score-session";
import {
  MIN_CALL_SECONDS,
  VOICE_BUSY_AT,
  callMayBeLive,
  liveVoiceCalls,
  voiceConfigured,
  voiceLimitReason,
  voiceSecondsLeftToday,
} from "@/lib/voice";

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

  // Filtered in the database before the limit, so voice calls can't push it out of the list.
  const [unfinished] = await listSessions(user, { personaId, employeeId: user.id, status: "active", mode: "text", limit: 1 });
  if (unfinished) redirect(`/app/practice/${unfinished.id}`);

  const { data: allowed, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "turn" });
  if (error || !allowed) redirect(`/app/personas/${personaId}?notice=practice_limit`);

  const sessionId = await startSessionOrSay(membership.companyId, personaId, user.id, "text");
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

  const mine = await listSessions(user, { personaId, employeeId: user.id, status: "active", mode: "voice", limit: 10 });
  // A call that never connected (the page was closed, say) is still unused: use it.
  const unused = mine.find((s) => !s.relayStartedAt);
  if (unused) redirect(`/app/practice/${unused.id}`);
  // One session is one call. A call still within its time may be live in another tab: leave
  // it alone. One that is over and where the employee said nothing has nothing to score: mark
  // it empty (its minutes still count). Otherwise it stays in their attempts, where they can
  // still get its score.
  for (const old of mine) {
    if (old.voiceSeconds === null && callMayBeLive(old.relayStartedAt, old.callCapSeconds)) continue;
    const messages = await listMessages(user, old.id);
    if (messages.some((m) => m.speaker === "employee")) continue;
    await moveStatus(old.id, ["active"], "empty");
  }

  // The voice model takes a limited number of calls at once, across every company.
  if ((await liveVoiceCalls()) >= VOICE_BUSY_AT) redirect(`${back}?notice=voice_busy`);
  // Voice use is counted in minutes: the daily caps and the plan's minutes this month.
  if ((await voiceSecondsLeftToday(user.id)) < MIN_CALL_SECONDS) {
    const reason = await voiceLimitReason(user.id);
    redirect(`${back}?notice=${reason === "month" ? "voice_month_limit" : "voice_limit"}`);
  }

  const sessionId = await startSessionOrSay(membership.companyId, personaId, user.id, "voice");
  redirect(`/app/practice/${sessionId}`);
}

/** A new session, or back to the persona page with "no attempts left". */
async function startSessionOrSay(companyId: string, personaId: string, userId: string, mode: "text" | "voice") {
  try {
    return await createSession(companyId, personaId, userId, mode);
  } catch (e) {
    if (e instanceof NoAttemptsLeft) redirect(`/app/personas/${personaId}?notice=attempts_used`);
    throw e;
  }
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
  if (!session || session.employeeId !== user.id) {
    // Not found (or not theirs). Sessions where nothing was said used to be deleted, so an
    // old call page may still arrive to find one gone: say so on the persona page.
    const personaId = String(formData.get("personaId") ?? "");
    redirect(isUuid(personaId) ? `/app/personas/${personaId}?notice=practice_empty` : "/app");
  }
  const page = `/app/practice/${session.id}`;

  const transcript = await listMessages(user, session.id);
  const outcome = await scoreSession(session, transcript, async () => {
    const { data, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "score" });
    return !error && data === true;
  });
  if (outcome === "empty") redirect(`/app/personas/${session.personaId}?notice=practice_empty`);
  if (outcome === "limit") redirect(`${page}?notice=score_limit`);
  if (outcome === "failed") redirect(`${page}?notice=score_failed`);
  redirect(page); // scored, or being scored elsewhere: the page shows which
}
