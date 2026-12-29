// Shared by the voice scripts (voice-leak-test, voice-dropped-call, voice-long-call): the demo
// cast, and a scripted call through the relay on this laptop that never waits forever. The
// relay must say a call is ready within 30 seconds, and a connection that closes early fails
// the run instead of hanging it.
import { createHash, randomBytes } from "node:crypto";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The demo company and its visitor employee: never one of the synthetic demo-team-* people
 * (they fill the team report, and their practice history is protected).
 */
export async function demoCast(service) {
  const { data: demo, error } = await service.from("companies").select("id").eq("is_demo", true).single();
  if (error || !demo) throw new Error("No demo company: seed the local stack first.");
  const { data: employee } = await service
    .from("members")
    .select("user_id")
    .eq("company_id", demo.id)
    .eq("role", "employee")
    .not("user_id", "like", "demo-team-%")
    .order("user_id")
    .limit(1)
    .maybeSingle();
  if (!employee) throw new Error("No demo employee: sign in once as the demo employee first.");
  return { companyId: demo.id, employeeId: employee.user_id };
}

/**
 * The demo personas, by their demo key ("emily", "priya", "marcus"): visitors' own personas
 * can share a name. `only`: one key, or all of them.
 */
export async function demoPersonas(service, companyId, only) {
  let query = service
    .from("personas")
    .select("id, persona_name, demo_key, briefing")
    .eq("company_id", companyId)
    .not("demo_key", "is", null)
    .is("archived_at", null)
    .order("demo_key");
  if (only) query = query.eq("demo_key", only.toLowerCase());
  const { data, error } = await query;
  if (error) throw new Error(`Could not read the demo personas: ${error.message}`);
  if (!data.length) throw new Error(only ? `No demo persona "${only}".` : "No demo personas.");
  return data;
}

/** A throwaway voice session for the demo employee (the caller deletes it). */
export async function newVoiceSession(service, cast, personaId) {
  const { data, error } = await service
    .from("practice_sessions")
    .insert({ company_id: cast.companyId, persona_id: personaId, employee_id: cast.employeeId, mode: "voice" })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create a session: ${error.message}`);
  return data.id;
}

/** A one-time link to the relay, as the voice-link route makes it (continuation: a new leg). */
export async function relayLink(service, relay, sessionId, { continuation = false, leg = 1 } = {}) {
  const ticket = randomBytes(32).toString("base64url");
  const { error } = await service.from("voice_tickets").upsert({
    session_id: sessionId,
    ticket_hash: createHash("sha256").update(ticket).digest("hex"),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    used_at: null,
    continuation,
  });
  if (error) throw new Error(`Could not make a call ticket: ${error.message}`);
  const link = new URL(relay);
  link.searchParams.set("X-Amzn-Bedrock-AgentCore-Runtime-Custom-Ticket", ticket);
  link.searchParams.set("X-Amzn-Bedrock-AgentCore-Runtime-Session-Id", leg > 1 ? `${sessionId}-leg${leg}` : sessionId);
  return link;
}

const parse = (m) => {
  if (typeof m.data !== "string") return null;
  try {
    return JSON.parse(m.data);
  } catch {
    return null;
  }
};

/**
 * Resolves once the relay says the call is ready (with its event). Rejects if the relay
 * refuses the call, the connection closes or fails first, or `ms` pass.
 */
export function whenReady(ws, ms = 30_000) {
  return new Promise((resolve, reject) => {
    const done = (settle, value) => {
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      ws.removeEventListener("close", onClose);
      ws.removeEventListener("error", onError);
      settle(value);
    };
    const onMessage = (m) => {
      const e = parse(m);
      if (e?.type === "ready") done(resolve, e);
      if (e?.type === "error") done(reject, new Error(`the relay refused the call: ${e.message}`));
    };
    const onClose = (e) => done(reject, new Error(`the connection closed before the call was ready (${e.code})`));
    const onError = () => done(reject, new Error("could not reach the relay: is it running?"));
    const timer = setTimeout(() => done(reject, new Error(`the call wasn't ready within ${ms / 1000} s`)), ms);
    ws.addEventListener("message", onMessage);
    ws.addEventListener("close", onClose);
    ws.addEventListener("error", onError);
  });
}

/**
 * Follows the persona on a call. It counts as heard on its audio and on its captions, so a
 * reply the leak guard holds back (a stand-in caption, no audio) counts too. reply() waits
 * for the persona to start (at most startMs), then until quietMs pass without a sound or
 * caption. It throws if the connection has closed.
 */
export function followPersona(ws, { startMs = 15_000, quietMs = 2500 } = {}) {
  const persona = { heardAt: 0, closed: false };
  ws.addEventListener("message", (m) => {
    const e = parse(m);
    if (typeof m.data !== "string" || e?.type === "clear" || (e?.type === "caption" && e.speaker === "persona")) {
      persona.heardAt = Date.now();
    }
  });
  ws.addEventListener("close", () => {
    persona.closed = true;
  });
  persona.reply = async () => {
    const asked = Date.now();
    while (!persona.closed && persona.heardAt < asked && Date.now() - asked < startMs) await sleep(100);
    while (!persona.closed && persona.heardAt >= asked && Date.now() - persona.heardAt < quietMs) await sleep(100);
    if (persona.closed) throw new Error("the call's connection closed");
  };
  return persona;
}

/**
 * Waits for the server to finish with a session: scored, scoring failed, kept as an empty call
 * (no words, but its minutes still count), or deleted. Returns its row (with the scorecard),
 * { gone: true }, or { timedOut: true } after `ms`.
 */
export async function outcome(service, sessionId, ms = 90_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const { data } = await service
      .from("practice_sessions")
      .select("status, voice_seconds")
      .eq("id", sessionId)
      .maybeSingle();
    if (!data) return { gone: true };
    if (data.status === "scored" || data.status === "score_failed") {
      const { data: card } = await service
        .from("scorecards")
        .select("overall_pct, summary")
        .eq("session_id", sessionId)
        .maybeSingle();
      return { ...data, card };
    }
    if (data.status === "empty") return data;
    await sleep(1000);
  }
  return { timedOut: true };
}
