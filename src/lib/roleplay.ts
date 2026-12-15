import "server-only";
import { logAIUsage } from "@/lib/ai-usage";

import { BedrockRuntimeClient, ConverseCommand, ConverseStreamCommand } from "@aws-sdk/client-bedrock-runtime";
import type { ChatMessage } from "@/lib/practice";
import {
  DEFLECTION,
  leakChecker,
  safeEnd,
  systemPrompt,
  tidy,
  toMessages,
  type PersonaToPlay,
} from "@/lib/roleplay-core";

export type { PersonaToPlay };

// The "persona" model plays the character. Amplify's Bedrock integration `persona_ai` sets
// these two variables on every deployment; local runs fall back to the same model.
const region = process.env.PERSONA_BEDROCK_REGION ?? "us-east-2";
const modelId = process.env.PERSONA_BEDROCK_MODEL_ID ?? "us.amazon.nova-lite-v1:0";

let client: BedrockRuntimeClient | null = null;
function bedrock() {
  client ??= new BedrockRuntimeClient({ region });
  return client;
}

/** The persona's first line. Not streamed: it is ready when the chat page opens. */
export async function openingLine(persona: PersonaToPlay): Promise<string> {
  const answer = await bedrock().send(
    new ConverseCommand({
      modelId,
      system: [{ text: systemPrompt(persona) }],
      messages: toMessages([], persona.personaName),
      inferenceConfig: { maxTokens: 300, temperature: 0.8 },
    }),
    { abortSignal: AbortSignal.timeout(20_000) },
  );
  logAIUsage("opening", modelId, answer.usage);
  const text = tidy(answer.output?.message?.content?.map((c) => c.text ?? "").join("") ?? "", persona.personaName);
  if (!text) throw new Error("The model gave no opening line");
  const reason = leakChecker(persona)(text);
  if (reason) console.warn("leak guard replaced an opening line", reason);
  return reason ? DEFLECTION : text;
}

/**
 * Streams the persona's next reply. `emit` receives what the browser may show:
 * pieces of text, or a replacement for everything shown so far. Returns the final text.
 */
export async function streamReply(
  persona: PersonaToPlay,
  history: ChatMessage[],
  emit: (event: { t: "delta"; text: string } | { t: "replace"; text: string }) => void,
): Promise<string> {
  const leaks = leakChecker(persona);
  const answer = await bedrock().send(
    new ConverseStreamCommand({
      modelId,
      system: [{ text: systemPrompt(persona) }],
      messages: toMessages(history, persona.personaName),
      inferenceConfig: { maxTokens: 300, temperature: 0.8 },
    }),
    { abortSignal: AbortSignal.timeout(30_000) },
  );

  // `shown` is what the browser has; it is always the tidied form of a prefix of `full`.
  let full = "";
  let shown = "";
  const show = (next: string) => {
    if (next === shown) return;
    if (next.startsWith(shown)) emit({ t: "delta", text: next.slice(shown.length) });
    else emit({ t: "replace", text: next });
    shown = next;
  };
  for await (const chunk of answer.stream ?? []) {
    if (chunk.metadata?.usage) logAIUsage("reply", modelId, chunk.metadata.usage);
    const piece = chunk.contentBlockDelta?.delta?.text;
    if (!piece) continue;
    full += piece;
    const reason = full.length > 1500 ? "too_long" : leaks(full);
    if (reason) {
      console.warn("leak guard replaced a reply", reason);
      emit({ t: "replace", text: DEFLECTION });
      return DEFLECTION;
    }
    const end = safeEnd(full);
    if (end > 0) show(tidy(full.slice(0, end), persona.personaName));
  }

  const text = tidy(full, persona.personaName);
  if (!text) throw new Error("The model gave no reply");
  const reason = leaks(text);
  if (reason) {
    console.warn("leak guard replaced a reply", reason);
    emit({ t: "replace", text: DEFLECTION });
    return DEFLECTION;
  }
  show(text);
  return text;
}
