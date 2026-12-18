"use client";

import { useEffect, useRef, useState } from "react";
import { EndPracticeButton } from "@/components/practice-buttons";
import { MessageBubble } from "@/components/transcript";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";
import { Textarea } from "@/components/ui/textarea";
import { MAX_EMPLOYEE_CHARS, MAX_REPLIES, type ChatMessage, type TurnEvent } from "@/lib/practice";

/** The live text conversation with a persona. */
export function PracticeChat({
  sessionId,
  personaName,
  initialMessages,
  initialReplies,
}: {
  sessionId: string;
  personaName: string;
  initialMessages: ChatMessage[];
  initialReplies: number;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [replies, setReplies] = useState(initialReplies);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Set at once on send (state only updates on the next render), so a fast double press or
  // Enter can't send twice.
  const sendingRef = useRef(false);
  const busy = streaming !== null;
  const finished = replies >= MAX_REPLIES;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming]);

  // The box is disabled while the persona replies; put the cursor back when it's done.
  useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy]);

  async function send() {
    const text = draft.trim();
    if (!text || sendingRef.current || finished) return;
    sendingRef.current = true;
    try {
      await sendTurn(text);
    } finally {
      sendingRef.current = false;
      setStreaming(null);
    }
  }

  async function sendTurn(text: string) {
    setError(null);
    setStreaming("");
    let answer: Response;
    try {
      answer = await fetch(`/api/practice/${sessionId}/turn`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
    } catch {
      setError("You seem to be offline. Check your connection and try again.");
      return;
    }
    if (!answer.ok || !answer.body) {
      const body = (await answer.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? "Something went wrong. Please try again.");
      return;
    }

    // The message is saved: show it and clear the box, then read the reply as it arrives.
    // Positions come from the messages as they are now, not as they were when this began.
    setMessages((m) => [...m, { seq: (m.at(-1)?.seq ?? -1) + 1, speaker: "employee", text }]);
    setDraft("");

    const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let reply = "";
    let done = false;
    try {
      while (true) {
        const { value, done: ended } = await reader.read();
        if (ended) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as TurnEvent;
          if (event.t === "delta") reply += event.text;
          else if (event.t === "replace") reply = event.text;
          else if (event.t === "error") setError(event.message);
          else if (event.t === "done") {
            done = true;
            setReplies(event.replies);
          }
          setStreaming(reply);
        }
      }
    } catch {
      setError("The connection dropped. Refresh the page to see where you got to.");
    }
    if (done && reply) {
      setMessages((m) => [...m, { seq: (m.at(-1)?.seq ?? -1) + 1, speaker: "persona", text: reply }]);
    }
  }

  return (
    <div className="grid gap-4">
      <ol
        className="grid max-h-[58dvh] min-h-48 content-start gap-4 overflow-y-auto rounded-xl border bg-card p-3.5 sm:max-h-none sm:p-6"
        aria-live="polite"
      >
        {messages.length === 0 && !busy ? (
          <li className="text-sm text-muted-foreground">
            {personaName} is waiting. Start the conversation.
          </li>
        ) : null}
        {messages.map((m) => (
          <MessageBubble key={m.seq} speaker={m.speaker} text={m.text} personaName={personaName} />
        ))}
        {busy ? (
          <MessageBubble
            speaker="persona"
            text={streaming || `${personaName} is typing…`}
            personaName={personaName}
            pending={!streaming}
          />
        ) : null}
        <div ref={endRef} />
      </ol>

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          {error}
        </p>
      ) : null}

      {finished ? (
        <p className="rounded-lg border bg-muted px-4 py-3 text-sm">
          That&apos;s the end of the conversation ({MAX_REPLIES} replies). End it to get your score.
        </p>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor="practice-message" className="sr-only">
            Your reply to {personaName}
          </label>
          <Textarea
            id="practice-message"
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_EMPLOYEE_CHARS))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={`Reply to ${personaName}…`}
            rows={3}
            disabled={busy}
            autoFocus
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              Reply {replies} of {MAX_REPLIES}
              <span className="hidden sm:inline"> · Enter to send</span>
              {draft.length > MAX_EMPLOYEE_CHARS - 100 ? ` · ${MAX_EMPLOYEE_CHARS - draft.length} characters left` : ""}
            </span>
            <Button type="submit" className="h-10 px-4 sm:h-8 sm:px-2.5" disabled={busy || !draft.trim()} aria-busy={busy}>
              {busy ? (
                <>
                  <VoiceWave size="xs" />
                  Waiting…
                </>
              ) : (
                "Send"
              )}
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-sm text-muted-foreground">Done? End the conversation to see how you did.</p>
        <EndPracticeButton
          sessionId={sessionId}
          variant={finished ? "default" : "outline"}
          disabled={busy || !messages.some((m) => m.speaker === "employee")}
        />
      </div>
    </div>
  );
}
