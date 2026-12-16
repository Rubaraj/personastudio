// Long-call test: a voice call must carry on, with nothing lost, while the relay moves it to
// a new Nova Sonic stream (it does that every few minutes, because a stream lasts about 8),
// and while the call moves to a new relay connection (a handover, before AWS's connection
// limits): this script does what the browser does when the relay asks.
// A scripted call "types" the employee's lines into a real call through the relay, paced
// like a conversation, for RUN_SECONDS. Then it checks the saved transcript: every typed line
// is there exactly once and in order, the persona answered throughout, and the call ended
// once. The throwaway session is deleted afterwards.
//
// LOCAL stack only, with the relay renewing streams every minute instead of every six, and
// pretending a connection lasts 5 minutes, handing over after 2.5:
//   (terminal 1) SONIC_SWAP_AFTER=60 SESSION_MAX_SECONDS=300 HANDOVER_AFTER=150 \
//                relay/.venv/Scripts/python relay/app.py
//   (terminal 2) AMPLIFY_BACKEND_URL=http://localhost:3001 RELAY_LOCAL_URL=ws://localhost:8080/ws \
//                node scripts/voice-long-call.mjs
// Options: ONLY=Priya (persona, default Emily), RUN_SECONDS=420.
// Then check the relay's log for "sonic swap" and "handover" lines. A 7-minute run costs
// about $0.09.
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { defaultChainCredentialsProvider } from "@aws-amplifygen3/auth-js/server";

const url = process.env.AMPLIFY_BACKEND_URL;
const relay = process.env.RELAY_LOCAL_URL;
if (!url?.startsWith("http://localhost") || !relay?.startsWith("ws://localhost")) {
  console.error("Run this against the local stack and a local relay only (see the top of this file).");
  process.exit(1);
}
const RUN_SECONDS = Number(process.env.RUN_SECONDS ?? 420);
const LINES = [
  "Hi, thanks for calling. Can you tell me what happened?",
  "I'm sorry to hear that. When did it first happen?",
  "Okay. What have you tried so far?",
  "Thanks for trying that. What did you see on the screen?",
  "Got it. Can you read me the reference number, slowly?",
  "Thank you. Let me check that on my side for a moment.",
  "I can see the record now. It says the order shipped on Monday.",
  "That's not good enough, I agree. Let me find a fix.",
  "Would a replacement this week work for you?",
  "I can also arrange a courier to collect the old one.",
  "What time tomorrow suits you for the collection?",
  "Great. And is the address on file still correct?",
  "Perfect. I'll send a confirmation email in the next hour.",
  "Is there anything else that worried you about this?",
  "I understand. I'll add a note so the next agent knows the history.",
  "Can I check your phone number in case the courier needs you?",
  "Thanks. Do you have any questions about the replacement?",
  "It should arrive by Thursday. I'll track it myself.",
  "If it doesn't arrive, call this number and quote the reference.",
  "Is there anything else I can help you with today?",
  "Thanks for your patience today. I know this was frustrating.",
  "One last thing: would you like a call when it ships?",
  "Okay, I'll set that up now.",
  "All done. You'll get a text and an email.",
  "Thank you, and have a good rest of your day.",
];

const service = createClient(url, { awsCredentialsProvider: defaultChainCredentialsProvider("voice-long-call") });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { data: demo } = await service.from("companies").select("id").eq("is_demo", true).single();
const { data: employee } = await service
  .from("members").select("user_id").eq("company_id", demo.id).eq("role", "employee").limit(1).single();
const { data: persona } = await service
  .from("personas").select("id, persona_name").eq("company_id", demo.id)
  .ilike("persona_name", `${process.env.ONLY ?? "Emily"}%`).limit(1).single();

const { data: session } = await service
  .from("practice_sessions")
  .insert({ company_id: demo.id, persona_id: persona.id, employee_id: employee.user_id, mode: "voice" })
  .select("id").single();
let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
};

try {
  // A one-time link to the relay, as the voice-link route makes it (continuation: a new leg).
  const link = async (continuation, leg) => {
    const ticket = randomBytes(32).toString("base64url");
    await service.from("voice_tickets").upsert({
      session_id: session.id,
      ticket_hash: createHash("sha256").update(ticket).digest("hex"),
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      used_at: null,
      continuation,
    });
    const u = new URL(relay);
    u.searchParams.set("X-Amzn-Bedrock-AgentCore-Runtime-Custom-Ticket", ticket);
    u.searchParams.set("X-Amzn-Bedrock-AgentCore-Runtime-Session-Id", leg > 1 ? `${session.id}-leg${leg}` : session.id);
    return u;
  };
  // playEnd: when the persona's audio received so far would finish playing (24 kHz, 16-bit).
  let playEnd = 0;
  let ready = false;
  const ended = [];
  let handovers = 0;
  let handingOver = false; // like the browser: what's said meanwhile waits for the new leg
  let ws;
  const onAudio = (m) => {
    playEnd = Math.max(playEnd, Date.now()) + (m.data.byteLength / 48000) * 1000;
  };
  // The call's connection: its events drive the call.
  const listen = (socket) => {
    socket.onmessage = (m) => {
      if (typeof m.data !== "string") return onAudio(m);
      const e = JSON.parse(m.data);
      if (e.type === "ready") ready = true;
      if (e.type === "clear") playEnd = Date.now();
      if (e.type === "ended" || e.type === "error") ended.push(e.reason ?? e.message);
      if (e.type === "handover") void handOver(socket);
    };
  };
  // What the browser does when the relay asks: open the next leg alongside; once it's ready,
  // move the microphone to it and let the old one go.
  const handOver = async (old) => {
    handingOver = true;
    const leg = handovers + 2;
    const next = new WebSocket(await link(true, leg));
    next.binaryType = "arraybuffer";
    next.onmessage = (m) => {
      if (typeof m.data !== "string") return;
      const e = JSON.parse(m.data);
      if (e.type === "error") {
        console.log(`  handover to leg ${leg} refused: ${e.message}`);
        old.send(JSON.stringify({ type: "handover-failed" }));
        handingOver = false;
        return;
      }
      if (e.type !== "ready") return;
      ws = next;
      listen(next);
      old.onmessage = (m2) => typeof m2.data !== "string" && onAudio(m2);
      old.send(JSON.stringify({ type: "handover-done" }));
      handovers++;
      handingOver = false;
      console.log(`  moved to leg ${leg} at ${Math.round((Date.now() - started) / 1000)} s`);
    };
  };
  ws = new WebSocket(await link(false, 1));
  ws.binaryType = "arraybuffer";
  listen(ws);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const started = Date.now();
  const mic = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array(3200)), 100);
  // Wait for the persona's reply to start, then until it would have finished playing.
  const turn = async () => {
    const s = Date.now();
    while (!ended.length && playEnd < s && Date.now() - s < 25_000) await sleep(200);
    while (!ended.length && Date.now() < playEnd + 2000) await sleep(200);
  };
  while (!ready && !ended.length) await sleep(100);
  await turn(); // the opening line
  const typed = [];
  for (let i = 0; !ended.length && Date.now() - started < RUN_SECONDS * 1000; i++) {
    const text = LINES[i % LINES.length] + (i >= LINES.length ? ` (${Math.floor(i / LINES.length) + 1})` : "");
    while (handingOver && !ended.length) await sleep(100);
    ws.send(JSON.stringify({ type: "say", text }));
    typed.push(text);
    await turn();
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  const droppedEarly = ended.length > 0;
  ws.send(JSON.stringify({ type: "end" }));
  for (let i = 0; i < 100 && !ended.length; i++) await sleep(100);
  await sleep(1500);
  clearInterval(mic);
  ws.close();
  await sleep(8000); // the server scores the call

  const { data: lines } = await service
    .from("messages").select("seq, speaker, text").eq("session_id", session.id).order("seq");
  const { data: row } = await service
    .from("practice_sessions").select("voice_seconds, status").eq("id", session.id).single();
  const said = lines.filter((l) => l.speaker === "employee").map((l) => l.text);
  const persona = lines.filter((l) => l.speaker === "persona");
  console.log(`\n${persona.length} persona lines, ${said.length} employee lines, ${seconds} s\n`);
  check(`The call ran ${RUN_SECONDS} s without dropping`, !droppedEarly, droppedEarly ? `ended: ${ended.join(", ")}` : "");
  check("The call moved to a new connection at least once", handovers >= 1, `${handovers} handovers`);
  check("Every typed line was saved exactly once, in order", JSON.stringify(said) === JSON.stringify(typed),
    `${typed.length} typed, ${said.length} saved`);
  const answered = lines.every((l, i) => l.speaker !== "employee" || lines[i + 1]?.speaker === "persona" || i === lines.length - 1);
  check("The persona answered every line", answered);
  check("The call ended once", ended.length === 1, ended.join(", "));
  check("The server recorded the call's length", Math.abs((row?.voice_seconds ?? 0) - seconds) <= 15,
    `${row?.voice_seconds} s recorded`);
  check("The call was scored", row?.status === "scored", row?.status);
  if (process.env.SHOW_ALL) for (const l of lines) console.log(`  ${l.seq} ${l.speaker}: ${l.text.slice(0, 100)}`);
} finally {
  await service.from("practice_sessions").delete().eq("id", session.id);
}
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exitCode = failures ? 1 : 0;
