import { serviceClient } from "@/lib/backend";
import { fromRelay } from "@/lib/voice";

// POST /api/relay/end with {"sessionId", "seconds"}, from the voice relay only: records how
// long the call lasted. Scoring starts when the employee ends the session in the app.

export async function POST(request: Request) {
  if (!fromRelay(request)) return Response.json({ error: "not the relay" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const seconds = typeof body.seconds === "number" && Number.isFinite(body.seconds) ? body.seconds : -1;
  if (!sessionId || seconds < 0) return Response.json({ error: "sessionId and seconds are needed" }, { status: 400 });

  // Adds to any time already recorded (kept from when calls could be rejoined).
  const db = serviceClient();
  const { data } = await db.from("practice_sessions").select("voice_seconds").eq("id", sessionId).maybeSingle();
  const total = Math.min(600, Math.round((data?.voice_seconds ?? 0) + seconds));
  const { error } = await db.from("practice_sessions").update({ voice_seconds: total }).eq("id", sessionId).eq("mode", "voice");
  if (error) return Response.json({ error: "could not save" }, { status: 500 });
  return Response.json({ ok: true });
}
