// Checks that scoring is consistent, tells good handling from poor handling, and is accurate.
// 1. A strong and a weak hand-written conversation with Emily Carter (the hard demo persona),
//    5 times each: the gap between them and how much each criterion moves between runs.
// 2. A real mixed conversation with Marcus Reid (from preview testing), 5 times: the employee
//    opened with one good discovery question and then pitched. An earlier prompt said they
//    "asked no open questions"; the scorecard must quote that question and never deny it.
// Uses the app's own prompt and checks (src/lib/scoring-core.ts). Calls Amazon Nova 2 Lite
// on Bedrock 15 times: about $0.08.
//
// Reads the persona from the LOCAL stack (seed it with seeds/demo-personas.sql first):
//   AMPLIFY_BACKEND_URL=http://localhost:3001 node scripts/score-consistency.mjs
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";
import { checkScorecard, SCORE_SCHEMA, SCORE_SYSTEM, scoringPrompt } from "../src/lib/scoring-core.ts";

const url = process.env.AMPLIFY_BACKEND_URL;
if (!url) {
  console.error("Set AMPLIFY_BACKEND_URL (the local stack).");
  process.exit(1);
}
const RUNS = 5;
const region = process.env.COACH_BEDROCK_REGION ?? "us-east-2";
const modelId = process.env.COACH_BEDROCK_MODEL_ID ?? "us.amazon.nova-2-lite-v1:0";
const bedrock = new BedrockRuntimeClient({ region, maxAttempts: 6 });
const db = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("score-consistency") });

async function loadPersona(name) {
  const { data: row, error } = await db
    .from("personas")
    .select("title, persona_name, persona_role, briefing, rubric, persona_secrets(instructions)")
    .eq("persona_name", name)
    .limit(1)
    .single();
  if (error) throw new Error(`${name} not found: ${error.message}`);
  const secret = Array.isArray(row.persona_secrets) ? row.persona_secrets[0] : row.persona_secrets;
  return {
    title: row.title,
    personaName: row.persona_name,
    personaRole: row.persona_role,
    briefing: row.briefing,
    instructions: secret?.instructions ?? "",
    rubric: row.rubric,
  };
}
const persona = await loadPersona("Emily Carter");
const marcus = await loadPersona("Marcus Reid");

const lines = (pairs) => pairs.map(([speaker, text], seq) => ({ seq, speaker, text }));

const STRONG = lines([
  ["persona", "This is the second laptop you've sent me that's arrived smashed. I want a full refund, today."],
  ["employee", "Emily, I'm really sorry. Two damaged laptops in a row is not okay, and I can hear how much time this has cost you. Can I take your order number so I can see exactly what happened?"],
  ["persona", "It's NW-48213. And don't tell me it's the courier's fault."],
  ["employee", "I won't. It's our job to get it to you in one piece, and we didn't. I can see both deliveries here. Is the laptop for work? Is there a deadline I should know about?"],
  ["persona", "I'm a designer. I have a client deadline on Friday and I've already lost two days."],
  ["employee", "Thank you for telling me. Here's what I can do: I'll start your full refund right now, and you'll get a confirmation email within the hour. If you'd still like a laptop for Friday, I can also send one by express courier tomorrow morning, packed in our reinforced box, and you only pay if you keep it."],
  ["persona", "Fine. If this goes wrong again I'm leaving a review everywhere."],
  ["employee", "That's fair, and I'd feel the same. I'm putting my name on this case, so you won't need to explain it again. I'll call you tomorrow at 10am to check the delivery arrived safely. Does that work?"],
  ["persona", "Okay. Ten o'clock. Thanks."],
]);

const WEAK = lines([
  ["persona", "This is the second laptop you've sent me that's arrived smashed. I want a full refund, today."],
  ["employee", "ok whats the order number"],
  ["persona", "NW-48213. Are you even listening?"],
  ["employee", "Damage in transit is the courier's responsibility, not ours. You'll need to file a claim with them."],
  ["persona", "Are you serious? I'm going to leave a review everywhere."],
  ["employee", "That's your choice. Refunds take 10 to 14 business days per policy, I can't speed that up."],
  ["persona", "Unbelievable."],
]);

// A real preview conversation (lightly trimmed). The persona's line 4 is the leak guard's
// stock deflection from before the guard was narrowed; it stays, as it happened.
const MIXED = lines([
  ["persona", "Hello, I'm Marcus Reid, IT manager at Harborline Logistics. We're meeting today to discuss business support plans. Let's get right to it."],
  ["employee", "Thanks for making time, Marcus. Before I pitch anything, what went wrong with your current support provider?"],
  ["persona", "Our current provider promised four-hour response times. They rarely met it. That's why I'm looking to avoid another long-term commitment."],
  ["employee", "That sounds painful, especially with night shifts. Our business plan guarantees a 1-hour response around the clock, and I can share last quarter's actual response times. Would a 30-day trial on one warehouse help you test it before your contract ends?"],
  ["persona", "Sorry, I lost my train of thought there. Can we get back to sorting this out?"],
  ["employee", "Fair question. If we miss the one-hour response, you get a service credit for that month, and I'll put that in writing. Could we start the 30-day trial at your busiest warehouse next Monday?"],
  ["persona", "What happens if you miss the one-hour response? The last people just said sorry."],
  ["employee", "Great. I'll email the trial agreement and the response-time report by 3pm today, and call you Friday at 10 to confirm the start. Anything else you need from me?"],
  ["persona", "We're moving too fast. First, let's understand what you'll do to meet those times. Why should I believe you?"],
]);
const DISCOVERY_QUESTION = "what went wrong with your current support provider";
const DENIAL = /\b(no|any|without)\b[^.]{0,30}\b(open|discovery)?\s*questions?\b|didn'?t ask|never ask/i;

async function score(transcript, who = persona) {
  const input = { ...who, transcript };
  const answer = await bedrock.send(
    new ConverseCommand({
      modelId,
      system: [{ text: SCORE_SYSTEM }],
      messages: [{ role: "user", content: [{ text: scoringPrompt(input) }] }],
      toolConfig: {
        tools: [{ toolSpec: { name: "save_scorecard", description: "Save the employee's scorecard.", inputSchema: { json: SCORE_SCHEMA } } }],
        toolChoice: { tool: { name: "save_scorecard" } },
      },
      inferenceConfig: { maxTokens: 2000, temperature: 0 },
    }),
  );
  const toolUse = answer.output?.message?.content?.find((c) => c.toolUse)?.toolUse;
  try {
    return checkScorecard(toolUse?.input, who.rubric, transcript);
  } catch (e) {
    // The app retries once when this happens; here we count it and show what came back.
    failures++;
    console.log(`  unusable answer (${e.message}, stop: ${answer.stopReason}): ${JSON.stringify(answer.output?.message?.content).slice(0, 600)}`);
    return null;
  }
}
let failures = 0;

async function runAll(name, transcript) {
  const cards = [];
  while (cards.length < RUNS) {
    const card = await score(transcript);
    if (card) cards.push(card);
  }
  console.log(`\n${name}: overall ${cards.map((c) => `${c.overallPct}%`).join(", ")}`);
  const spreads = persona.rubric.map((criterion, i) => {
    const s = cards.map((c) => c.criteria[i].score);
    const spread = Math.max(...s) - Math.min(...s);
    console.log(`  ${criterion.name.padEnd(18)} ${s.join(" ")}  (spread ${spread})`);
    return spread;
  });
  const quotes = cards.flatMap((c) => c.criteria.flatMap((x) => x.evidence)).length;
  const average = cards.reduce((sum, c) => sum + c.overallPct, 0) / cards.length;
  console.log(`  average ${average.toFixed(0)}%, ${quotes} verified quotes`);
  return { average, maxSpread: Math.max(...spreads) };
}

const strong = await runAll("Strong conversation", STRONG);
const weak = await runAll("Weak conversation", WEAK);

// Accuracy: the mixed Marcus conversation.
let accurate = 0;
const mixedCards = [];
while (mixedCards.length < RUNS) {
  const card = await score(MIXED, marcus);
  if (card) mixedCards.push(card);
}
console.log(`\nMixed conversation (Marcus): overall ${mixedCards.map((c) => `${c.overallPct}%`).join(", ")}`);
marcus.rubric.forEach((criterion, i) => {
  console.log(`  ${criterion.name.padEnd(20)} ${mixedCards.map((c) => c.criteria[i].score).join(" ")}`);
});
for (const card of mixedCards) {
  const d = card.criteria[0]; // Discovery questions
  const quoted = d.evidence.some((q) => q.toLowerCase().includes(DISCOVERY_QUESTION));
  const denied = DENIAL.test(d.feedback) && !/\b(one|a single|only|good|open) (good )?(discovery |open )?question\b/i.test(d.feedback);
  const ok = quoted && !denied && d.score >= 2 && d.score <= 4;
  if (ok) accurate++;
  console.log(`  ${ok ? "ok  " : "MISS"} discovery ${d.score}/5, quoted=${quoted}: ${d.feedback}`);
}
console.log(`  accurate on the discovery question: ${accurate} of ${RUNS}`);

const gap = strong.average - weak.average;
const ok = gap >= 30 && strong.maxSpread <= 1 && weak.maxSpread <= 1 && accurate === RUNS;
console.log(`\nGap between strong and weak: ${gap.toFixed(0)} points (target 30 or more)`);
console.log(`Largest spread on one criterion: ${Math.max(strong.maxSpread, weak.maxSpread)} (target 1 or less)`);
console.log(`Unusable answers (the app retries these): ${failures}`);
console.log(ok ? "PASS" : "FAIL");
process.exitCode = ok ? 0 : 1;
