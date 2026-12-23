import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { Sha256 } from "@aws-crypto/sha256-js";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { SignatureV4 } from "@smithy/signature-v4";
import { serviceClient } from "@/lib/backend";
import { MIN_CALL_SECONDS, OLD_RELAY_MAX_SECONDS } from "@/lib/practice";
import { hasSecretHeader } from "@/lib/secret-header";

// Voice calls. The browser never talks to the voice model directly: it opens a WebSocket to
// our voice relay (AgentCore Runtime, us-east-1), using a link this server signs. The relay
// trades a one-time ticket for the call's details (the persona's hidden instructions
// included) by calling /api/relay/claim with the relay secret, so those details never pass
// through the browser.

/**
 * The longest call an older relay can run. Nova Sonic closes its stream after about 8
 * minutes; a relay that renews the stream mid-call says how long a call it can run when it
 * claims the call (`maxCallSeconds`), and one that doesn't is kept to 7 minutes. The relay
 * asks the persona to wrap up 30 seconds before the end.
 */
export { MIN_CALL_SECONDS, OLD_RELAY_MAX_SECONDS };
/** The most any call may last: 10 hours, the most a persona allows. */
const RELAY_MAX_SECONDS_LIMIT = 36000;

/**
 * How long a call the relay can run, from what it sent with its claim. A relay that can hand
 * the call over to a new connection (`handover`) has no limit of its own: the browser moves
 * the call before AWS's connection limits. Otherwise it's what one connection can run
 * (`maxCallSeconds`), or 7 minutes for a relay that doesn't say.
 */
export function relayMaxSeconds(claimed: unknown, handover?: unknown) {
  if (handover === true) return RELAY_MAX_SECONDS_LIMIT;
  return typeof claimed === "number" && Number.isFinite(claimed)
    ? Math.max(60, Math.min(RELAY_MAX_SECONDS_LIMIT, Math.floor(claimed)))
    : OLD_RELAY_MAX_SECONDS;
}

/**
 * A long call runs over several connections ("legs"): AWS ends a relay WebSocket after 60
 * minutes, and a relay session at its maxLifetime, so the browser moves the call to a new
 * connection before then. These limits stop one call being split into many connections.
 */
export const HANDOVER_GAP_SECONDS = 120; // the least time between two legs starting
export function maxCallLegs(capSeconds: number) {
  return Math.ceil(capSeconds / 600) + 2; // a relay hands over at most every 10 minutes
}
/**
 * How long the employee must pause before the persona replies (Nova 2 Sonic's turn detection:
 * HIGH 1.5 s, MEDIUM 1.75 s, LOW 2 s). An easy persona waits patiently; a hard one jumps in.
 */
export const TURN_TAKING = { easy: "LOW", medium: "MEDIUM", hard: "HIGH" } as const;

/** Calls at once across all companies before new calls are turned away (the model allows 20). */
export const VOICE_BUSY_AT = 15;
const TICKET_SECONDS = 60;
const RELAY_REGION = "us-east-1";

/** The header AgentCore passes through to the relay (custom headers need this prefix). */
export const TICKET_HEADER = "X-Amzn-Bedrock-AgentCore-Runtime-Custom-Ticket";

/** True when this deployment can make voice calls. */
export function voiceConfigured() {
  return Boolean(process.env.RELAY_LOCAL_URL || process.env.RELAY_RUNTIME_ARN) && Boolean(process.env.RELAY_SECRET);
}

function sha256(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * A new one-time ticket for a voice session; replaces any earlier ticket for it. A
 * continuation ticket joins the call already in progress (a new leg), instead of starting it.
 */
async function createTicket(sessionId: string, continuation: boolean) {
  const ticket = randomBytes(32).toString("base64url");
  const { error } = await serviceClient()
    .from("voice_tickets")
    .upsert({
      session_id: sessionId,
      ticket_hash: sha256(ticket),
      expires_at: new Date(Date.now() + TICKET_SECONDS * 1000).toISOString(),
      used_at: null,
      continuation,
    });
  if (error) throw new Error(`Could not create the call ticket: ${error.code ?? ""}`);
  return ticket;
}

/**
 * A link the employee's browser opens to start the call. On AWS it is a
 * SigV4-presigned WebSocket URL to the relay runtime, valid 60 seconds; the ticket and
 * session id are part of what's signed, so the browser can't change them. On a laptop
 * (RELAY_LOCAL_URL) it points at the relay running locally.
 */
export async function voiceLink(sessionId: string, leg = 1) {
  const ticket = await createTicket(sessionId, leg > 1);
  // Each leg gets its own relay session, so no session outlives AgentCore's maxLifetime.
  // (Session ids must be at least 33 characters; a session id is 36.)
  const runtimeSession = leg > 1 ? `${sessionId}-leg${leg}` : sessionId;
  const local = process.env.RELAY_LOCAL_URL;
  if (local) {
    const url = new URL(local);
    url.searchParams.set(TICKET_HEADER, ticket);
    url.searchParams.set("X-Amzn-Bedrock-AgentCore-Runtime-Session-Id", runtimeSession);
    return url.toString();
  }

  const arn = process.env.RELAY_RUNTIME_ARN;
  if (!arn) throw new Error("Voice relay not configured");
  const hostname = `bedrock-agentcore.${RELAY_REGION}.amazonaws.com`;
  const signer = new SignatureV4({
    service: "bedrock-agentcore",
    region: RELAY_REGION,
    credentials: defaultProvider(),
    sha256: Sha256,
  });
  const signed = await signer.presign(
    {
      method: "GET",
      protocol: "https:",
      hostname,
      path: `/runtimes/${encodeURIComponent(arn)}/ws`,
      query: {
        "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id": runtimeSession,
        [TICKET_HEADER]: ticket,
      },
      headers: { host: hostname },
    },
    { expiresIn: TICKET_SECONDS },
  );
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(signed.query ?? {})) {
    for (const v of Array.isArray(value) ? value : [value]) if (v != null) query.append(key, v);
  }
  return `wss://${hostname}${signed.path}?${query.toString()}`;
}

/**
 * Could this call still be going on? A call ends at its limit; allow 2 minutes for the goodbye
 * and the relay's report. A call that never connected isn't live here (see liveVoiceCalls).
 */
export function callMayBeLive(relayStartedAt: string | null, callCapSeconds: number | null, now = Date.now()) {
  if (!relayStartedAt) return false;
  const ends = new Date(relayStartedAt).getTime() + ((callCapSeconds ?? OLD_RELAY_MAX_SECONDS) + 120) * 1000;
  return ends > now;
}

/**
 * Voice calls happening now, across all companies: connected and still within their limit
 * (plus 2 minutes' grace), or started in the last 2 minutes and still connecting.
 */
export async function liveVoiceCalls() {
  const db = serviceClient();
  const now = Date.now();
  const [connected, connecting] = await Promise.all([
    db
      .from("practice_sessions")
      .select("relay_started_at, call_cap_seconds")
      .eq("mode", "voice")
      .eq("status", "active")
      // No call is longer than 10 hours, so older ones can't be live.
      .gt("relay_started_at", new Date(now - 10 * 3600_000).toISOString()),
    db
      .from("practice_sessions")
      .select("id", { count: "exact", head: true })
      .eq("mode", "voice")
      .eq("status", "active")
      .is("relay_started_at", null)
      .gt("started_at", new Date(now - 2 * 60_000).toISOString()),
  ]);
  if (connected.error || connecting.error) throw new Error("Could not count live calls");
  const live = (connected.data ?? []).filter((c) => callMayBeLive(c.relay_started_at, c.call_cap_seconds, now)).length;
  return live + (connecting.count ?? 0);
}

/** Seconds of voice practice this employee has left today (their own and their company's). */
export async function voiceSecondsLeftToday(userId: string) {
  const { data, error } = await serviceClient().rpc("voice_seconds_left", { p_user: userId });
  if (error || typeof data !== "number") throw new Error(`Could not read today's voice minutes: ${error?.code ?? ""}`);
  return data;
}

/** Which limit ran out: "month" (the plan's minutes this month) or "day" (the daily caps). */
export async function voiceLimitReason(userId: string): Promise<"month" | "day"> {
  const { data, error } = await serviceClient().rpc("voice_limit_reason", { p_user: userId });
  if (error) console.error("voice limit reason unavailable:", error.code ?? "");
  return data === "month" ? "month" : "day";
}

/** A call's limit in seconds: the persona's limit, within today's minutes and the relay's limit. */
export function callCapSeconds(callMinutes: number, secondsLeftToday: number, relayMax = RELAY_MAX_SECONDS_LIMIT) {
  return Math.max(0, Math.min(callMinutes * 60, secondsLeftToday, relayMax));
}

/** A persona's longest call in words ("10 minutes", "1 hour 30 minutes"). */
export function callMinutesText(callMinutes: number) {
  const hours = Math.floor(callMinutes / 60);
  const minutes = callMinutes % 60;
  const h = hours ? `${hours} hour${hours === 1 ? "" : "s"}` : "";
  const m = minutes ? `${minutes} minute${minutes === 1 ? "" : "s"}` : "";
  return [h, m].filter(Boolean).join(" ") || "1 minute";
}

/** Seconds of the call already used (0 before the relay connects). */
export function secondsUsed(relayStartedAt: string | null) {
  if (!relayStartedAt) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(relayStartedAt).getTime()) / 1000));
}

/** Whether a request came from our voice relay. Compared in constant time. */
export function fromRelay(request: Request) {
  return hasSecretHeader(request, "x-relay-secret", process.env.RELAY_SECRET);
}

/**
 * Uses a ticket: returns its session id (and whether it continues a call in progress) if the
 * ticket is valid, unused and not expired, and marks it used, so it works exactly once.
 */
export async function redeemTicket(ticket: string) {
  if (!ticket || ticket.length > 100) return null;
  const { data, error } = await serviceClient()
    .from("voice_tickets")
    .update({ used_at: new Date().toISOString() })
    .eq("ticket_hash", sha256(ticket))
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("session_id, continuation");
  if (error) throw new Error(`Could not check the call ticket: ${error.code ?? ""}`);
  const row = data?.[0];
  return row ? { sessionId: row.session_id, continuation: row.continuation } : null;
}
