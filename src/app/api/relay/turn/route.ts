import { addMessage, loadSessionForRelay, transcriptForRelay, updateReplies } from "@/lib/practice-server";
import { fromRelay } from "@/lib/voice";

// POST /api/relay/turn with {"sessionId", "speaker": "employee" | "persona", "text"}, from the
// voice relay only. Saves one finished line of the call's transcript.

const MAX_LINE = 1000;

function refuse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (!fromRelay(request)) return refuse(401, "not the relay");
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const speaker = body.speaker === "persona" || body.speaker === "employee" ? body.speaker : null;
  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_LINE) : "";
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  if (!speaker || !text || !sessionId) return refuse(400, "sessionId, speaker and text are needed");

  const session = await loadSessionForRelay(sessionId);
  if (!session || session.mode !== "voice" || session.status !== "active") return refuse(409, "call not active");

  // Lines arrive one at a time, but retry the position in case two land together.
  for (let attempt = 0; attempt < 3; attempt++) {
    const history = await transcriptForRelay(session.id);
    const last = history.at(-1);
    // The relay tries again when an answer is lost: if the first try saved this line, it's
    // the last one, so it isn't saved twice.
    if (body.retry === true && last && last.speaker === speaker && last.text === text) {
      return Response.json({ ok: true, seq: last.seq });
    }
    const seq = (last?.seq ?? -1) + 1;
    if (await addMessage(session, seq, speaker, text)) {
      if (speaker === "persona") await updateReplies(session);
      return Response.json({ ok: true, seq });
    }
  }
  return refuse(409, "could not place the line");
}
