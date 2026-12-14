import "server-only";

/**
 * One log line per AI call with the token counts Bedrock returns, so running costs can be
 * measured per operation (see docs/COSTS.md). Logs no prompt or reply text.
 */
export function logAIUsage(
  op: "draft" | "opening" | "reply" | "score",
  model: string,
  usage: { inputTokens?: number; outputTokens?: number } | undefined,
) {
  if (!usage) return;
  console.log(`ai usage ${JSON.stringify({ op, model, in: usage.inputTokens ?? 0, out: usage.outputTokens ?? 0 })}`);
}
