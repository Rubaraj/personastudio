import "server-only";

import { serviceClient } from "@/lib/backend";
import type { PracticeSession } from "@/lib/data";
import {
  DIFFICULTIES,
  isVoice,
  toCallMinutes,
  toDraft,
  toPassMark,
  toRules,
  type ComplianceRule,
  type Criterion,
  type Difficulty,
  type Voice,
} from "@/lib/personas";
import type { Speaker } from "@/lib/practice";

// Server-side writes for practice. These use serviceClient(), which bypasses row level
// security, so every caller must first prove access with the user's own client
// (getPracticeSession / getPersona), and pass in the session or persona that check returned.

export type PersonaForPractice = {
  title: string;
  voice: Voice;
  difficulty: Difficulty;
  callMinutes: number;
  /** The overall score (%) that completes an assignment. */
  passMark: number;
  personaName: string;
  personaRole: string;
  briefing: string;
  rubric: Criterion[];
  /** Compliance rules, for scoring. Public: employees see them on the briefing. */
  rules: ComplianceRule[];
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
      .select("title, persona_name, persona_role, briefing, rubric, compliance, voice, difficulty, call_minutes, pass_mark")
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
    voice: isVoice(persona.data.voice) ? persona.data.voice : "tiffany",
    difficulty: DIFFICULTIES.includes(persona.data.difficulty as Difficulty) ? (persona.data.difficulty as Difficulty) : "medium",
    callMinutes: toCallMinutes(persona.data.call_minutes),
    passMark: toPassMark(persona.data.pass_mark),
    personaName: persona.data.persona_name,
    personaRole: persona.data.persona_role,
    briefing: persona.data.briefing,
    rubric: toDraft({ rubric: persona.data.rubric }).rubric,
    rules: toRules(persona.data.compliance),
    instructions: secret.data?.instructions ?? "",
  };
}

/** The database refused a new session: the employee has used all their attempts. */
export class NoAttemptsLeft extends Error {
  constructor() {
    super("no attempts left");
    this.name = "NoAttemptsLeft";
  }
}

/**
 * Starts a session for an employee whose access to the persona was already checked. Throws
 * NoAttemptsLeft when their attempt limit is reached (the database checks it).
 */
export async function createSession(
  companyId: string,
  personaId: string,
  employeeId: string,
  mode: "text" | "voice" = "text",
) {
  const { data, error } = await serviceClient()
    .from("practice_sessions")
    .insert({ company_id: companyId, persona_id: personaId, employee_id: employeeId, mode })
    .select("id")
    .single();
  if (error?.message?.includes("no attempts left")) throw new NoAttemptsLeft();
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
 * Changes a session's status, only if it is in one of the `from` states. True if it changed.
 * Two requests racing for the same change can't both win, so a double-clicked End scores once.
 * `set` writes more columns with it. For the scoring lock: `scoringStartedBefore` only takes
 * a lock older than then, and `scoringStartedAt` only acts while the lock is still that one.
 */
export async function moveStatus(
  sessionId: string,
  from: PracticeSession["status"][],
  to: PracticeSession["status"],
  opts: {
    set?: { ended_at?: string; scoring_started_at?: string };
    scoringStartedBefore?: string;
    scoringStartedAt?: string;
  } = {},
) {
  let query = serviceClient()
    .from("practice_sessions")
    .update({ status: to, ...opts.set })
    .eq("id", sessionId)
    .in("status", from);
  if (opts.scoringStartedBefore) query = query.lt("scoring_started_at", opts.scoringStartedBefore);
  if (opts.scoringStartedAt) query = query.eq("scoring_started_at", opts.scoringStartedAt);
  const { data, error } = await query.select("id");
  if (error) throw new Error(`Could not update the session: ${error.code ?? ""}`);
  return (data ?? []).length > 0;
}

/** A text turn older than this is stale: a reply gives up after 30 seconds. */
const TURN_STALE_MS = 45_000;

/**
 * Takes the session's turn: one persona reply at a time, so a second tab or a double send
 * can't race the first (and lose its reply). Only on an active session. Returns the lock's
 * stamp for releaseTurn, or null if another reply is on its way or the session has ended.
 */
export async function takeTurn(sessionId: string): Promise<string | null> {
  const stamp = new Date().toISOString();
  const stale = new Date(Date.now() - TURN_STALE_MS).toISOString();
  const { data, error } = await serviceClient()
    .from("practice_sessions")
    .update({ turn_started_at: stamp })
    .eq("id", sessionId)
    .eq("status", "active")
    .or(`turn_started_at.is.null,turn_started_at.lt."${stale}"`)
    .select("id");
  if (error) throw new Error(`Could not start the turn: ${error.code ?? ""}`);
  return (data ?? []).length > 0 ? stamp : null;
}

/** Gives the turn back, unless a later request has taken over a stale one meanwhile. */
export async function releaseTurn(sessionId: string, stamp: string) {
  await serviceClient()
    .from("practice_sessions")
    .update({ turn_started_at: null })
    .eq("id", sessionId)
    .eq("turn_started_at", stamp);
}

/** Is the session still open for new lines? (Scoring may have started from another tab.) */
export async function stillActive(sessionId: string) {
  const { data } = await serviceClient().from("practice_sessions").select("status").eq("id", sessionId).maybeSingle();
  return data?.status === "active";
}

/**
 * A session as the voice relay sees it: loaded with the service client, because the relay
 * is not a signed-in user. Callers must first prove they are the relay (fromRelay).
 */
export async function loadSessionForRelay(sessionId: string): Promise<PracticeSession | null> {
  const { data, error } = await serviceClient()
    .from("practice_sessions")
    .select("id, company_id, persona_id, employee_id, mode, status, replies, started_at, ended_at, relay_started_at, voice_seconds, call_cap_seconds")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the session: ${error.code ?? ""}`);
  if (!data) return null;
  return {
    id: data.id,
    companyId: data.company_id,
    personaId: data.persona_id,
    employeeId: data.employee_id,
    mode: data.mode as PracticeSession["mode"],
    status: data.status as PracticeSession["status"],
    replies: data.replies,
    startedAt: data.started_at,
    endedAt: data.ended_at,
    relayStartedAt: data.relay_started_at,
    voiceSeconds: data.voice_seconds,
    callCapSeconds: data.call_cap_seconds,
  };
}

/** The transcript, read with the service client (for the relay). */
export async function transcriptForRelay(sessionId: string) {
  const { data, error } = await serviceClient()
    .from("messages")
    .select("seq, speaker, text")
    .eq("session_id", sessionId)
    .order("seq", { ascending: true });
  if (error) throw new Error(`Could not load the transcript: ${error.code ?? ""}`);
  return (data ?? []).map((m) => ({ seq: m.seq, speaker: m.speaker as Speaker, text: m.text }));
}
