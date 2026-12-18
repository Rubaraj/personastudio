import { serviceClient } from "@/lib/backend";
import { loadSessionForRelay, transcriptForRelay } from "@/lib/practice-server";
import { scoreSession } from "@/lib/score-session";
import { OLD_RELAY_MAX_SECONDS, fromRelay } from "@/lib/voice";

// POST /api/relay/end with {"sessionId", "seconds"}, from the voice relay only, once a call has
// ended for any reason (hang-up, time, or a dropped connection). Records how long the call
// lasted, then scores it here on the server, so a call is scored even when the employee's
// browser is gone. A call where the employee said nothing is marked empty instead (its
// minutes still count).
// Scoring takes 5-15 seconds; the relay waits up to 45 seconds for this answer.

export async function POST(request: Request) {
  if (!fromRelay(request)) return Response.json({ error: "not the relay" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const seconds = typeof body.seconds === "number" && Number.isFinite(body.seconds) ? body.seconds : -1;
  if (!sessionId || seconds < 0) return Response.json({ error: "sessionId and seconds are needed" }, { status: 400 });

  const db = serviceClient();
  const session = await loadSessionForRelay(sessionId);
  if (!session || session.mode !== "voice") return Response.json({ ok: true, outcome: "gone" });
  // The relay ends the call at its limit; allow a few seconds for the goodbye to finish.
  const limit = (session.callCapSeconds ?? OLD_RELAY_MAX_SECONDS) + 15;
  const { error } = await db
    .from("practice_sessions")
    .update({ voice_seconds: Math.min(limit, 36000, Math.round(seconds)) })
    .eq("id", sessionId)
    .eq("mode", "voice");
  if (error) return Response.json({ error: "could not save" }, { status: 500 });

  const transcript = await transcriptForRelay(sessionId);
  const outcome = await scoreSession(session, transcript, async () => {
    // No signed-in user here: charge the employee's own daily limit, server-side only.
    const { data, error: quotaError } = await db.rpc("use_ai_quota_for", {
      p_user: session.employeeId,
      p_kind: "score",
    });
    return !quotaError && data === true;
  });
  return Response.json({ ok: true, outcome });
}
