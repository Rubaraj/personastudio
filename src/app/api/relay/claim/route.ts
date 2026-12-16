import { serviceClient } from "@/lib/backend";
import { loadPersonaForPractice, loadSessionForRelay, transcriptForRelay } from "@/lib/practice-server";
import { DEFLECTION, RESUME_CUE, WRAP_UP_CUE, openingCue, systemPrompt } from "@/lib/roleplay-core";
import {
  MIN_CALL_SECONDS,
  TURN_TAKING,
  callCapSeconds,
  fromRelay,
  relayMaxSeconds,
  redeemTicket,
  voiceSecondsLeftToday,
} from "@/lib/voice";

// POST /api/relay/claim with {"ticket": "..."}, from the voice relay only (x-relay-secret).
// Trades a one-time call ticket for what the relay needs to run the call, including the
// persona's hidden instructions. Those go to the relay, never to the browser.

function refuse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (!fromRelay(request)) return refuse(401, "not the relay");
  const body = (await request.json().catch(() => ({}))) as { ticket?: unknown; maxCallSeconds?: unknown };
  const sessionId = await redeemTicket(typeof body.ticket === "string" ? body.ticket : "");
  if (!sessionId) return refuse(403, "ticket invalid, used or expired");

  const session = await loadSessionForRelay(sessionId);
  if (!session || session.mode !== "voice" || session.status !== "active") return refuse(409, "call not active");
  const persona = await loadPersonaForPractice(session.personaId, session.companyId);
  if (!persona) return refuse(409, "persona gone");

  // The call's limit, fixed now: the persona's limit, within the minutes left today.
  // ...and within what the relay can run (it renews Nova Sonic's stream mid-call; an older
  // relay that can't is kept to 7 minutes).
  const capSeconds = callCapSeconds(
    persona.callMinutes,
    await voiceSecondsLeftToday(session.employeeId),
    relayMaxSeconds(body.maxCallSeconds),
  );
  if (capSeconds < MIN_CALL_SECONDS) return refuse(409, "no voice minutes left today");
  // One session is one call: the first connection starts the clock, and there is no second.
  const { data: started } = await serviceClient()
    .from("practice_sessions")
    .update({ relay_started_at: new Date().toISOString(), call_cap_seconds: capSeconds })
    .eq("id", session.id)
    .is("relay_started_at", null)
    .select("id");
  if (!started?.length) return refuse(409, "call already used");

  const history = await transcriptForRelay(session.id);

  return Response.json({
    sessionId: session.id,
    voice: persona.voice,
    turnTaking: TURN_TAKING[persona.difficulty],
    system: systemPrompt(persona, "voice"),
    // The persona speaks first. (History is empty on a new call; kept for the relay's contract.)
    cue: history.length ? null : openingCue(persona.personaName),
    history: history.map((m) => ({ speaker: m.speaker, text: m.text })),
    secondsLeft: capSeconds,
    wrapUpCue: WRAP_UP_CUE,
    resumeCue: RESUME_CUE,
    deflection: DEFLECTION,
    guard: { personaName: persona.personaName, instructions: persona.instructions },
  });
}
