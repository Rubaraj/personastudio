import { readCurrentUser, serviceClient } from "@/lib/backend";
import { getPracticeSession } from "@/lib/data";
import {
  MIN_CALL_SECONDS,
  OLD_RELAY_MAX_SECONDS,
  secondsUsed,
  voiceConfigured,
  voiceLink,
  voiceLimitReason,
  voiceSecondsLeftToday,
} from "@/lib/voice";

// POST /api/practice/<session id>/voice-link: a fresh link (valid 60 seconds, usable once)
// for the employee's browser to start their voice call. One session is one call: once the
// call has connected, it can't be joined again (a dropped call is scored or replaced).
//
// With {"continue": true}: a link that moves a call in progress to a new connection. The
// relay asks for this before AWS's connection limits; the browser opens the new link, then
// lets the old connection go.

function refuse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request, ctx: RouteContext<"/api/practice/[id]/voice-link">) {
  const user = await readCurrentUser();
  if (!user) return refuse(401, "Please sign in again.");
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { continue?: unknown };
  const continuing = body.continue === true;
  // Row level security returns the session only to its employee and their admins; only the
  // employee who started it may join the call.
  const session = await getPracticeSession(user, id);
  if (!session || session.employeeId !== user.id) return refuse(404, "This practice session wasn't found.");
  if (session.mode !== "voice" || session.status !== "active") return refuse(409, "This call has ended.");
  if (!voiceConfigured()) return refuse(503, "Voice practice isn't available right now. Try text practice instead.");

  let leg = 1;
  if (!continuing) {
    if (session.relayStartedAt) return refuse(409, "This call has already ended. Get your score, or start a new call.");
    // 410: trying again won't help today (the page offers text practice instead). The relay's
    // claim checks again, in case another call takes the last minutes meanwhile.
    if ((await voiceSecondsLeftToday(user.id)) < MIN_CALL_SECONDS) {
      const month = (await voiceLimitReason(user.id)) === "month";
      return refuse(
        410,
        month
          ? "Your plan's voice minutes for this month are used up. Practise by text, or ask your admin for more."
          : "Today's voice minutes are used up. Practise by text, or call again tomorrow.",
      );
    }
  } else {
    // Only a call in progress, within its limit. (The claim checks the rest: how many
    // connections, and how often.)
    const cap = session.callCapSeconds ?? OLD_RELAY_MAX_SECONDS;
    if (!session.relayStartedAt || secondsUsed(session.relayStartedAt) > cap - 30) {
      return refuse(409, "This call can't be continued.");
    }
    const { data } = await serviceClient().from("practice_sessions").select("relay_legs").eq("id", session.id).single();
    leg = (data?.relay_legs ?? 1) + 1;
  }
  try {
    return Response.json({ url: await voiceLink(session.id, leg) });
  } catch (e) {
    console.error("voice link failed", e instanceof Error ? e.message : "unknown");
    return refuse(503, "We couldn't connect the call. Please try again.");
  }
}
