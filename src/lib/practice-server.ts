import "server-only";

import { serviceClient } from "@/lib/backend";
import type { PracticeSession } from "@/lib/data";
import { toDraft, type Criterion } from "@/lib/personas";
import type { Speaker } from "@/lib/practice";

// Server-side writes for practice. These use serviceClient(), which bypasses row level
// security, so every caller must first prove access with the user's own client
// (getPracticeSession / getPersona), and pass in the session or persona that check returned.

export type PersonaForPractice = {
  title: string;
  personaName: string;
  personaRole: string;
  briefing: string;
  rubric: Criterion[];
  instructions: string; // hidden: server only
};

/** A persona with its hidden instructions, for playing and scoring it. */
export async function loadPersonaForPractice(
  personaId: string,
  companyId: string,
): Promise<PersonaForPractice | null> {
  const db = serviceClient();
  const [persona, secret] = await Promise.all([
    db
      .from("personas")
      .select("title, persona_name, persona_role, briefing, rubric")
      .eq("id", personaId)
      .eq("company_id", companyId)
      .maybeSingle(),
    db
      .from("persona_secrets")
      .select("instructions")
      .eq("persona_id", personaId)
      .eq("company_id", companyId)
      .maybeSingle(),
  ]);
  if (persona.error || secret.error) throw new Error("Could not load the persona to play");
  if (!persona.data) return null;
  return {
    title: persona.data.title,
    personaName: persona.data.persona_name,
    personaRole: persona.data.persona_role,
    briefing: persona.data.briefing,
    rubric: toDraft({ rubric: persona.data.rubric }).rubric,
    instructions: secret.data?.instructions ?? "",
  };
}

/** Starts a session for an employee whose access to the persona was already checked. */
export async function createSession(companyId: string, personaId: string, employeeId: string) {
  const { data, error } = await serviceClient()
    .from("practice_sessions")
    .insert({ company_id: companyId, persona_id: personaId, employee_id: employeeId, mode: "text" })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Could not start the session: ${error?.code ?? ""}`);
  return data.id;
}

/**
 * Adds one line to a transcript. Returns false if that position is already taken (two
 * messages sent at once), so the caller can refuse the second one.
 */
export async function addMessage(session: PracticeSession, seq: number, speaker: Speaker, text: string) {
  const { error } = await serviceClient().from("messages").insert({
    session_id: session.id,
    company_id: session.companyId,
    employee_id: session.employeeId,
    seq,
    speaker,
    text,
  });
  if (error?.code === "23505") return false;
  if (error) throw new Error(`Could not save the message: ${error.code ?? ""}`);
  return true;
}

/** Recounts the persona's replies and stores the number on the session. */
export async function updateReplies(session: PracticeSession) {
  const db = serviceClient();
  const { count } = await db
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("session_id", session.id)
    .eq("speaker", "persona");
  const replies = count ?? 0;
  await db.from("practice_sessions").update({ replies }).eq("id", session.id);
  return replies;
}

/**
 * Changes a session's status, only if it is in one of the `from` states (and, with
 * `endedBefore`, only if it ended before then). True if it changed. Two requests racing
 * for the same change can't both win, so a double-clicked End scores once.
 */
export async function moveStatus(
  sessionId: string,
  from: PracticeSession["status"][],
  to: PracticeSession["status"],
  extra: { ended_at?: string } = {},
  endedBefore?: string,
) {
  let query = serviceClient()
    .from("practice_sessions")
    .update({ status: to, ...extra })
    .eq("id", sessionId)
    .in("status", from);
  if (endedBefore) query = query.lt("ended_at", endedBefore);
  const { data, error } = await query.select("id");
  if (error) throw new Error(`Could not update the session: ${error.code ?? ""}`);
  return (data ?? []).length > 0;
}
