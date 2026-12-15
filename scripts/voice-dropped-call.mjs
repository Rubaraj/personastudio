// Dropped-call test: a voice call whose browser vanishes mid-call (closed tab, lost Wi-Fi)
// must still be scored by the server, and an empty call must be cleared. Two throwaway calls
// for the demo employee with Emily, through the relay on this laptop:
//   1. three lines "typed" into the call, then the connection is cut with no hang-up:
//      the server must score it within a minute, with no browser asking.
//   2. nothing said, then the connection is cut: the session must be deleted.
// Both sessions are deleted afterwards. About $0.02 of Nova Sonic time plus one scorecard.
//
// LOCAL stack only, with the relay running:
//   (terminal 1) relay/.venv/Scripts/python relay/app.py
//   (terminal 2) AMPLIFY_BACKEND_URL=http://localhost:3001 RELAY_LOCAL_URL=ws://localhost:8080/ws \
//                node scripts/voice-dropped-call.mjs
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

const url = process.env.AMPLIFY_BACKEND_URL;
const relay = process.env.RELAY_LOCAL_URL;
if (!url || !relay) {
  console.error("Set AMPLIFY_BACKEND_URL and RELAY_LOCAL_URL (local stack only).");
  process.exit(1);
}

const LINES = [
  "Hi Emily, I'm really sorry the replacement arrived cracked as well. That's not okay.",
  "I'll process the full refund for you myself, right now, while we're on the phone.",
  "You'll get a confirmation email within the hour, and the money back in three working days.",
];

const service = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("voice-dropped-call") });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { data: demo } = await service.from("companies").select("id").eq("is_demo", true).single();
const { data: employee } = await service
  .from("members").select("user_id").eq("company_id", demo.id).eq("role", "employee").limit(1).single();
const { data: emily } = await service
  .from("personas").select("id").eq("company_id", demo.id).ilike("persona_name", "Emily%").single();

/** Starts a call, says the given lines, then cuts the connection without hanging up. */
async function droppedCall(lines) {
  const { data: session } = await service
    .from("practice_sessions")
    .insert({ company_id: demo.id, persona_id: emily.id, employee_id: employee.user_id, mode: "voice" })
    .select("id").single();
  const ticket = randomBytes(32).toString("base64url");
  await service.from("voice_tickets").insert({
    session_id: session.id,
    ticket_hash: createHash("sha256").update(ticket).digest("hex"),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const link = new URL(relay);
  link.searchParams.set("X-Amzn-Bedrock-AgentCore-Runtime-Custom-Ticket", ticket);
  const ws = new WebSocket(link);
  ws.binaryType = "arraybuffer";
  let lastAudio = 0;
  let ready = false;
  let failed = null;
  ws.onmessage = (m) => {
    if (typeof m.data !== "string") lastAudio = Date.now();
    else {
      const e = JSON.parse(m.data);
      if (e.type === "ready") ready = true;
      if (e.type === "error") failed = e.message;
    }
  };
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const mic = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array(3200)), 100);
  const quiet = async () => {
    const start = Date.now();
    while (Date.now() - start < 20_000 && (lastAudio < start || Date.now() - lastAudio < 2500)) await sleep(200);
  };
  while (!ready && !failed) await sleep(100);
  if (failed) throw new Error(`relay refused the call: ${failed}`);
  await quiet(); // Emily's opening line
  for (const text of lines) {
    ws.send(JSON.stringify({ type: "say", text }));
    await quiet();
  }
  // The "tab closes": no hang-up message, the connection just goes.
  clearInterval(mic);
  ws.close();
  return session.id;
}

/** Waits up to a minute for the server to finish with the session. */
async function outcome(sessionId) {
  for (let i = 0; i < 60; i++) {
    const { data } = await service.from("practice_sessions").select("status, voice_seconds").eq("id", sessionId).maybeSingle();
    if (!data) return { gone: true };
    if (data.status === "scored" || data.status === "score_failed") {
      const { data: card } = await service.from("scorecards").select("overall_pct, summary").eq("session_id", sessionId).maybeSingle();
      return { ...data, card };
    }
    await sleep(1000);
  }
  return { timedOut: true };
}

const created = [];
let failedChecks = 0;
const expect = (name, ok, detail = "") => {
  if (!ok) failedChecks++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
};
try {
  const spoken = await droppedCall(LINES);
  created.push(spoken);
  const a = await outcome(spoken);
  expect("A dropped call with conversation is scored by the server", a.status === "scored" && a.card, JSON.stringify(a));
  expect("Its length is recorded", typeof a.voice_seconds === "number", JSON.stringify(a));
  if (a.card) console.log(`      ${a.card.overall_pct}%: ${a.card.summary.slice(0, 140)}`);

  const silent = await droppedCall([]);
  created.push(silent);
  const b = await outcome(silent);
  expect("A dropped call where the employee said nothing is cleared", b.gone === true, JSON.stringify(b));
} finally {
  for (const id of created) await service.from("practice_sessions").delete().eq("id", id);
}
console.log(failedChecks ? `${failedChecks} check(s) failed.` : "Dropped calls are handled by the server.");
process.exitCode = failedChecks ? 1 : 0;
