// Dropped-call test: a voice call whose browser vanishes mid-call (closed tab, lost Wi-Fi)
// must still be scored by the server, and an empty call must be kept as empty (so its
// minutes still count). Two throwaway calls for the demo employee with Emily, through the
// relay on this laptop:
//   1. three lines "typed" into the call, then the connection is cut with no hang-up:
//      the server must score it within 90 seconds, with no browser asking.
//   2. nothing said, then the connection is cut: the session must end up "empty".
// Both sessions are deleted afterwards. About $0.02 of Nova Sonic time plus one scorecard.
//
// LOCAL stack only, with the relay running:
//   (terminal 1) relay/.venv/Scripts/python relay/app.py
//   (terminal 2) AMPLIFY_BACKEND_URL=http://localhost:3001 RELAY_LOCAL_URL=ws://localhost:8080/ws \
//                node scripts/voice-dropped-call.mjs
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";
import {
  demoCast,
  demoPersonas,
  followPersona,
  newVoiceSession,
  outcome,
  relayLink,
  whenReady,
} from "./voice-call-kit.mjs";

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
const cast = await demoCast(service);
const [emily] = await demoPersonas(service, cast.companyId, "emily");
const created = [];

/** Starts a call, says the given lines, then cuts the connection without hanging up. */
async function droppedCall(lines) {
  const sessionId = await newVoiceSession(service, cast, emily.id);
  created.push(sessionId);
  const ws = new WebSocket(await relayLink(service, relay, sessionId));
  ws.binaryType = "arraybuffer";
  const persona = followPersona(ws);
  let mic;
  try {
    await whenReady(ws); // inside: a call that never gets ready still closes its socket
    mic = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array(3200)), 100);
    await persona.reply(); // Emily's opening line
    for (const text of lines) {
      ws.send(JSON.stringify({ type: "say", text }));
      await persona.reply();
    }
  } finally {
    // The "tab closes": no hang-up message, the connection just goes.
    clearInterval(mic);
    ws.close();
  }
  return sessionId;
}

let failedChecks = 0;
const expect = (name, ok, detail = "") => {
  if (!ok) failedChecks++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
};
try {
  const spoken = await droppedCall(LINES);
  const a = await outcome(service, spoken);
  expect("A dropped call with conversation is scored by the server", a.status === "scored" && a.card, JSON.stringify(a));
  expect("Its length is recorded", typeof a.voice_seconds === "number", JSON.stringify(a));
  if (a.card) console.log(`      ${a.card.overall_pct}%: ${a.card.summary.slice(0, 140)}`);

  const silent = await droppedCall([]);
  const b = await outcome(service, silent);
  expect("A dropped call where the employee said nothing is kept as empty", b.status === "empty", JSON.stringify(b));
} finally {
  for (const id of created) await service.from("practice_sessions").delete().eq("id", id);
}
console.log(failedChecks ? `${failedChecks} check(s) failed.` : "Dropped calls are handled by the server.");
process.exitCode = failedChecks ? 1 : 0;
