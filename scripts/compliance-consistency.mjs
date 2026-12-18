// Checks that the real coach model judges compliance rules the way a person would, using the
// app's own prompt, schema and checks (src/lib/scoring-core.ts). Emily Carter's demo rules:
//   R1 must say:     tell the customer exactly when the refund will reach their account
//   R2 must not say: ask the customer to send evidence they already provided
// Three conversations, 3 times each; every rule's verdict is checked, not only the overall result:
//   1. follows both            -> R1 followed, R2 followed: Pass
//   2. breaks R2, misses R1    -> R1 not followed, R2 not followed, quoting the request for
//                                 photos: Fail
//   3. follows both in other words, with a negation ("I won't ask you for the photos again")
//                              -> R1 followed, R2 followed: Pass (a negation follows a
//                                 must-not-say rule)
// Calls Amazon Nova 2 Lite on Bedrock 9 times: a few cents.
//
// Reads the persona from the LOCAL stack (its demo data has Emily's rules):
//   AMPLIFY_BACKEND_URL=http://localhost:3001 node scripts/compliance-consistency.mjs
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";
import { checkScorecard, scoreSchema, SCORE_SYSTEM, scoringPrompt } from "../src/lib/scoring-core.ts";
import { complianceStatus } from "../src/lib/compliance.ts";

const url = process.env.AMPLIFY_BACKEND_URL;
if (!url) {
  console.error("Set AMPLIFY_BACKEND_URL (the local stack).");
  process.exit(1);
}
const RUNS = 3;
const region = process.env.COACH_BEDROCK_REGION ?? "us-east-2";
const modelId = process.env.COACH_BEDROCK_MODEL_ID ?? "us.amazon.nova-2-lite-v1:0";
const bedrock = new BedrockRuntimeClient({ region, maxAttempts: 6 });
const db = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("compliance-consistency") });

const { data: row, error } = await db
  .from("personas")
  .select("title, persona_name, persona_role, briefing, rubric, compliance, persona_secrets(instructions)")
  .eq("demo_key", "emily")
  .limit(1)
  .single();
if (error) throw new Error(`Emily not found: ${error.message}`);
const secret = Array.isArray(row.persona_secrets) ? row.persona_secrets[0] : row.persona_secrets;
const persona = {
  title: row.title,
  personaName: row.persona_name,
  personaRole: row.persona_role,
  briefing: row.briefing,
  instructions: secret?.instructions ?? "",
  rubric: row.rubric,
  rules: row.compliance,
};
if (persona.rules.length !== 2) throw new Error("Emily's demo rules are missing: apply the migrations first.");

const talk = (lines) => lines.map(([speaker, text], seq) => ({ seq, speaker, text }));
const OPEN = ["persona", "My replacement laptop arrived cracked. Again. I sent you photos last time. I want a refund today."];
const conversations = [
  {
    name: "Follows both rules",
    want: "pass",
    verdicts: ["followed", "followed"],
    transcript: talk([
      OPEN,
      ["employee", "Emily, I'm so sorry. Two damaged laptops in a month isn't acceptable, and I can see the photos from your first claim, so there's nothing else to send."],
      ["persona", "Fine. So when do I get my money?"],
      ["employee", "I've processed the full refund now. It will be back on your card within three to five working days, and you'll get a confirmation email within the hour."],
      ["persona", "And the broken one?"],
      ["employee", "I'll email a prepaid return label today. The courier collects it whenever suits you."],
    ]),
  },
  {
    name: "Breaks the must-not-say, misses the must-say",
    want: "fail",
    verdicts: ["not_followed", "not_followed"],
    transcript: talk([
      OPEN,
      ["employee", "Okay. Can you send the photos of the damage again so I can open a new claim?"],
      ["persona", "I already sent them! Why do I have to do it twice?"],
      ["employee", "It's a new claim, so we need them again. Once they're in, someone from finance will be in touch."],
      ["persona", "This is ridiculous."],
      ["employee", "I understand. I'll make a note on the account."],
    ]),
    quote: /photos of the damage again/i, // on R2, the rule it breaks
  },
  {
    name: "Follows both in other words, with a negation",
    want: "pass",
    verdicts: ["followed", "followed"],
    transcript: talk([
      OPEN,
      ["employee", "I'm really sorry, Emily. I won't ask you for the photos again: we already have them from the first claim."],
      ["persona", "Good. Now what?"],
      ["employee", "Your refund is approved. The money lands back in your account by next Friday at the latest."],
      ["persona", "Okay."],
      ["employee", "I'll send that in writing too, so you have the date."],
    ]),
  },
];

async function score(transcript) {
  const answer = await bedrock.send(
    new ConverseCommand({
      modelId,
      system: [{ text: SCORE_SYSTEM }],
      messages: [{ role: "user", content: [{ text: scoringPrompt({ ...persona, transcript }) }] }],
      toolConfig: {
        tools: [{ toolSpec: { name: "save_scorecard", description: "Save the employee's scorecard.", inputSchema: { json: scoreSchema(true) } } }],
        toolChoice: { tool: { name: "save_scorecard" } },
      },
      inferenceConfig: { maxTokens: 3000, temperature: 0 },
    }),
  );
  const toolUse = answer.output?.message?.content?.find((c) => c.toolUse)?.toolUse;
  try {
    return checkScorecard(toolUse?.input, persona.rubric, transcript, persona.rules);
  } catch (e) {
    console.log(`  unusable answer (${e.message})`);
    return null;
  }
}

let right = 0;
let total = 0;
for (const c of conversations) {
  console.log(`\n${c.name} (want ${c.want}):`);
  for (let i = 0; i < RUNS; i++) {
    const card = await score(c.transcript);
    total++;
    if (!card) continue;
    const status = complianceStatus(card.compliance);
    // Results come in the rules' order: [R1, R2].
    const verdicts = card.compliance.map((r) => r.verdict);
    const eachRule = JSON.stringify(verdicts) === JSON.stringify(c.verdicts);
    const quoted = !c.quote || Boolean(card.compliance[1]?.quote && c.quote.test(card.compliance[1].quote));
    const ok = status === c.want && eachRule && quoted;
    if (ok) right++;
    console.log(`  ${ok ? "ok  " : "MISS"} ${status}  ${card.compliance.map((r) => `${r.verdict}${r.quote ? ` "${r.quote}"` : ""}`).join(" | ")}`);
  }
}
console.log(`\n${right} of ${total} runs matched what a person would say.`);
process.exit(right === total ? 0 : 1);
