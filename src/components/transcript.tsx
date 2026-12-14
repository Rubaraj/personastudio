import { VoiceWave } from "@/components/ui/loader";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/lib/practice";

/** One line of a conversation: the persona on the left, the employee on the right. */
export function MessageBubble({
  speaker,
  text,
  personaName,
  pending,
}: {
  speaker: ChatMessage["speaker"];
  text: string;
  personaName: string;
  pending?: boolean;
}) {
  const mine = speaker === "employee";
  return (
    <li className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <span className="px-1 text-xs text-muted-foreground">{mine ? "You" : personaName}</span>
      <p
        className={cn(
          "max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[85%]",
          mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted",
          pending && "inline-flex items-center gap-2 text-muted-foreground",
        )}
      >
        {pending ? <VoiceWave size="xs" tone="brand" /> : null}
        <span>{text}</span>
      </p>
    </li>
  );
}

/** A finished conversation, read only. */
export function Transcript({ messages, personaName }: { messages: ChatMessage[]; personaName: string }) {
  if (messages.length === 0) return <p className="text-sm text-muted-foreground">Nothing was said.</p>;
  return (
    <ol className="grid gap-4">
      {messages.map((m) => (
        <MessageBubble key={m.seq} speaker={m.speaker} text={m.text} personaName={personaName} />
      ))}
    </ol>
  );
}
