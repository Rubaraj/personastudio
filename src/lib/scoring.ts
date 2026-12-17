import "server-only";
import { logAIUsage } from "@/lib/ai-usage";

import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { bedrock, COACH_MODEL_ID } from "@/lib/ai";
import {
  checkScorecard,
  scoreSchema,
  SCORE_SYSTEM,
  scoringPrompt,
  type ScoreResult,
  type ScoringInput,
} from "@/lib/scoring-core";

export type { ScoreResult, ScoringInput };

/** Scores a finished conversation with the coach model. Tries twice before giving up. */
export async function scoreConversation(input: ScoringInput): Promise<ScoreResult> {
  const rules = input.rules ?? [];
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const answer = await bedrock().send(
        new ConverseCommand({
          modelId: COACH_MODEL_ID,
          system: [{ text: SCORE_SYSTEM }],
          messages: [{ role: "user", content: [{ text: scoringPrompt(input) }] }],
          toolConfig: {
            tools: [
              {
                toolSpec: {
                  name: "save_scorecard",
                  description: "Save the employee's scorecard.",
                  inputSchema: { json: scoreSchema(rules.length > 0) as unknown as Record<string, never> },
                },
              },
            ],
            toolChoice: { tool: { name: "save_scorecard" } },
          },
          inferenceConfig: { maxTokens: rules.length ? 3000 : 2000, temperature: 0 },
        }),
        { abortSignal: AbortSignal.timeout(45_000) },
      );
      logAIUsage("score", COACH_MODEL_ID, answer.usage);
      const toolUse = answer.output?.message?.content?.find((c) => c.toolUse)?.toolUse;
      return { ...checkScorecard(toolUse?.input, input.rubric, input.transcript, rules), model: COACH_MODEL_ID };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Scoring failed");
}
