/**
 * Where the persona's voice plays (browser only), chosen so the browser's echo cancelling
 * can remove it from the microphone.
 *
 * Echo cancelling needs to know what the speakers are playing. Safari and Firefox use all of
 * a page's audio for that. Chrome (and Edge) use only audio that arrives over a WebRTC
 * connection and plays from an <audio> element, so on a phone speaker the microphone hears
 * the persona and the AI takes its own voice for the employee's. The workaround: the page's
 * audio goes through two WebRTC connections inside the page itself (no server, nothing
 * leaves the device) into a hidden <audio> element. If that can't be set up, the voice plays
 * straight to the speakers, as before.
 */

export type VoiceOutput = {
  /** Connect the persona's audio here. */
  node: AudioNode;
  /** "loopback": played through WebRTC, so it's echo cancelled on Chrome too. */
  mode: "loopback" | "direct";
  close: () => void;
};

const CONNECT_TIMEOUT_MS = 2000;
/** Set to "direct" in this device's storage to skip the loopback (for testing). */
const OVERRIDE_KEY = "personastudio.voiceOutput";

type BrandList = { brands?: { brand: string }[] };

/** Chrome, Edge and other Chromium browsers (including Chrome on Android). */
function isChromium() {
  const data = (navigator as Navigator & { userAgentData?: BrandList }).userAgentData;
  return Boolean(data?.brands?.some((b) => /Chromium/i.test(b.brand)));
}

function forcedDirect() {
  try {
    return localStorage.getItem(OVERRIDE_KEY) === "direct";
  } catch {
    return false;
  }
}

function direct(ctx: AudioContext): VoiceOutput {
  return { node: ctx.destination, mode: "direct", close: () => {} };
}

/** Resolves once the connection is up, or rejects after the timeout. */
function connected(pc: RTCPeerConnection) {
  return new Promise<void>((resolve, reject) => {
    if (pc.connectionState === "connected") return resolve();
    const timer = setTimeout(() => reject(new Error("timeout")), CONNECT_TIMEOUT_MS);
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "connected") {
        clearTimeout(timer);
        resolve();
      } else if (pc.connectionState === "failed") {
        clearTimeout(timer);
        reject(new Error("failed"));
      }
    });
  });
}

/**
 * The persona's voice output for this audio context. Call it during the click that starts the
 * call (or soon after), so the browser lets the <audio> element play.
 */
export async function createVoiceOutput(ctx: AudioContext): Promise<VoiceOutput> {
  if (!isChromium() || forcedDirect() || typeof RTCPeerConnection === "undefined") return direct(ctx);

  const sender = new RTCPeerConnection();
  const receiver = new RTCPeerConnection();
  const element = new Audio();
  element.autoplay = true;
  const close = () => {
    element.pause();
    element.srcObject = null;
    sender.close();
    receiver.close();
  };
  try {
    const out = ctx.createMediaStreamDestination();
    sender.onicecandidate = (e) => {
      if (e.candidate) void receiver.addIceCandidate(e.candidate).catch(() => {});
    };
    receiver.onicecandidate = (e) => {
      if (e.candidate) void sender.addIceCandidate(e.candidate).catch(() => {});
    };
    receiver.ontrack = (e) => {
      element.srcObject = e.streams[0] ?? new MediaStream([e.track]);
    };
    for (const track of out.stream.getAudioTracks()) sender.addTrack(track, out.stream);

    const offer = await sender.createOffer();
    await sender.setLocalDescription(offer);
    await receiver.setRemoteDescription(offer);
    const answer = await receiver.createAnswer();
    await receiver.setLocalDescription(answer);
    await sender.setRemoteDescription(answer);
    await connected(receiver);
    await element.play();
    return { node: out, mode: "loopback", close };
  } catch (e) {
    close();
    console.warn("[voice] echo-safe playback unavailable, playing directly:", e instanceof Error ? e.message : e);
    return direct(ctx);
  }
}
