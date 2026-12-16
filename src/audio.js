// All sound is synthesized with Web Audio: no files to load.
// Background music is a soft music-box loop over warm pad chords.

const MUTE_KEY = 'tearup.muted';
let ac = null;
let master = null;
let musicBus = null;
let sfxBus = null;
let noiseBuf = null;
let muted = localStorage.getItem(MUTE_KEY) === '1';
let musicTimer = null;
let slideNode = null;

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export function isMuted() { return muted; }

export function unlock() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.9;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    master.connect(comp).connect(ac.destination);
    musicBus = ac.createGain();
    musicBus.gain.value = 0.32;
    sfxBus = ac.createGain();
    sfxBus.gain.value = 0.85;
    // a little room for the music
    const delay = ac.createDelay(1);
    delay.delayTime.value = 0.36;
    const fb = ac.createGain();
    fb.gain.value = 0.28;
    const tone = ac.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    musicBus.connect(master);
    musicBus.connect(delay);
    delay.connect(tone).connect(fb).connect(delay);
    tone.connect(master);
    sfxBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  if (!musicTimer) startMusic();
}

export function setMuted(v) {
  muted = v;
  localStorage.setItem(MUTE_KEY, v ? '1' : '0');
  if (master) master.gain.setTargetAtTime(v ? 0 : 0.9, ac.currentTime, 0.08);
}

const ready = () => ac && ac.state === 'running' && !muted;

// ---------- building blocks ----------

function env(gainNode, t, a, peak, decay, sustain = 0.0001) {
  gainNode.gain.setValueAtTime(0.0001, t);
  gainNode.gain.exponentialRampToValueAtTime(peak, t + a);
  gainNode.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + decay);
}

function tone(freq, t, { type = 'sine', a = 0.005, peak = 0.3, decay = 0.4, bus = sfxBus, detune = 0 } = {}) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = detune;
  env(g, t, a, peak, decay);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + a + decay + 0.05);
  return o;
}

function noise(t, { dur = 0.2, peak = 0.3, a = 0.003, type = 'bandpass', freq = 3000, q = 1, freqEnd = null, bus = sfxBus } = {}) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  f.Q.value = q;
  const g = ac.createGain();
  env(g, t, a, peak, dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random() * 1.2);
  src.stop(t + a + dur + 0.05);
}

function bell(freq, t, peak = 0.18, decay = 1.2) {
  tone(freq, t, { peak, decay });
  tone(freq * 2.01, t, { peak: peak * 0.35, decay: decay * 0.6 });
  tone(freq * 3.98, t, { peak: peak * 0.12, decay: decay * 0.35 });
}

// ---------- sound effects ----------

export const sfx = {
  tap() {
    if (!ready()) return;
    const t = ac.currentTime;
    const o = tone(520, t, { type: 'triangle', peak: 0.22, decay: 0.12 });
    o.frequency.exponentialRampToValueAtTime(240, t + 0.12);
  },
  pop() {
    if (!ready()) return;
    const t = ac.currentTime;
    const o = tone(300, t, { type: 'sine', peak: 0.35, decay: 0.16 });
    o.frequency.exponentialRampToValueAtTime(900, t + 0.08);
    noise(t, { dur: 0.05, peak: 0.12, freq: 2000, q: 0.7 });
  },
  shake() {
    if (!ready()) return;
    const t = ac.currentTime;
    for (let i = 0; i < 5; i += 1) noise(t + i * 0.07, { dur: 0.05, peak: 0.12, freq: 4200 + Math.random() * 2000, q: 2 });
    for (let i = 0; i < 3; i += 1) tone(1500 + Math.random() * 800, t + i * 0.09, { type: 'triangle', peak: 0.05, decay: 0.08 });
  },
  crinkle(intensity = 1) {
    if (!ready()) return;
    const t = ac.currentTime;
    const n = 1 + Math.floor(Math.random() * 3 * intensity);
    for (let i = 0; i < n; i += 1) {
      noise(t + Math.random() * 0.05, { dur: 0.02 + Math.random() * 0.05, peak: 0.08 + 0.1 * intensity, freq: 2500 + Math.random() * 5000, q: 3 + Math.random() * 4 });
    }
  },
  rip(strength = 1) {
    if (!ready()) return;
    const t = ac.currentTime;
    const dur = 0.12 + 0.12 * strength;
    noise(t, { dur, peak: 0.25 + 0.2 * strength, type: 'highpass', freq: 900, freqEnd: 5000, q: 0.8 });
    for (let i = 0; i < 6; i += 1) noise(t + i * (dur / 6), { dur: 0.025, peak: 0.18, freq: 3000 + Math.random() * 3000, q: 5 });
  },
  burst() {
    if (!ready()) return;
    const t = ac.currentTime;
    noise(t, { dur: 0.45, peak: 0.5, type: 'highpass', freq: 600, freqEnd: 6000, q: 0.6 });
    noise(t + 0.02, { dur: 0.35, peak: 0.25, type: 'bandpass', freq: 1200, freqEnd: 300, q: 0.8 });
    const o = tone(180, t, { type: 'sine', peak: 0.35, decay: 0.25 });
    o.frequency.exponentialRampToValueAtTime(60, t + 0.25);
    [784, 988, 1175].forEach((f, i) => bell(f, t + 0.12 + i * 0.06, 0.08, 0.6));
  },
  strain(amount) {
    if (!ready() || Math.random() > amount * 0.5) return;
    const t = ac.currentTime;
    noise(t, { dur: 0.03, peak: 0.05 + amount * 0.12, freq: 1800 + Math.random() * 2500, q: 8 });
  },
  snap() {
    if (!ready()) return;
    const t = ac.currentTime;
    noise(t, { dur: 0.04, peak: 0.6, type: 'highpass', freq: 2500, q: 0.7 });
    noise(t + 0.01, { dur: 0.12, peak: 0.3, freq: 900, q: 1.2 });
    const o = tone(140, t, { type: 'sine', peak: 0.4, decay: 0.18 });
    o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    for (let i = 0; i < 9; i += 1) noise(t + 0.06 + Math.random() * 0.35, { dur: 0.015, peak: 0.12, freq: 3500 + Math.random() * 4000, q: 6 });
  },
  slideStart() {
    if (!ac || slideNode) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 0.6;
    const g = ac.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    slideNode = { src, g, f };
  },
  slide(speed) {
    if (!slideNode || !ac) return;
    const v = muted ? 0 : Math.min(0.28, speed * 0.02);
    slideNode.g.gain.setTargetAtTime(v, ac.currentTime, 0.03);
    slideNode.f.frequency.setTargetAtTime(1000 + Math.min(2500, speed * 90), ac.currentTime, 0.05);
  },
  slideStop() {
    if (!slideNode) return;
    const n = slideNode;
    slideNode = null;
    n.g.gain.setTargetAtTime(0, ac.currentTime, 0.05);
    n.src.stop(ac.currentTime + 0.3);
  },
  reveal(tier = 'common') {
    if (!ready()) return;
    const t = ac.currentTime;
    const notes = tier === 'golden' ? [72, 76, 79, 84, 88, 91] : tier === 'fresh' ? [74, 78, 81, 86, 90] : [72, 76, 79, 84];
    notes.forEach((m, i) => bell(mtof(m), t + i * 0.085, 0.13, 1.4));
    if (tier !== 'common') {
      for (let i = 0; i < 10; i += 1) bell(mtof(96 + (i % 5) * 2), t + 0.5 + i * 0.04, 0.03, 0.4);
    }
  },
  write() {
    if (!ready()) return;
    noise(ac.currentTime, { dur: 0.03, peak: 0.05, freq: 3500, q: 3 });
  },
  bake() {
    if (!ready()) return;
    const t = ac.currentTime;
    noise(t, { dur: 0.5, peak: 0.12, type: 'bandpass', freq: 600, freqEnd: 2400, q: 0.7 });
    bell(mtof(84), t + 0.9, 0.2, 1.6);
    bell(mtof(91), t + 0.9, 0.08, 1.2);
  },
  land() {
    if (!ready()) return;
    const t = ac.currentTime;
    noise(t, { dur: 0.06, peak: 0.25, freq: 2500, q: 1 });
    bell(mtof(79), t + 0.02, 0.1, 0.5);
    bell(mtof(86), t + 0.1, 0.08, 0.5);
  },
  peek() {
    if (!ready()) return;
    const t = ac.currentTime;
    const o = tone(700, t, { type: 'sine', peak: 0.05, decay: 0.14 });
    o.frequency.exponentialRampToValueAtTime(1250, t + 0.1);
  },
  duck() {
    if (!ready()) return;
    const t = ac.currentTime;
    const o = tone(1100, t, { type: 'triangle', peak: 0.07, decay: 0.16 });
    o.frequency.exponentialRampToValueAtTime(420, t + 0.14);
    noise(t + 0.04, { dur: 0.06, peak: 0.05, freq: 2600, q: 1.5 });
  },
  error() {
    if (!ready()) return;
    const t = ac.currentTime;
    tone(220, t, { type: 'triangle', peak: 0.15, decay: 0.12 });
    tone(196, t + 0.12, { type: 'triangle', peak: 0.15, decay: 0.18 });
  },
};

// ---------- background music ----------

const BPM = 78;
const STEP = 60 / BPM / 2; // eighth notes
// Fmaj7, Em7, Dm7, Cmaj7 (then a lift to G on the last bar of every fourth cycle)
const CHORDS = [
  [53, 57, 60, 64],
  [52, 55, 59, 62],
  [50, 53, 57, 60],
  [48, 52, 55, 59],
];
const SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];

let nextTime = 0;
let stepIndex = 0;
let melodyPos = 5;

function startMusic() {
  nextTime = ac.currentTime + 0.15;
  stepIndex = 0;
  musicTimer = setInterval(scheduleMusic, 120);
}

function scheduleMusic() {
  if (!ac || muted || document.hidden) {
    if (ac) nextTime = Math.max(nextTime, ac.currentTime + 0.1);
    return;
  }
  while (nextTime < ac.currentTime + 0.4) {
    playStep(stepIndex, nextTime);
    nextTime += STEP;
    stepIndex += 1;
  }
}

function playStep(i, t) {
  const bar = Math.floor(i / 8) % 4;
  const beat = i % 8;
  const chord = CHORDS[bar];
  if (beat === 0) {
    // soft pad
    for (const m of chord) {
      for (const det of [-6, 6]) {
        const o = ac.createOscillator();
        const g = ac.createGain();
        const f = ac.createBiquadFilter();
        o.type = 'triangle';
        o.frequency.value = mtof(m);
        o.detune.value = det;
        f.type = 'lowpass';
        f.frequency.value = 900;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.028, t + 0.7);
        g.gain.setValueAtTime(0.028, t + STEP * 7);
        g.gain.exponentialRampToValueAtTime(0.0001, t + STEP * 8 + 0.6);
        o.connect(f).connect(g).connect(musicBus);
        o.start(t);
        o.stop(t + STEP * 8 + 0.7);
      }
    }
    tone(mtof(chord[0] - 12), t, { type: 'sine', peak: 0.16, decay: 1.2, bus: musicBus });
  }
  if (beat === 4) tone(mtof(chord[0] - 12 + 7), t, { type: 'sine', peak: 0.08, decay: 0.8, bus: musicBus });
  // music-box melody: a gentle random walk on the pentatonic scale
  const play = beat === 0 || beat === 3 || beat === 4 || (beat === 6 && Math.random() < 0.6) || (beat % 2 === 1 && Math.random() < 0.18);
  if (play) {
    melodyPos = Math.max(0, Math.min(SCALE.length - 1, melodyPos + Math.round((Math.random() - 0.5) * 3.2)));
    let m = SCALE[melodyPos];
    if (beat === 0) {
      const near = chord.map((c) => c + 12).concat(chord.map((c) => c + 24));
      m = near.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
    }
    const f = mtof(m + 12);
    tone(f, t, { type: 'sine', peak: 0.07, decay: 0.9, bus: musicBus });
    tone(f * 3, t, { type: 'sine', peak: 0.012, decay: 0.25, bus: musicBus });
  }
}
