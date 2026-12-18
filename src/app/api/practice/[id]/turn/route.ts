import { clientAs, readCurrentUser } from "@/lib/backend";
import { getPracticeSession, listMessages } from "@/lib/data";
import { MAX_EMPLOYEE_CHARS, MAX_REPLIES, type TurnEvent } from "@/lib/practice";
import {
  addMessage,
  loadPersonaForPractice,
  releaseTurn,
  stillActive,
  takeTurn,
  updateReplies,
} from "@/lib/practice-server";
import { streamReply } from "@/lib/roleplay";

// POST /api/practice/<session id>/turn with {"text": "..."}: saves what the employee said,
// then streams the persona's reply as newline-delimited JSON (see TurnEvent). The browser
// sends only the employee's own words; the hidden instructions never leave the server.
// One turn at a time per conversation: a second message while a reply is on its way (from
// another tab, say) is refused rather than racing it.

function refuse(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

const WAIT = "Wait for the reply before sending another message.";

export async function POST(request: Request, ctx: RouteContext<"/api/practice/[id]/turn">) {
  const user = await readCurrentUser();
  if (!user) return refuse(401, "Please sign in again.");

  // Access check as the user: row level security returns the session only to its employee
  // (and their admins, who may read but not take part).
  const { id } = await ctx.params;
  const session = await getPracticeSession(user, id);
  if (!session || session.employeeId !== user.id) return refuse(404, "This practice session wasn't found.");
  if (session.status !== "active" || session.mode !== "text") {
    return refuse(409, "This conversation has ended.");
  }

  const body = (await request.json().catch(() => ({}))) as { text?: unknown };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return refuse(400, "Type a message first.");
  if (text.length > MAX_EMPLOYEE_CHARS) {
    return refuse(400, `Keep each message under ${MAX_EMPLOYEE_CHARS} characters.`);
  }

  const persona = await loadPersonaForPractice(session.personaId, session.companyId);
  if (!persona) return refuse(409, "This persona is no longer available.");

  const turn = await takeTurn(session.id);
  if (!turn) return refuse(409, WAIT);
  let employeeLine;
  let history;
  try {
    // Read the conversation only now that this turn is ours, so its positions are current.
    history = await listMessages(user, session.id);
    const replies = history.filter((m) => m.speaker === "persona").length;
    if (replies >= MAX_REPLIES) {
      await releaseTurn(session.id, turn);
      return refuse(409, "That's the end of this conversation. End it to get your score.");
    }
    const { data: allowed, error } = await clientAs(user).rpc("use_ai_quota", { p_kind: "turn" });
    if (error || !allowed) {
      await releaseTurn(session.id, turn);
      return error
        ? refuse(503, "We couldn't check today's limit. Please try again.")
        : refuse(429, "Today's practice limit is used up. End this conversation to get your score, or come back tomorrow.");
    }
    const seq = (history.at(-1)?.seq ?? -1) + 1;
    if (!(await addMessage(session, seq, "employee", text))) {
      await releaseTurn(session.id, turn);
      return refuse(409, WAIT);
    }
    employeeLine = { seq, speaker: "employee" as const, text };
  } catch (e) {
    await releaseTurn(session.id, turn);
    throw e;
  }
  const line = employeeLine;
  const before = history;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: TurnEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The browser went away; keep going so the reply is still saved.
        }
      };
      try {
        const reply = await streamReply(persona, [...before, line], send);
        // Scoring may have started (another tab) while the persona was answering: a reply
        // after that isn't saved, so the scored transcript stays the one that was scored.
        if (!(await stillActive(session.id))) {
          send({ t: "error", message: "This conversation has ended, so that reply wasn't saved." });
        } else if (!(await addMessage(session, line.seq + 1, "persona", reply))) {
          send({ t: "error", message: "That reply couldn't be saved. Refresh the page to see the conversation." });
        } else {
          send({ t: "done", replies: await updateReplies(session) });
        }
      } catch (e) {
        console.error("persona reply failed", e instanceof Error ? e.name : "unknown");
        send({ t: "error", message: "The persona didn't answer that time. Send another message to carry on, or end the conversation." });
      } finally {
        await releaseTurn(session.id, turn).catch(() => {});
      }
      try {
        controller.close();
      } catch {
        // Already closed by the browser.
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
