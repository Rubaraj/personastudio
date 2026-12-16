/**
 * Choosing the microphone for a voice call (browser only).
 *
 * Browsers record from the system's default input. On many PCs that is a software device
 * (a game streaming tool, a virtual audio cable, "Stereo Mix") that records only silence,
 * so the persona never hears the employee. We list the real inputs, skip software ones by
 * default, and remember what the employee picked on this device.
 */

export type Microphone = { id: string; label: string };

const STORAGE_KEY = "personastudio.microphone";

const SOFTWARE_INPUT =
  /steam streaming|virtual|vb-audio|voicemeeter|cable (output|input)|stereo mix|what u hear|loopback|blackhole|soundflower|obs[- ]/i;

/** True for inputs that are software routing rather than a real microphone. */
export function isSoftwareInput(label: string) {
  return SOFTWARE_INPUT.test(label);
}

/**
 * The audio inputs on this device. Names are only filled in after the employee has allowed
 * the microphone once; before that they show as "Microphone 1", "Microphone 2"...
 * Windows lists "Default" and "Communications" as extra copies of real devices; we drop them.
 */
export async function listMicrophones(): Promise<Microphone[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  const inputs = devices.filter((d) => d.kind === "audioinput");
  const real = inputs.filter((d) => d.deviceId !== "default" && d.deviceId !== "communications");
  return (real.length ? real : inputs).map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}

export function rememberMicrophone(mic: Microphone) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mic));
  } catch {
    // Private browsing: the choice just isn't kept for next time.
  }
}

function remembered(): Partial<Microphone> | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Microphone> | null;
  } catch {
    return null;
  }
}

/**
 * The microphone picked before on this device, if it's still plugged in. Device ids can
 * change after a browser update, so the name is checked too.
 */
export function savedMicrophone(mics: Microphone[]): Microphone | null {
  const saved = remembered();
  return (
    (saved?.id ? mics.find((m) => m.id === saved.id) : undefined) ??
    (saved?.label ? mics.find((m) => m.label === saved.label) : undefined) ??
    null
  );
}

/** The list entry for an open microphone ("Default - Headset" on Windows is the headset). */
export function microphoneFor(mics: Microphone[], track: MediaStreamTrack | undefined): Microphone | null {
  if (!track) return null;
  const id = track.getSettings().deviceId;
  return mics.find((m) => m.id === id) ?? mics.find((m) => track.label && track.label.includes(m.label)) ?? null;
}

/** Opens one microphone with the browser's echo cancelling, so the persona doesn't hear itself. */
export function openMicrophone(deviceId: string | null) {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
}

/** A friendly message for a microphone that couldn't be opened. */
export function microphoneProblem(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Your browser blocked the microphone. Click the microphone or lock icon in the address bar, allow the microphone for this site, then try again.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return "That microphone is busy in another app (a meeting app, for example). Close it there, or pick a different microphone.";
  }
  if (name === "OverconstrainedError") {
    return "That microphone isn't available any more. Pick another one from the list.";
  }
  return "We couldn't find a microphone. Plug one in (or check your headset), then try again.";
}

// -- headphones (phones only) -----------------------------------------------------------

const HEADPHONES_KEY = "personastudio.headphones";
const headphoneListeners = new Set<() => void>();

/** Phones and tablets: a touch screen and no mouse. Their speaker sits next to the microphone. */
export function isPhoneLike() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(pointer: coarse)").matches &&
    !window.matchMedia("(any-pointer: fine)").matches
  );
}

/** Whether the employee said they use headphones on this device (then interrupting is allowed). */
export function usingHeadphones() {
  try {
    return localStorage.getItem(HEADPHONES_KEY) === "1";
  } catch {
    return false;
  }
}

export function setUsingHeadphones(on: boolean) {
  try {
    if (on) localStorage.setItem(HEADPHONES_KEY, "1");
    else localStorage.removeItem(HEADPHONES_KEY);
  } catch {
    // Private browsing: the choice lasts until the page is closed.
  }
  headphoneListeners.forEach((l) => l());
}

export function onHeadphonesChange(listener: () => void) {
  headphoneListeners.add(listener);
  return () => headphoneListeners.delete(listener);
}
