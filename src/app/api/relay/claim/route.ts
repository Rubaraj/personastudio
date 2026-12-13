import { serviceClient } from "@/lib/backend";
import { loadPersonaForPractice, loadSessionForRelay, transcriptForRelay } from "@/lib/practice-server";
import { DEFLECTION, WRAP_UP_CUE, openingCue, systemPrompt } from "@/lib/roleplay-core";
import { VOICE_CAP_SECONDS, fromRelay, secondsUsed, redeemTicket } from "@/lib/voice";

// POST /api/relay/claim with {"ticket": "..."}, from the voice relay only (x-relay-secret).
// Trades a one-time call ticket for what the relay needs to run the call, including the
// persona's hidden instructions. Those go to the relay, never to the browser.

function refuse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (!fromRelay(request)) return refuse(401, "not the relay");
  const body = (await request.json().catch(() => ({}))) as { ticket?: unknown };
  const sessionId = await redeemTicket(typeof body.ticket === "string" ? body.ticket : "");
  if (!sessionId) return refuse(403, "ticket invalid, used or expired");

  const session = await loadSessionForRelay(sessionId);
  if (!session || session.mode !== "voice" || session.status !== "active") return refuse(409, "call not active");
  const used = secondsUsed(session.relayStartedAt);
  if (used >= VOICE_CAP_SECONDS) return refuse(410, "call time used up");
  if (!session.relayStartedAt) {
    // The call's clock starts when the relay first connects; a reconnect keeps it.
    await serviceClient()
      .from("practice_sessions")
      .update({ relay_started_at: new Date().toISOString() })
      .eq("id", session.id)
      .is("relay_started_at", null);
  }

  const persona = await loadPersonaForPractice(session.personaId, session.companyId);
  if (!persona) return refuse(409, "persona gone");
  const history = await transcriptForRelay(session.id);

  return Response.json({
    sessionId: session.id,
    voice: persona.voice,
    system: systemPrompt(persona, "voice"),
    // The persona speaks first on a new call; a rejoined call carries on from the transcript.
    cue: history.length ? null : openingCue(persona.personaName),
    history: history.map((m) => ({ speaker: m.speaker, text: m.text })),
    secondsLeft: VOICE_CAP_SECONDS - used,
    wrapUpCue: WRAP_UP_CUE,
    deflection: DEFLECTION,
    guard: { personaName: persona.personaName, instructions: persona.instructions },
  });
}
