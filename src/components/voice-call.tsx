"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import { EndPracticeButton, StartVoicePracticeButton } from "@/components/practice-buttons";
import { MessageBubble } from "@/components/transcript";
import { Button } from "@/components/ui/button";
import type { ChatMessage } from "@/lib/practice";

type Line = { speaker: ChatMessage["speaker"]; text: string };
type Phase = "idle" | "connecting" | "live" | "ended" | "failed";

type RelayEvent =
  | { type: "ready"; secondsLeft: number }
  | { type: "caption"; speaker: Line["speaker"]; text: string }
  | { type: "clear" }
  | { type: "ended"; reason: "time" | "hangup" | "error" }
  | { type: "error"; message: string };

function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Adds a caption, joining it to the last line when the same person is still talking. */
function addCaption(lines: Line[], speaker: Line["speaker"], text: string): Line[] {
  const t = text.trim();
  if (!t) return lines;
  const last = lines.at(-1);
  if (last?.speaker === speaker) return [...lines.slice(0, -1), { speaker, text: `${last.text} ${t}` }];
  return [...lines, { speaker, text: t }];
}

/**
 * The live voice call with a persona. The microphone goes to our voice relay as 16 kHz
 * audio; the persona's voice comes back as 24 kHz audio and plays from a queue. Captions
 * show both sides. The persona's hidden instructions never reach this page.
 */
export function VoiceCall({
  sessionId,
  personaId,
  personaName,
  initialMessages,
  initialSecondsLeft,
}: {
  sessionId: string;
  personaId: string;
  personaName: string;
  initialMessages: ChatMessage[];
  initialSecondsLeft: number;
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

  const ws = useRef<WebSocket | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const playing = useRef<Set<AudioBufferSourceNode>>(new Set());
  const playAt = useRef(0);
  const mutedRef = useRef(false);
  const deadline = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines]);

  useEffect(() => {
    if (phase !== "live") return;
    const timer = setInterval(() => setSecondsLeft(Math.max(0, (deadline.current - Date.now()) / 1000)), 500);
    return () => clearInterval(timer);
  }, [phase]);

  // Hang up if the employee leaves the page mid-call.
  useEffect(() => {
    const nodes = playing.current;
    return () => {
      for (const node of nodes) {
        try {
          node.stop();
        } catch {}
      }
      stream.current?.getTracks().forEach((t) => t.stop());
      ws.current?.close();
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

  function stopEverything() {
    stopPlayback();
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (ws.current && ws.current.readyState <= WebSocket.OPEN) ws.current.close();
    ws.current = null;
    void audio.current?.close().catch(() => {});
    audio.current = null;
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
    node.connect(ctx.destination);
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

  function onRelay(event: RelayEvent) {
    if (event.type === "ready") {
      deadline.current = Date.now() + event.secondsLeft * 1000;
      setSecondsLeft(event.secondsLeft);
      setPhase("live");
    } else if (event.type === "caption") {
      setLines((l) => addCaption(l, event.speaker, event.text));
    } else if (event.type === "clear") {
      stopPlayback();
    } else if (event.type === "ended") {
      // Let the persona's last words finish playing, then hang up.
      const wait = audio.current ? Math.max(0, playAt.current - audio.current.currentTime) * 1000 : 0;
      setTimeout(() => stopEverything(), wait + 300);
      if (event.reason === "time") setProblem("That's the 7 minutes. Get your score below.");
      if (event.reason === "error") setProblem("The call dropped. You can rejoin, or get your score for what you said.");
      setPhase(event.reason === "error" ? "failed" : "ended");
    } else if (event.type === "error") {
      setProblem(event.message);
      setPhase("failed");
      stopEverything();
    }
  }

  async function start() {
    setProblem(null);
    setPhase("connecting");

    // 1. The microphone, with the browser's echo cancelling so the persona doesn't hear itself.
    let mic: MediaStream;
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (e) {
      const blocked = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      setProblem(
        blocked
          ? "Your browser blocked the microphone. Click the microphone or lock icon in the address bar, allow the microphone for this site, then try again."
          : "We couldn't find a microphone. Plug one in (or check your headset), then try again.",
      );
      setPhase("failed");
      return;
    }
    stream.current = mic;

    // 2. Audio: the microphone goes through our worklet; the persona plays from a queue.
    const ctx = new AudioContext();
    audio.current = ctx;
    try {
      await ctx.audioWorklet.addModule("/mic-worklet.js");
    } catch {
      setProblem("This browser can't run voice calls. Try the latest Chrome, Edge or Safari, or practise by text.");
      setPhase("failed");
      stopEverything();
      return;
    }
    const source = ctx.createMediaStreamSource(mic);
    const worklet = new AudioWorkletNode(ctx, "mic-processor");
    source.connect(worklet);

    // 3. A one-time link to the relay (valid for 60 seconds).
    let url: string;
    try {
      const r = await fetch(`/api/practice/${sessionId}/voice-link`, { method: "POST" });
      const body = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !body.url) throw new Error(body.error ?? "We couldn't connect the call. Please try again.");
      url = body.url;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "We couldn't connect the call. Please try again.");
      setPhase("failed");
      stopEverything();
      return;
    }

    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    ws.current = socket;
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
      const p = phaseRef.current;
      if (p !== "connecting" && p !== "live") return;
      setProblem(
        p === "connecting"
          ? "We couldn't connect the call. Please try again in a moment."
          : "The call dropped. You can rejoin, or get your score for what you said.",
      );
      setPhase("failed");
      stopEverything();
    };
    worklet.port.onmessage = (m: MessageEvent<ArrayBuffer>) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      // Muted: keep sending silence, so the call stays open and the persona waits.
      socket.send(mutedRef.current ? new ArrayBuffer(m.data.byteLength) : m.data);
    };
  }

  function hangUp() {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "end" }));
    else {
      stopEverything();
      setPhase("ended");
    }
  }

  function toggleMute() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
  }

  const spoke = lines.some((l) => l.speaker === "employee");
  const live = phase === "live";
  const timeLeft = live ? secondsLeft : initialSecondsLeft;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div className="flex items-center gap-3">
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
          <div>
            <p className="font-medium">
              {phase === "idle" && `Ready to call ${personaName}`}
              {phase === "connecting" && "Getting ready… (this can take a few seconds)"}
              {live && (personaTalking ? `${personaName} is talking` : muted ? "You're muted" : "Listening…")}
              {phase === "ended" && "Call ended"}
              {phase === "failed" && "Not connected"}
            </p>
            <p className="text-sm text-muted-foreground" aria-live="off">
              {clock(timeLeft)} left of 7:00
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(phase === "idle" || phase === "failed") && timeLeft > 5 ? (
            <Button onClick={() => void start()} size="lg">
              <Mic data-icon="inline-start" />
              {phase === "idle" && lines.length === 0 ? "Start the call" : "Join the call"}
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

      {phase === "idle" && lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Use headphones if you can. When you start, your browser asks for the microphone. {personaName} speaks first;
          talk naturally, and you can interrupt. Captions appear below. Your words are transcribed for the scorecard;
          no audio is kept.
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

      {!live && phase !== "connecting" && timeLeft <= 5 && !spoke ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            This call ran out of time before you said anything, so there&apos;s nothing to score.
          </p>
          <StartVoicePracticeButton personaId={personaId} label="Start a new call" />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {live ? "Hang up first, then get your score." : "Done? Get your score for this call."}
          </p>
          <EndPracticeButton
            sessionId={sessionId}
            label="Get my score"
            variant={phase === "ended" ? "default" : "outline"}
            disabled={live || phase === "connecting" || !spoke}
          />
        </div>
      )}
    </div>
  );
}
