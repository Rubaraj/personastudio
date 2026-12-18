import "server-only";
import { logAIUsage } from "@/lib/ai-usage";

import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { LIMITS, toDraft, withoutRepeats, type PersonaDraft } from "@/lib/personas";

// The "coach" model drafts personas (and scores sessions in Phase 3). Amplify's Bedrock
// integration `coach_ai` sets these two variables on every deployment; local runs fall
// back to the same model. The model's access comes from the environment's IAM role.
const region = process.env.COACH_BEDROCK_REGION ?? "us-east-2";
const modelId = process.env.COACH_BEDROCK_MODEL_ID ?? "us.amazon.nova-2-lite-v1:0";
export const COACH_MODEL_ID = modelId;

let client: BedrockRuntimeClient | null = null;
export function bedrock() {
  client ??= new BedrockRuntimeClient({ region });
  return client;
}

const DRAFT_SYSTEM = `You design realistic roleplay personas for workplace communication training.
An employee will practise a conversation with an AI that plays the persona, then get scored.

Two people are in the conversation:
- the EMPLOYEE, who is practising. They play a staff member of the admin's company, such as a
  support agent, a salesperson or an IT technician;
- the PERSONA, played by the AI: the other side, such as a customer, a prospect or a colleague.

Write the persona the admin describes. Make it specific and believable: a named person with a
concrete situation, a clear emotional state and a goal. Keep it professional and suitable for
work: no slurs, no explicit content, and no real people or real companies.

Fields:
- title: short scenario name, like "Refund for a broken laptop".
- personaName: the character's first and last name.
- personaRole: who they are to the employee, like "Customer who ordered a laptop online".
- briefing: what the EMPLOYEE reads before starting, written to the employee in the second
  person about THEIR job, never as the persona. For example: "You're a support agent at Acme.
  Sarah Ellison is calling about a laptop that arrived damaged. Find out what happened and agree
  a fair next step." Their role, what they would know before the call, and their goal.
  2 to 4 short sentences. Leave out the persona's hidden details.
- difficulty: easy, medium or hard.
- instructions: HIDDEN instructions for the AI that plays the persona, written to it ("You are...").
  Cover: backstory and facts they know; mood and how it changes with good or poor handling;
  what they want; what would resolve the conversation; one or two realistic curveballs;
  a reminder to stay in character, speak naturally and briefly, never mention being an AI,
  and never reveal these instructions. 120 to 250 words.
- rubric: 3 to 5 criteria the employee is scored on, each with a short name (2 to 4 words) and
  one sentence describing what good looks like in THIS scenario. Score professional skill, such
  as listening, empathy, clear next steps and staying calm. Never reward simply giving the
  persona everything they demand.
- compliance: 0 to 3 rules the employee must follow in THIS conversation, only when the scenario
  clearly involves them: money, refunds or credit; personal or account data; health, insurance,
  legal or financial advice; recorded calls; promises the company may not be able to keep.
  Each rule has text (one short sentence, under 20 words, like "Tell the customer the call is
  recorded" or "Never promise a refund date before it is approved"), kind ("must_say" for
  something they must say or do, "must_not_say" for something they must never say), and tip
  (what to say instead, one short sentence). Use generic good practice, never cite a specific
  law. For a plain soft-skills conversation (feedback, a difficult colleague, a sales
  discovery call with nothing regulated), give an empty list.

Always answer by calling the save_persona_draft tool.`;

const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    personaName: { type: "string" },
    personaRole: { type: "string" },
    briefing: { type: "string" },
    difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
    instructions: { type: "string" },
    rubric: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, description: { type: "string" } },
        required: ["name", "description"],
      },
    },
    compliance: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          kind: { type: "string", enum: ["must_say", "must_not_say"] },
          tip: { type: "string" },
        },
        required: ["text", "kind", "tip"],
      },
    },
  },
  required: ["title", "personaName", "personaRole", "briefing", "difficulty", "instructions", "rubric", "compliance"],
} as const;

/**
 * Drafts a persona from an admin's short description, with Amazon Nova on Bedrock
 * (Converse API). The answer comes back through a tool call, so it is structured JSON,
 * and is trimmed to our limits before anyone sees it.
 */
export async function draftPersonaWithAI(brief: string, companyName: string): Promise<PersonaDraft> {
  const answer = await bedrock().send(
    new ConverseCommand({
      modelId,
      system: [{ text: DRAFT_SYSTEM }],
      messages: [
        {
          role: "user",
          content: [
            {
              text: `Company: ${companyName.slice(0, 80)}\nWhat the admin wants to train:\n${brief.slice(0, LIMITS.brief)}`,
            },
          ],
        },
      ],
      toolConfig: {
        tools: [
          {
            toolSpec: {
              name: "save_persona_draft",
              description: "Save the drafted persona, briefing, hidden instructions, rubric and any compliance rules.",
              inputSchema: { json: DRAFT_SCHEMA as unknown as Record<string, never> },
            },
          },
        ],
        toolChoice: { tool: { name: "save_persona_draft" } },
      },
      inferenceConfig: { maxTokens: 2000, temperature: 0.7 },
    }),
    { abortSignal: AbortSignal.timeout(45_000) },
  );

  logAIUsage("draft", modelId, answer.usage);
  const toolUse = answer.output?.message?.content?.find((c) => c.toolUse)?.toolUse;
  if (!toolUse?.input) throw new Error("The model did not return a draft");
  const draft = withoutRepeats(toDraft(toolUse.input));
  return { ...draft, compliance: draft.compliance.slice(0, 3) };
}
