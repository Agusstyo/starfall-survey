// Starfall Survey - small procedural sound effects.
// WebAudio oscillators only: no audio files, no network. Every call is
// guarded so headless or muted runs stay silent and error-free.

let audioCtx = null;
let muted = false;

function ensureContext() {
  if (audioCtx) return audioCtx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  } catch (err) {
    audioCtx = null;
  }
  return audioCtx;
}

function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain || 0.08, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch (err) {
    // Sound is decoration; never let it break the game loop.
  }
}

export function setMuted(value) { muted = !!value; }
export function isMuted() { return muted; }

export function playScanPing() { tone(880, 0.35, 'sine', 0.07, 1320); }
export function playSurveyDone() { tone(660, 0.18, 'triangle', 0.09); setTimeout(() => tone(990, 0.28, 'triangle', 0.09), 90); }
export function playContractDone() { tone(523, 0.16, 'triangle', 0.09); setTimeout(() => tone(784, 0.3, 'triangle', 0.09), 110); }
export function playRefitInstall() { tone(392, 0.2, 'square', 0.05, 587); }
export function playDockChord() { tone(440, 0.5, 'triangle', 0.09); tone(554, 0.5, 'triangle', 0.07); tone(659, 0.6, 'triangle', 0.07); }
export function playStormWarning() { tone(196, 0.4, 'sawtooth', 0.05, 147); }
export function playHullHit() { tone(110, 0.22, 'sawtooth', 0.06, 70); }
export function playCourseSet() { tone(740, 0.14, 'sine', 0.06, 988); }
export function playWaypointSet() { tone(587, 0.12, 'sine', 0.05, 740); }
