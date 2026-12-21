"use client";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = "sine",
  volume = 0.16
) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + startOffset + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);

  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(ctx.currentTime + startOffset);
  oscillator.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playSuccessFeedback() {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      playTone(ctx, 1046.5, 0, 0.1, "sine", 0.18);
      playTone(ctx, 1318.5, 0.09, 0.12, "sine", 0.15);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }

  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(80);
    }
  } catch {
    // Ignore vibration errors
  }
}

export function playErrorFeedback() {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      playTone(ctx, 260, 0, 0.14, "sawtooth", 0.14);
      playTone(ctx, 210, 0.16, 0.18, "sawtooth", 0.14);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }

  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([100, 60, 120]);
    }
  } catch {
    // Ignore vibration errors
  }
}
