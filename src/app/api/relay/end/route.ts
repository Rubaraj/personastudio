import { serviceClient } from "@/lib/backend";
import { loadSessionForRelay, transcriptForRelay } from "@/lib/practice-server";
import { scoreSession } from "@/lib/score-session";
import { OLD_RELAY_MAX_SECONDS, fromRelay } from "@/lib/voice";

// POST /api/relay/end with {"sessionId", "seconds", "leg"?, "unused"?}, from the voice relay
// only, once a connection ("leg") of a call has ended for any reason (hang-up, time, a dropped
// connection, or a call that couldn't start). Records how long the call lasted, then scores it
// here on the server, so a call is scored even when the employee's browser is gone. A call
// where the employee said nothing is marked empty instead (its minutes still count).
// A long call moves to new legs: the end of an older leg (it ran out mid-handover, say) doesn't
// close a call a newer leg is carrying, and a new leg the browser never moved to ("unused")
// gives its place back. An older relay sends neither, and is treated as the current leg.
// Scoring takes 5-15 seconds; the relay waits up to 45 seconds for this answer.

export async function POST(request: Request) {
  if (!fromRelay(request)) return Response.json({ error: "not the relay" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const seconds = typeof body.seconds === "number" && Number.isFinite(body.seconds) ? body.seconds : -1;
  const leg = typeof body.leg === "number" && Number.isInteger(body.leg) && body.leg > 0 ? body.leg : null;
  const unused = body.unused === true;
  if (!sessionId || seconds < 0) return Response.json({ error: "sessionId and seconds are needed" }, { status: 400 });

  const db = serviceClient();
  const session = await loadSessionForRelay(sessionId);
  if (!session || session.mode !== "voice") return Response.json({ ok: true, outcome: "gone" });
  const { data: row, error: readError } = await db
    .from("practice_sessions")
    .select("relay_legs, voice_seconds")
    .eq("id", sessionId)
    .single();
  if (readError || !row) return Response.json({ error: "could not read the call" }, { status: 500 });

  if (unused) {
    // The browser stayed on the leg before: give this leg's place back (so that leg's end
    // counts as the call's end), and don't count this leg's time.
    if (leg && leg > 1) {
      await db.from("practice_sessions").update({ relay_legs: leg - 1 }).eq("id", sessionId).eq("relay_legs", leg);
    }
    // If that leg has already reported its end (it was ignored while this one was starting),
    // the call is over: score it now. Otherwise the call goes on.
    if (row.voice_seconds === null) return Response.json({ ok: true, outcome: "leg_unused" });
  } else {
    // The relay ends the call at its limit; allow a few seconds for the goodbye to finish.
    // Only ever raised: a late report from an older leg can't shrink the call's length.
    const limit = (session.callCapSeconds ?? OLD_RELAY_MAX_SECONDS) + 15;
    const voiceSeconds = Math.max(row.voice_seconds ?? 0, Math.min(limit, 36000, Math.round(seconds)));
    const { error } = await db
      .from("practice_sessions")
      .update({ voice_seconds: voiceSeconds })
      .eq("id", sessionId)
      .eq("mode", "voice");
    if (error) return Response.json({ error: "could not save" }, { status: 500 });
    // A newer leg carries the call on: it reports the call's end.
    if (leg && leg < row.relay_legs) return Response.json({ ok: true, outcome: "older_leg" });
  }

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
