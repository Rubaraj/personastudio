import { readCurrentUser } from "@/lib/backend";
import { getPracticeSession } from "@/lib/data";
import { VOICE_CAP_SECONDS, secondsUsed, voiceConfigured, voiceLink } from "@/lib/voice";

// POST /api/practice/<session id>/voice-link: a fresh link (valid 60 seconds, usable once)
// for the employee's browser to start or rejoin their voice call.

function refuse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(_request: Request, ctx: RouteContext<"/api/practice/[id]/voice-link">) {
  const user = await readCurrentUser();
  if (!user) return refuse(401, "Please sign in again.");
  const { id } = await ctx.params;
  // Row level security returns the session only to its employee and their admins; only the
  // employee who started it may join the call.
  const session = await getPracticeSession(user, id);
  if (!session || session.employeeId !== user.id) return refuse(404, "This practice session wasn't found.");
  if (session.mode !== "voice" || session.status !== "active") return refuse(409, "This call has ended.");
  if (secondsUsed(session.relayStartedAt) >= VOICE_CAP_SECONDS) {
    return refuse(410, "This call has used its 7 minutes. End it to get your score.");
  }
  if (!voiceConfigured()) return refuse(503, "Voice practice isn't available right now. Try text practice instead.");
  try {
    return Response.json({ url: await voiceLink(session.id) });
  } catch (e) {
    console.error("voice link failed", e instanceof Error ? e.message : "unknown");
    return refuse(503, "We couldn't connect the call. Please try again.");
  }
}
