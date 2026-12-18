import { serviceClient } from "@/lib/backend";
import { loadPersonaForPractice, loadSessionForRelay, transcriptForRelay } from "@/lib/practice-server";
import { DEFLECTION, RESUME_CUE, WRAP_UP_CUE, openingCue, systemPrompt } from "@/lib/roleplay-core";
import {
  HANDOVER_GAP_SECONDS,
  MIN_CALL_SECONDS,
  OLD_RELAY_MAX_SECONDS,
  TURN_TAKING,
  fromRelay,
  maxCallLegs,
  redeemTicket,
  relayMaxSeconds,
  secondsUsed,
} from "@/lib/voice";

// POST /api/relay/claim with {"ticket": "..."}, from the voice relay only (x-relay-secret).
// Trades a one-time call ticket for what the relay needs to run the call, including the
// persona's hidden instructions. Those go to the relay, never to the browser.
//
// A normal ticket starts the call (once). A continuation ticket joins a call in progress on a
// new connection (a "leg"): the browser moves a long call to a new leg before AWS's
// connection limits, and the new leg carries on from the transcript so far.

function refuse(status: number, error: string, code?: "no_minutes" | "call_used") {
  return Response.json(code ? { error, code } : { error }, { status });
}

export async function POST(request: Request) {
  if (!fromRelay(request)) return refuse(401, "not the relay");
  const body = (await request.json().catch(() => ({}))) as {
    ticket?: unknown;
    maxCallSeconds?: unknown;
    handover?: unknown;
  };
  const ticket = await redeemTicket(typeof body.ticket === "string" ? body.ticket : "");
  if (!ticket) return refuse(403, "ticket invalid, used or expired");

  const session = await loadSessionForRelay(ticket.sessionId);
  if (!session || session.mode !== "voice" || session.status !== "active") return refuse(409, "call not active");
  const persona = await loadPersonaForPractice(session.personaId, session.companyId);
  if (!persona) return refuse(409, "persona gone");
  const db = serviceClient();
  const now = new Date().toISOString();

  let capSeconds: number;
  let used = 0;
  let leg = 1;
  if (!ticket.continuation) {
    // The call's limit, fixed now: the persona's limit, within what the relay can run and the
    // minutes left today. The database reads those minutes and starts the clock in one step,
    // one call at a time per company, so two calls starting together can't share the same
    // minutes. One session is one call: the first connection starts the clock, and there is
    // no second.
    const { data: cap, error: startError } = await db.rpc("start_voice_call", {
      p_session: session.id,
      p_limit: Math.min(persona.callMinutes * 60, relayMaxSeconds(body.maxCallSeconds, body.handover)),
      p_min_seconds: MIN_CALL_SECONDS,
    });
    if (startError) throw new Error(`Could not start the call: ${startError.code ?? ""}`);
    // A code, so the page shows the next step instead of "try again" (410: trying again
    // won't help today).
    if (cap === null) return refuse(409, "call already used", "call_used");
    if (cap < MIN_CALL_SECONDS) return refuse(410, "no voice minutes left today", "no_minutes");
    capSeconds = cap;
  } else {
    // A new leg of a call in progress: same limit, same clock.
    if (!session.relayStartedAt) return refuse(409, "call not started");
    capSeconds = session.callCapSeconds ?? OLD_RELAY_MAX_SECONDS;
    used = secondsUsed(session.relayStartedAt);
    if (capSeconds - used < 30) return refuse(409, "call nearly over");
    const { data: legs } = await db
      .from("practice_sessions")
      .select("relay_legs, relay_leg_at")
      .eq("id", session.id)
      .single();
    if (!legs) return refuse(409, "call not active");
    const since = (Date.now() - new Date(legs.relay_leg_at ?? session.relayStartedAt).getTime()) / 1000;
    if (since < HANDOVER_GAP_SECONDS || legs.relay_legs >= maxCallLegs(capSeconds)) {
      return refuse(409, "too many connections for this call");
    }
    // Counted only if no other leg connected meanwhile. The time it replaces is kept: if the
    // browser never moves to this leg, the leg gives its place back, time included, so asking
    // again a minute later isn't refused as too soon.
    const { data: joined } = await db
      .from("practice_sessions")
      .update({ relay_legs: legs.relay_legs + 1, relay_leg_at: now, relay_prev_leg_at: legs.relay_leg_at })
      .eq("id", session.id)
      .eq("relay_legs", legs.relay_legs)
      .select("id");
    if (!joined?.length) return refuse(409, "too many connections for this call");
    leg = legs.relay_legs + 1;
  }

  const history = await transcriptForRelay(session.id);

  return Response.json({
    sessionId: session.id,
    voice: persona.voice,
    turnTaking: TURN_TAKING[persona.difficulty],
    system: systemPrompt(persona, "voice"),
    // The persona speaks first on a new call; a new leg carries on from the history.
    cue: ticket.continuation || history.length ? null : openingCue(persona.personaName),
    history: history.map((m) => ({ speaker: m.speaker, text: m.text })),
    secondsLeft: capSeconds - used,
    // Seconds of the call before this leg, so the relay reports the whole call's length.
    secondsUsed: used,
    continuation: ticket.continuation,
    // This connection's number in the call: its end report carries it, so the end of an older
    // leg can't close a call a newer leg is carrying.
    leg,
    // This app's browser moves a long call to a new leg when the relay asks.
    handover: true,
    wrapUpCue: WRAP_UP_CUE,
    resumeCue: RESUME_CUE,
    deflection: DEFLECTION,
    guard: { personaName: persona.personaName, instructions: persona.instructions },
  });
}
