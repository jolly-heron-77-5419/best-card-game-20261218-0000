// Procedural WebAudio: lantern chimes, card snaps and clash thuds.
// Everything is synthesized; the game ships no audio files.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure(); if (!ac) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noise(dur, gain = 0.08, delay = 0) {
  if (muted) return;
  const ac = ensure(); if (!ac) return;
  const t = ac.currentTime + delay;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const filter = ac.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1400;
  const g = ac.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t);
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  play: () => { noise(0.09, 0.1); tone(392, 0.12, 'triangle', 0.09, 523); },
  foePlay: () => { noise(0.09, 0.07); tone(294, 0.14, 'triangle', 0.07, 262); },
  draw: () => noise(0.06, 0.05),
  clash: (big) => { noise(0.18, big ? 0.16 : 0.1); tone(big ? 98 : 147, 0.25, 'sine', 0.16, 55); },
  hurt: () => tone(220, 0.2, 'sawtooth', 0.05, 110),
  heal: () => { tone(523, 0.15, 'sine', 0.07); tone(784, 0.2, 'sine', 0.07, null, 0.09); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.11, null, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.1, null, i * 0.16)),
  turn: () => tone(880, 0.09, 'sine', 0.05),
};
