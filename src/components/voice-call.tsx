"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import { endPractice } from "@/app/practice-actions";
import { EndPracticeButton, StartPracticeButton, StartVoicePracticeButton } from "@/components/practice-buttons";
import { MessageBubble } from "@/components/transcript";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";
import { type VoiceOutput, createVoiceOutput } from "@/lib/echo-safe-output";
import {
  type Microphone,
  isPhoneLike,
  isSoftwareInput,
  listMicrophones,
  microphoneFor,
  microphoneProblem,
  onHeadphonesChange,
  openMicrophone,
  rememberMicrophone,
  savedMicrophone,
  setUsingHeadphones,
  usingHeadphones,
} from "@/lib/microphones";
import { type ChatMessage, MIN_CALL_SECONDS } from "@/lib/practice";

type Line = { speaker: ChatMessage["speaker"]; text: string };
type Phase = "idle" | "connecting" | "live" | "ended" | "failed";
type MicChunk = { pcm: ArrayBuffer; level: number };

type RelayEvent =
  | { type: "ready"; secondsLeft: number }
  | { type: "caption"; speaker: Line["speaker"]; text: string }
  | { type: "clear" }
  | { type: "ended"; reason: "time" | "hangup" | "error" }
  | { type: "error"; message: string; code?: "no_minutes" | "call_used" }
  | { type: "handover" }
  | { type: "drop-caption"; text: string };

/** How long a new connection may take to be ready before a handover is given up (and retried). */
const HANDOVER_TIMEOUT_MS = 20_000;
/** Microphone audio held during a handover: at most 30 seconds (100 ms chunks). */
const HOLD_MAX_CHUNKS = 300;

const selectClass =
  "h-10 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 sm:h-8 sm:max-w-sm md:text-sm dark:bg-input/30";

/**
 * The speaker guard (phones without headphones): while the persona's voice plays, and this
 * long after, the microphone sends silence, so the persona can't hear itself from the speaker.
 */
const GUARD_TAIL_S = 0.3;
/** ...unless the employee is clearly talking over it: louder than this (peak, 0..1)... */
const BARGE_MIN_PEAK = 0.3;
/** ...and this many times the echo heard so far... */
const BARGE_RATIO = 2;
/** ...for this many 100 ms chunks in a row. */
const BARGE_CHUNKS = 3;

/** Below this, a microphone is sending pure silence: almost always a software input. */
const DEAD_SILENCE = 0.0005;

/** When the call ends, as a time: seconds left from now. */
function deadlineIn(seconds: number) {
  return Date.now() + seconds * 1000;
}

function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const squash = (t: string) => t.replace(/\s+/g, " ").trim();

/** Takes back the employee caption the relay found to be the persona's own echo. */
function dropCaption(lines: Line[], text: string): Line[] {
  const t = squash(text);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].speaker !== "employee") continue;
    const line = squash(lines[i].text);
    if (line === t) return [...lines.slice(0, i), ...lines.slice(i + 1)];
    if (line.endsWith(t)) return lines.map((l, j) => (j === i ? { ...l, text: squash(line.slice(0, -t.length)) } : l));
    return lines;
  }
  return lines;
}

const noSubscription = () => () => {};

/** Adds a caption, joining it to the last line when the same person is still talking. */
function addCaption(lines: Line[], speaker: Line["speaker"], text: string): Line[] {
  const t = text.trim();
  if (!t) return lines;
  const last = lines.at(-1);
  if (last?.speaker === speaker) return [...lines.slice(0, -1), { speaker, text: `${last.text} ${t}` }];
  return [...lines, { speaker, text: t }];
}

/** How loud the microphone is, so the employee can see it hears them. */
function LevelMeter({ level }: { level: number }) {
  // Square root, so normal speech fills a good part of the bar.
  const pct = Math.min(100, Math.round(Math.sqrt(level) * 100));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-muted sm:max-w-sm"
      role="meter"
      aria-label="Microphone level"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-100" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * The live voice call with a persona. The microphone goes to our voice relay as 16 kHz
 * audio; the persona's voice comes back as 24 kHz audio and plays from a queue. Captions
 * show both sides. The persona's hidden instructions never reach this page.
 *
 * The employee picks and tests the microphone first: the system default is often a
 * software input that records only silence. One session is one call: hanging up (or the
 * time running out) scores it, or clears it away if nothing was said. A dropped call can't
 * be rejoined; the employee gets the score for what they said, or starts a new call.
 *
 * A long call runs over several connections: AWS ends a relay connection after 60 minutes
 * (or the relay's own session limit), so before then the relay asks for a handover. This
 * page opens a new connection alongside, and once it's ready moves the microphone to it and
 * lets the old one go. The persona carries on from the transcript; the employee doesn't
 * notice.
 */
export function VoiceCall({
  sessionId,
  personaId,
  personaName,
  initialMessages,
  initialSecondsLeft,
  alreadyStarted,
  minutesScope = "day",
}: {
  sessionId: string;
  personaId: string;
  personaName: string;
  initialMessages: ChatMessage[];
  initialSecondsLeft: number;
  /** The call already connected once (on an earlier visit): it's over. */
  alreadyStarted: boolean;
  /** Which minutes run out first: today's (the daily caps) or this month's (the plan's). */
  minutesScope?: "day" | "month";
}) {
  const [phase, setPhaseState] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [lines, setLines] = useState<Line[]>(initialMessages.map((m) => ({ speaker: m.speaker, text: m.text })));
  const [secondsLeft, setSecondsLeft] = useState(initialSecondsLeft);
  const [muted, setMuted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [personaTalking, setPersonaTalking] = useState(false);
  const [mics, setMics] = useState<Microphone[]>([]);
  const [micId, setMicId] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [silent, setSilent] = useState(false);
  const [testing, setTesting] = useState(false);
  const [openingMic, setOpeningMic] = useState(false);
  const [finishing, startFinishing] = useTransition();
  // Set once the call has connected: from then on it can only end, never be joined again.
  const [callOver, setCallOver] = useState(alreadyStarted);
  // Not enough of today's voice minutes left to start a call (checked again when it connects).
  const [noMinutes, setNoMinutes] = useState(!alreadyStarted && initialSecondsLeft < MIN_CALL_SECONDS);
  // Phones: the speaker guard is on unless the employee says they use headphones.
  const phone = useSyncExternalStore(noSubscription, isPhoneLike, () => false);
  const headphones = useSyncExternalStore(onHeadphonesChange, usingHeadphones, () => false);
  const guardOn = useRef(false);
  useEffect(() => {
    guardOn.current = phone && !headphones;
  }, [phone, headphones]);

  const ws = useRef<WebSocket | null>(null);
  // The next connection while a handover is under way, and the microphone audio held
  // meanwhile (it goes to whichever connection carries the call on, so no words are lost).
  const nextWs = useRef<WebSocket | null>(null);
  const held = useRef<ArrayBuffer[] | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const worklet = useRef<AudioWorkletNode | null>(null);
  const source = useRef<MediaStreamAudioSourceNode | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const output = useRef<VoiceOutput | null>(null);
  const playing = useRef<Set<AudioBufferSourceNode>>(new Set());
  // The speaker guard: the echo level heard so far, loud chunks in a row, and whether the
  // employee has broken through (until the persona stops).
  const guard = useRef({ floor: 0, loud: [] as ArrayBuffer[], open: false });
  const playAt = useRef(0);
  const mutedRef = useRef(false);
  const quietSince = useRef<number | null>(null);
  const deadline = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  // False once the employee has left the page: nothing async may open a microphone, a
  // connection or a redirect after that.
  const alive = useRef(true);
  // Timers that act after a delay (hanging up once the last words have played).
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  // A handover under way: its link request and its time limit, both stopped on hang-up.
  const handoverAbort = useRef<AbortController | null>(null);
  const handoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hangingUp = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines]);

  useEffect(() => {
    if (phase !== "live") return;
    const timer = setInterval(() => setSecondsLeft(Math.max(0, (deadline.current - Date.now()) / 1000)), 500);
    return () => clearInterval(timer);
  }, [phase]);

  // Keep the list up to date when a headset is plugged in or out.
  useEffect(() => {
    const devices = navigator.mediaDevices;
    if (!devices?.addEventListener) return;
    const refresh = () => void listMicrophones().then(setMics).catch(() => {});
    devices.addEventListener("devicechange", refresh);
    return () => devices.removeEventListener("devicechange", refresh);
  }, []);

  // Hang up if the employee leaves the page mid-call.
  useEffect(() => {
    alive.current = true;
    const nodes = playing.current;
    const pending = timers.current;
    return () => {
      alive.current = false;
      for (const t of pending) clearTimeout(t);
      pending.clear();
      stopHandover();
      for (const node of nodes) {
        try {
          node.stop();
        } catch {}
      }
      stream.current?.getTracks().forEach((t) => t.stop());
      ws.current?.close();
      nextWs.current?.close();
      output.current?.close();
      void audio.current?.close().catch(() => {});
    };
  }, []);

  function stopPlayback() {
    for (const node of playing.current) {
      try {
        node.stop();
      } catch {}
    }
    playing.current.clear();
    playAt.current = 0;
    setPersonaTalking(false);
  }

  /** Runs `fn` after `ms`, unless the employee has left the page by then. */
  function later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      timers.current.delete(t);
      if (alive.current) fn();
    }, ms);
    timers.current.add(t);
  }

  /** Stops a handover under way: its link request, its time limit and its new connection. */
  function stopHandover() {
    handoverAbort.current?.abort();
    handoverAbort.current = null;
    if (handoverTimer.current) clearTimeout(handoverTimer.current);
    handoverTimer.current = null;
    const next = nextWs.current;
    nextWs.current = null;
    if (next) {
      next.onclose = null;
      next.onmessage = null;
      next.close();
    }
  }

  function stopEverything() {
    stopHandover();
    stopPlayback();
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    source.current = null;
    worklet.current = null;
    if (ws.current && ws.current.readyState <= WebSocket.OPEN) ws.current.close();
    ws.current = null;
    nextWs.current?.close();
    nextWs.current = null;
    held.current = null;
    output.current?.close();
    output.current = null;
    void audio.current?.close().catch(() => {});
    audio.current = null;
    quietSince.current = null;
    setLevel(0);
    setSilent(false);
    setTesting(false);
  }

  /**
   * The speaker guard: what to send for this chunk on a phone speaker. Silence while the
   * persona's voice plays, unless the employee is clearly talking over it; then the loud
   * chunks so far are sent too, so their first words aren't lost.
   */
  function guarded(pcm: ArrayBuffer, peak: number): ArrayBuffer[] {
    const ctx = audio.current;
    const g = guard.current;
    const personaAudible = ctx !== null && playAt.current > 0 && ctx.currentTime < playAt.current + GUARD_TAIL_S;
    if (!personaAudible) {
      g.open = false;
      g.loud = [];
      return [pcm];
    }
    if (g.open) return [pcm];
    if (peak > Math.max(BARGE_MIN_PEAK, g.floor * BARGE_RATIO)) {
      g.loud.push(pcm);
      if (g.loud.length >= BARGE_CHUNKS) {
        g.open = true;
        const through = g.loud;
        g.loud = [];
        return through;
      }
    } else {
      g.loud = [];
      g.floor = g.floor * 0.9 + peak * 0.1;
    }
    return [new ArrayBuffer(pcm.byteLength)];
  }

  /** Every 100 ms of microphone audio: send it to the call (if one is open) and update the meter. */
  function onMicChunk({ pcm, level: peak }: MicChunk) {
    const socket = ws.current;
    // Muted: keep sending silence, so the call stays open and the persona waits.
    const chunks = mutedRef.current
      ? [new ArrayBuffer(pcm.byteLength)]
      : guardOn.current
        ? guarded(pcm, peak)
        : [pcm];
    for (const chunk of chunks) {
      if (held.current && held.current.length < HOLD_MAX_CHUNKS) {
        // A handover is under way: hold what's said for the connection that carries on, and
        // send the old one silence, so it doesn't start a reply it can't finish.
        held.current.push(chunk);
        if (socket?.readyState === WebSocket.OPEN) socket.send(new ArrayBuffer(chunk.byteLength));
      } else if (socket?.readyState === WebSocket.OPEN) socket.send(chunk);
    }
    setLevel(mutedRef.current ? 0 : peak);
    const now = Date.now();
    if (peak > DEAD_SILENCE) {
      quietSince.current = null;
      setSilent(false);
    } else if (quietSince.current === null) {
      quietSince.current = now;
    } else if (now - quietSince.current > 4000) {
      setSilent(true);
    }
  }

  /**
   * Sets up the page's audio. Must start inside a click: browsers only let audio play when
   * it was started by the person, so the context is created before anything is awaited.
   */
  async function ensureAudio(): Promise<boolean> {
    if (audio.current && worklet.current) return true;
    const ctx = new AudioContext();
    audio.current = ctx;
    try {
      await ctx.audioWorklet.addModule("/mic-worklet.js");
    } catch {
      setProblem("This browser can't run voice calls. Try the latest Chrome, Edge or Safari, or practise by text.");
      return false;
    }
    // Left the page (or hung up) while this was starting: the cleanup has already run, so stop
    // here rather than build on a closed AudioContext.
    const gone = () => !alive.current || audio.current !== ctx;
    if (gone()) return false;
    await ctx.resume().catch(() => {});
    if (gone()) return false;
    const node = new AudioWorkletNode(ctx, "mic-processor");
    // The browser only runs audio steps that lead to the speakers. Silenced, so you don't hear yourself.
    const silence = ctx.createGain();
    silence.gain.value = 0;
    node.connect(silence).connect(ctx.destination);
    node.port.onmessage = (m: MessageEvent<MicChunk>) => onMicChunk(m.data);
    worklet.current = node;
    // The persona's voice plays where the echo cancelling can take it out of the microphone.
    const out = await createVoiceOutput(ctx);
    if (gone()) {
      out.close(); // its connections would otherwise stay open after the page has gone
      return false;
    }
    output.current = out;
    return true;
  }

  /**
   * Opens a microphone and connects it, replacing the one in use (this works mid-call).
   * With no choice made, it starts from the system default and then moves to the
   * microphone picked before on this device, or off a software input onto a real one.
   */
  async function connectMicrophone(wanted: string | null): Promise<boolean> {
    const ctx = audio.current;
    const node = worklet.current;
    if (!ctx || !node) return false;

    let mic: MediaStream;
    try {
      mic = await openMicrophone(wanted);
    } catch (e) {
      setProblem(microphoneProblem(e));
      return false;
    }
    // Names are only available once the microphone is allowed. The list shows straight away,
    // so another microphone can be picked even if the one below fails.
    const list = await listMicrophones().catch(() => [] as Microphone[]);
    if (!alive.current) {
      mic.getTracks().forEach((t) => t.stop());
      return false;
    }
    setMics(list);
    if (!wanted) {
      const current = mic.getAudioTracks()[0];
      const better =
        savedMicrophone(list) ??
        (isSoftwareInput(current?.label ?? "") ? list.find((m) => !isSoftwareInput(m.label)) : undefined);
      if (better && better.id !== microphoneFor(list, current)?.id) {
        mic.getTracks().forEach((t) => t.stop());
        try {
          mic = await openMicrophone(better.id);
        } catch {
          // That microphone is busy or gone: carry on with the default one.
          try {
            mic = await openMicrophone(null);
          } catch (e) {
            setProblem(microphoneProblem(e));
            return false;
          }
        }
        if (!alive.current) {
          mic.getTracks().forEach((t) => t.stop());
          return false;
        }
      }
    }

    source.current?.disconnect();
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = mic;
    source.current = ctx.createMediaStreamSource(mic);
    source.current.connect(node);

    const track = mic.getAudioTracks()[0];
    track?.addEventListener("ended", () =>
      setProblem("Your microphone was disconnected. Plug it back in, or pick another one above."),
    );
    setMicId(microphoneFor(list, track)?.id ?? null);
    quietSince.current = null;
    setSilent(false);
    setProblem(null);
    return true;
  }

  /** Before the call: open the microphone and show its level, without calling anyone. */
  async function testMicrophone() {
    setProblem(null);
    setOpeningMic(true);
    try {
      if (!(await ensureAudio()) || !(await connectMicrophone(micId))) {
        stopEverything();
        return;
      }
      setTesting(true);
    } finally {
      setOpeningMic(false);
    }
  }

  async function pickMicrophone(id: string) {
    const mic = mics.find((m) => m.id === id);
    if (mic) rememberMicrophone(mic);
    setMicId(id);
    setProblem(null);
    if (!(await ensureAudio())) return;
    if (await connectMicrophone(id)) {
      if (phaseRef.current !== "live" && phaseRef.current !== "connecting") setTesting(true);
    }
  }

  function play(pcm: ArrayBuffer) {
    const ctx = audio.current;
    if (!ctx || pcm.byteLength < 2) return;
    const samples = new Int16Array(pcm);
    const buffer = ctx.createBuffer(1, samples.length, 24000);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 0x8000;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(output.current?.node ?? ctx.destination);
    const at = Math.max(ctx.currentTime + 0.03, playAt.current);
    node.start(at);
    playAt.current = at + buffer.duration;
    playing.current.add(node);
    setPersonaTalking(true);
    node.onended = () => {
      playing.current.delete(node);
      if (playing.current.size === 0) setPersonaTalking(false);
    };
  }

  /** The call is over: score it (or clear it away if nothing was said). */
  function finish() {
    const form = new FormData();
    form.set("sessionId", sessionId);
    form.set("personaId", personaId);
    startFinishing(async () => {
      await endPractice(form);
    });
  }

  function onRelay(event: RelayEvent) {
    if (event.type === "ready") {
      setCallOver(true);
      deadline.current = deadlineIn(event.secondsLeft);
      setSecondsLeft(event.secondsLeft);
      setPhase("live");
    } else if (event.type === "caption") {
      setLines((l) => addCaption(l, event.speaker, event.text));
    } else if (event.type === "drop-caption") {
      setLines((l) => dropCaption(l, event.text));
    } else if (event.type === "clear") {
      stopPlayback();
    } else if (event.type === "ended") {
      // Let the persona's last words finish playing, then hang up.
      const wait = audio.current ? Math.max(0, playAt.current - audio.current.currentTime) * 1000 : 0;
      if (event.reason === "error") {
        later(stopEverything, wait + 300);
        setProblem("The call dropped.");
        setPhase("failed");
        return;
      }
      setPhase("ended");
      // Give the relay a moment to save the last line, then score. (If the employee has left
      // the page, the relay's report scores it.)
      later(() => {
        stopEverything();
        finish();
      }, Math.max(wait + 300, 1500));
    } else if (event.type === "error") {
      if (event.code === "no_minutes") setNoMinutes(true);
      if (event.code === "call_used") setCallOver(true);
      setProblem(event.code === "no_minutes" ? null : event.message); // the panel below says so
      setPhase("failed");
      stopEverything();
    } else if (event.type === "handover") {
      void handOver();
    }
  }

  /** Makes this the call's connection: its events drive the call, and a drop ends it. */
  function listen(socket: WebSocket) {
    socket.onmessage = (m) => {
      if (typeof m.data === "string") {
        try {
          onRelay(JSON.parse(m.data) as RelayEvent);
        } catch {}
      } else {
        play(m.data as ArrayBuffer);
      }
    };
    socket.onclose = () => {
      if (ws.current !== socket) return;
      const p = phaseRef.current;
      if (p !== "connecting" && p !== "live") return;
      setProblem(p === "connecting" ? "We couldn't connect the call. Please try again in a moment." : "The call dropped.");
      setPhase("failed");
      stopEverything();
    };
  }

  /**
   * Moves the call to a new connection, when the relay asks. The old connection carries the
   * call until the new one is ready; if anything goes wrong, the call stays on the old one
   * and the relay asks again later.
   */
  async function handOver() {
    const old = ws.current;
    if (!old || nextWs.current || held.current || hangingUp.current || phaseRef.current !== "live") return;
    held.current = [];
    const abort = new AbortController();
    handoverAbort.current = abort;
    // Sends the held audio to the connection that carries the call on.
    const release = (socket: WebSocket) => {
      for (const chunk of held.current ?? []) if (socket.readyState === WebSocket.OPEN) socket.send(chunk);
      held.current = null;
    };
    const giveUp = () => {
      release(old);
      if (old.readyState === WebSocket.OPEN) old.send(JSON.stringify({ type: "handover-failed" }));
    };
    let url: string;
    try {
      const r = await fetch(`/api/practice/${sessionId}/voice-link`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ continue: true }),
        signal: abort.signal,
      });
      const body = (await r.json()) as { url?: string };
      if (!r.ok || !body.url) throw new Error("no link");
      url = body.url;
    } catch {
      if (!abort.signal.aborted) giveUp(); // aborted: hung up or left, nothing to hand over
      return;
    }
    if (abort.signal.aborted) return;
    if (ws.current !== old || phaseRef.current !== "live") {
      held.current = null;
      return;
    }

    const next = new WebSocket(url);
    next.binaryType = "arraybuffer";
    nextWs.current = next;
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (handoverAbort.current === abort) handoverAbort.current = null;
      if (nextWs.current === next) nextWs.current = null;
      next.onclose = null;
      next.close();
      giveUp();
    };
    const timer = setTimeout(fail, HANDOVER_TIMEOUT_MS);
    handoverTimer.current = timer;
    next.onclose = fail;
    next.onmessage = (m) => {
      if (typeof m.data !== "string") return; // nothing plays before the switch
      let event: RelayEvent;
      try {
        event = JSON.parse(m.data) as RelayEvent;
      } catch {
        return;
      }
      if (event.type === "error") return fail();
      if (event.type !== "ready" || settled || ws.current !== old) return;
      // The new connection is ready: the microphone moves to it now (onMicChunk sends to
      // ws.current), and the old one is let go. Audio already received keeps playing.
      settled = true;
      clearTimeout(timer);
      handoverTimer.current = null;
      handoverAbort.current = null;
      nextWs.current = null;
      release(next);
      ws.current = next;
      deadline.current = deadlineIn(event.secondsLeft);
      listen(next);
      // The old connection may still send the end of a line or of the persona's audio.
      old.onclose = null;
      old.onmessage = (m2) => {
        if (typeof m2.data !== "string") return play(m2.data as ArrayBuffer);
        try {
          const e2 = JSON.parse(m2.data) as RelayEvent;
          if (e2.type === "caption") setLines((l) => addCaption(l, e2.speaker, e2.text));
          else if (e2.type === "drop-caption") setLines((l) => dropCaption(l, e2.text));
        } catch {}
      };
      if (old.readyState === WebSocket.OPEN) old.send(JSON.stringify({ type: "handover-done" }));
    };
  }

  async function start() {
    hangingUp.current = false;
    setProblem(null);
    setPhase("connecting");

    // 1. Audio and the microphone (already open if it was tested).
    const ready = (await ensureAudio()) && (stream.current !== null || (await connectMicrophone(micId)));
    if (!alive.current) return stopEverything(); // left the page meanwhile
    if (!ready) {
      setPhase("failed");
      stopEverything();
      return;
    }
    setTesting(false);

    // 2. A one-time link to the relay (valid for 60 seconds).
    let url: string;
    try {
      const r = await fetch(`/api/practice/${sessionId}/voice-link`, { method: "POST" });
      const body = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!alive.current) return stopEverything();
      if (r.status === 409) setCallOver(true);
      if (r.status === 410) {
        // Today's minutes ran out since the page opened: the panel below says so.
        setNoMinutes(true);
        setPhase("failed");
        stopEverything();
        return;
      }
      if (!r.ok || !body.url) throw new Error(body.error ?? "We couldn't connect the call. Please try again.");
      url = body.url;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "We couldn't connect the call. Please try again.");
      setPhase("failed");
      stopEverything();
      return;
    }

    // 3. The call. Microphone audio flows to it from onMicChunk once it's open.
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    ws.current = socket;
    listen(socket);
  }

  function hangUp() {
    hangingUp.current = true;
    // A handover under way is dropped (its link request too): the call ends on the
    // connection it's on.
    stopHandover();
    if (held.current && ws.current?.readyState === WebSocket.OPEN) {
      for (const chunk of held.current) ws.current.send(chunk);
    }
    held.current = null;
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "end" }));
    else {
      stopEverything();
      setPhase("ended");
      finish();
    }
  }

  function toggleMute() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
  }

  const spoke = lines.some((l) => l.speaker === "employee");
  const live = phase === "live";
  const timeLeft = live ? secondsLeft : initialSecondsLeft;
  const canCall = (phase === "idle" || phase === "failed") && !callOver && !noMinutes && timeLeft > 5;
  const outOfMinutes = noMinutes && !callOver && (phase === "idle" || phase === "failed");
  const noMinutesTitle = minutesScope === "month" ? "No voice minutes left this month" : "No voice minutes left today";
  const over = callOver && (phase === "idle" || phase === "failed");
  const micOpen = testing || live || phase === "connecting";

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div className="flex items-center gap-3">
          {phase === "connecting" || (phase === "ended" && (finishing || spoke)) ? (
            <VoiceWave size="md" tone="brand" />
          ) : (
            <span
              className={
                live
                  ? "relative flex size-3 rounded-full bg-emerald-500"
                  : "relative flex size-3 rounded-full bg-muted-foreground/40"
              }
              aria-hidden
            >
              {live && personaTalking ? (
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              ) : null}
            </span>
          )}
          <div>
            <p className="font-medium">
              {phase === "idle" &&
                (callOver ? "Call ended" : noMinutes ? noMinutesTitle : `Ready to call ${personaName}`)}
              {phase === "connecting" && "Getting ready… (this can take a few seconds)"}
              {live && (personaTalking ? `${personaName} is talking` : muted ? "You're muted" : "Listening…")}
              {phase === "ended" && (finishing || spoke ? "Call ended. Scoring your call…" : "Call ended")}
              {phase === "failed" &&
                (callOver ? "Call dropped" : noMinutes ? noMinutesTitle : "Not connected")}
            </p>
            {over || outOfMinutes || phase === "ended" ? null : (
              <p className="text-sm text-muted-foreground" aria-live="off">
                {clock(timeLeft)} left
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCall ? (
            <Button onClick={() => void start()} size="lg">
              <Mic data-icon="inline-start" />
              {phase === "failed" ? "Try again" : "Start the call"}
            </Button>
          ) : null}
          {live ? (
            <>
              <Button variant="outline" onClick={toggleMute} aria-pressed={muted}>
                {muted ? <MicOff data-icon="inline-start" /> : <Mic data-icon="inline-start" />}
                {muted ? "Unmute" : "Mute"}
              </Button>
              <Button variant="destructive" onClick={hangUp}>
                <PhoneOff data-icon="inline-start" />
                Hang up
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {canCall || micOpen ? (
        <div className="grid gap-2.5 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label htmlFor="microphone" className="text-sm font-medium">
              Microphone
            </label>
            {mics.length > 0 ? (
              <select
                id="microphone"
                className={selectClass}
                value={micId ?? ""}
                onChange={(e) => void pickMicrophone(e.target.value)}
                disabled={phase === "connecting"}
              >
                {micId ? null : <option value="">Choose a microphone</option>}
                {mics.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-sm text-muted-foreground">Your computer&apos;s default</span>
            )}
            {canCall && !testing ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void testMicrophone()}
                disabled={openingMic}
                aria-busy={openingMic}
              >
                {openingMic ? (
                  <>
                    <VoiceWave size="xs" />
                    Opening mic…
                  </>
                ) : (
                  "Test microphone"
                )}
              </Button>
            ) : null}
          </div>
          {micOpen ? <LevelMeter level={level} /> : null}
          {phone ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={headphones}
                onChange={(e) => setUsingHeadphones(e.target.checked)}
              />
              <span>
                I&apos;m using headphones
                <span className="block text-muted-foreground">
                  {headphones
                    ? "You can talk over " + personaName + " at any time."
                    : "On speaker, your microphone pauses while " +
                      personaName +
                      " talks, so they don't hear themselves. Speak up firmly to interrupt."}
                </span>
              </span>
            </label>
          ) : null}
          {micOpen && silent ? (
            <p role="alert" className="text-sm text-destructive">
              This microphone is sending no sound at all, so {personaName} can&apos;t hear you. It may be a software
              device: pick another microphone from the list.
            </p>
          ) : testing ? (
            <p className="text-sm text-muted-foreground">
              Say something: the green bar should move. If it doesn&apos;t, pick another microphone.
            </p>
          ) : null}
        </div>
      ) : null}

      {phase === "idle" && lines.length === 0 && !noMinutes ? (
        <p className="text-sm text-muted-foreground">
          Use headphones if you can, and test your microphone first. {personaName} speaks first; talk naturally, and you
          can interrupt. Captions appear below. Hanging up ends the practice and scores it. Your words are transcribed
          for the scorecard; no audio is kept.
        </p>
      ) : null}

      {problem ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          {problem}
        </p>
      ) : null}

      {lines.length > 0 ? (
        <ol
          className="grid max-h-[50dvh] content-start gap-4 overflow-y-auto rounded-xl border bg-card p-3.5 sm:p-6"
          aria-live="polite"
          aria-label="Live captions"
        >
          {lines.map((l, i) => (
            <MessageBubble key={i} speaker={l.speaker} text={l.text} personaName={personaName} />
          ))}
          <div ref={endRef} />
        </ol>
      ) : null}

      {outOfMinutes ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {minutesScope === "month"
              ? "Your plan's voice minutes for this month are used up. Practise this scenario by text now, or ask your admin for more."
              : "Today's voice minutes are used up. Practise this scenario by text now, or call again tomorrow."}
          </p>
          <StartPracticeButton personaId={personaId} label="Practise by text" />
        </div>
      ) : over ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {spoke
              ? "This call has ended. Get your score for what you said, or start a new call."
              : "This call ended before you said anything, so there's nothing to score."}
          </p>
          <div className="flex flex-wrap gap-2">
            {spoke ? <EndPracticeButton sessionId={sessionId} label="Get my score" /> : null}
            <StartVoicePracticeButton
              personaId={personaId}
              label="Start a new call"
              variant={spoke ? "outline" : "default"}
            />
          </div>
        </div>
      ) : live ? (
        <p className="border-t pt-4 text-sm text-muted-foreground">Hanging up ends the call and gets your score.</p>
      ) : null}
    </div>
  );
}
