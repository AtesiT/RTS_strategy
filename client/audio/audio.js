// All sound is synthesised with WebAudio: no audio files. Effects are throttled
// and attenuated by distance from the camera.

const VOLUME_KEY = 'dustfront.volume';
const MUTE_KEY = 'dustfront.muted';
const MAX_VOICES = 36;

const THROTTLE = {
  rifle: 0.07, mg: 0.06, turretGun: 0.07, cannon: 0.09, twinCannon: 0.09, bazooka: 0.1, turretMissile: 0.12, howitzer: 0.14,
  explosionSmall: 0.06, explosion: 0.08, explosionBig: 0.15, ack: 0.12, select: 0.08, deposit: 0.3, click: 0.02,
};

function storage(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = Math.max(0, Math.min(1, Number(storage(VOLUME_KEY, 0.6)) || 0));
    this.muted = storage(MUTE_KEY, '0') === '1';
    this.lastPlayed = new Map();
    this.listener = { x: 0, y: 0, span: 1000 };
    this.voices = 0;
    this.ambient = null;
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 5;
      this.master = this.ctx.createGain();
      this.master.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.applyVolume();
      const length = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      if (this.wantAmbient) this.startAmbient();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  applyVolume() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * this.volume * 1.4;
  }

  setVolume(v) {
    this.volume = v;
    this.applyVolume();
    try {
      localStorage.setItem(VOLUME_KEY, String(v));
    } catch { /* private mode */ }
  }

  setMuted(muted) {
    this.muted = muted;
    this.applyVolume();
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch { /* private mode */ }
  }

  setListener(x, y, span) {
    this.listener.x = x;
    this.listener.y = y;
    this.listener.span = span;
  }

  /** Distance attenuation and stereo pan for a world position. */
  place(x, y) {
    const { listener } = this;
    const d = Math.hypot(x - listener.x, y - listener.y);
    const gain = Math.max(0, Math.min(1, 1.25 - d / listener.span));
    const pan = Math.max(-0.8, Math.min(0.8, (x - listener.x) / listener.span));
    return { gain, pan };
  }

  output(gain, pan) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.master);
    } else g.connect(this.master);
    return g;
  }

  track(node, stopAt) {
    this.voices++;
    node.onended = () => this.voices--;
    node.stop(stopAt);
  }

  tone(dest, { type = 'sine', freq = 440, to = freq, dur = 0.1, gain = 0.3, delay = 0, attack = 0.004 }) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    this.track(osc, t + dur + 0.02);
  }

  noise(dest, { dur = 0.1, gain = 0.3, filter = 'lowpass', freq = 1000, to = freq, q = 0.8, delay = 0, attack = 0.002 }) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(env);
    env.connect(dest);
    src.start(t, Math.random() * 1.5);
    this.track(src, t + dur + 0.02);
  }

  /** Plays a named effect, optionally positioned in the world. */
  play(name, { x, y, volume = 1 } = {}) {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const gap = THROTTLE[name] || 0;
    if (gap && now - (this.lastPlayed.get(name) || 0) < gap) return;
    let pan = 0;
    if (x !== undefined) {
      const p = this.place(x, y);
      volume *= p.gain;
      pan = p.pan;
    }
    if (volume < 0.02 || (this.voices > MAX_VOICES && x !== undefined)) return;
    this.lastPlayed.set(name, now);
    const out = this.output(volume, pan);
    this.synth(name, out);
  }

  synth(name, out) {
    const r = () => 0.94 + Math.random() * 0.12;
    switch (name) {
      case 'click':
        this.tone(out, { type: 'square', freq: 1500, to: 900, dur: 0.045, gain: 0.08 });
        break;
      case 'error':
        this.tone(out, { type: 'square', freq: 190, to: 150, dur: 0.16, gain: 0.12 });
        this.tone(out, { type: 'square', freq: 150, to: 120, dur: 0.18, gain: 0.12, delay: 0.12 });
        break;
      case 'select':
        this.noise(out, { dur: 0.03, gain: 0.12, filter: 'bandpass', freq: 2400, q: 2 });
        this.tone(out, { type: 'square', freq: 660 * r(), dur: 0.05, gain: 0.05, delay: 0.025 });
        break;
      case 'ack': {
        // Short two-tone "radio" reply.
        const base = (Math.random() < 0.5 ? 520 : 620) * r();
        this.noise(out, { dur: 0.04, gain: 0.14, filter: 'bandpass', freq: 2000, q: 2 });
        this.tone(out, { type: 'square', freq: base, dur: 0.06, gain: 0.055, delay: 0.03 });
        this.tone(out, { type: 'square', freq: base * 1.33, dur: 0.08, gain: 0.055, delay: 0.1 });
        this.noise(out, { dur: 0.05, gain: 0.08, filter: 'highpass', freq: 3000, delay: 0.18 });
        break;
      }
      case 'rifle':
        this.noise(out, { dur: 0.07, gain: 0.22, filter: 'highpass', freq: 1700 * r() });
        this.tone(out, { type: 'triangle', freq: 240, to: 90, dur: 0.05, gain: 0.12 });
        break;
      case 'mg':
      case 'turretGun':
        this.noise(out, { dur: 0.055, gain: 0.26, filter: 'bandpass', freq: 1900 * r(), q: 0.9 });
        this.tone(out, { type: 'square', freq: 130, to: 70, dur: 0.04, gain: 0.07 });
        break;
      case 'cannon':
      case 'twinCannon':
        this.noise(out, { dur: 0.3, gain: 0.42, filter: 'lowpass', freq: 2400 * r(), to: 180 });
        this.tone(out, { type: 'sine', freq: 130 * r(), to: 40, dur: 0.28, gain: 0.5 });
        break;
      case 'howitzer':
        this.noise(out, { dur: 0.6, gain: 0.45, filter: 'lowpass', freq: 900, to: 90 });
        this.tone(out, { type: 'sine', freq: 95 * r(), to: 30, dur: 0.55, gain: 0.65 });
        break;
      case 'bazooka':
      case 'turretMissile':
        this.noise(out, { dur: 0.45, gain: 0.3, filter: 'bandpass', freq: 500 * r(), to: 2600, q: 1.4, attack: 0.03 });
        this.noise(out, { dur: 0.12, gain: 0.2, filter: 'lowpass', freq: 800 });
        break;
      case 'explosionSmall':
        this.noise(out, { dur: 0.25, gain: 0.3, filter: 'lowpass', freq: 1800 * r(), to: 200 });
        this.tone(out, { type: 'sine', freq: 110, to: 45, dur: 0.18, gain: 0.25 });
        break;
      case 'explosion':
        this.noise(out, { dur: 0.7, gain: 0.55, filter: 'lowpass', freq: 2200 * r(), to: 90 });
        this.tone(out, { type: 'sine', freq: 100 * r(), to: 32, dur: 0.6, gain: 0.55 });
        this.noise(out, { dur: 0.25, gain: 0.2, filter: 'highpass', freq: 2500, delay: 0.02 });
        break;
      case 'explosionBig':
        this.noise(out, { dur: 1.3, gain: 0.7, filter: 'lowpass', freq: 1600, to: 60 });
        this.tone(out, { type: 'sine', freq: 70, to: 24, dur: 1.2, gain: 0.8 });
        this.noise(out, { dur: 0.6, gain: 0.3, filter: 'bandpass', freq: 600, to: 150, delay: 0.25 });
        break;
      case 'place':
        this.tone(out, { type: 'sine', freq: 190, to: 55, dur: 0.16, gain: 0.5 });
        this.noise(out, { dur: 0.09, gain: 0.25, filter: 'lowpass', freq: 1200 });
        this.tone(out, { type: 'square', freq: 1100, dur: 0.03, gain: 0.05, delay: 0.1 });
        break;
      case 'sell':
        [1320, 1760, 2093].forEach((f, i) => this.tone(out, { type: 'triangle', freq: f, dur: 0.12, gain: 0.12, delay: i * 0.07 }));
        break;
      case 'deposit':
        this.tone(out, { type: 'triangle', freq: 1568, dur: 0.07, gain: 0.05 });
        this.tone(out, { type: 'triangle', freq: 2093, dur: 0.09, gain: 0.05, delay: 0.06 });
        break;
      case 'complete':
        [523, 659, 784].forEach((f, i) => this.tone(out, { type: 'triangle', freq: f, dur: 0.2, gain: 0.16, delay: i * 0.09 }));
        break;
      case 'ready':
        this.tone(out, { type: 'triangle', freq: 784, dur: 0.18, gain: 0.18 });
        this.tone(out, { type: 'triangle', freq: 1047, dur: 0.3, gain: 0.18, delay: 0.14 });
        break;
      case 'unit':
        this.tone(out, { type: 'square', freq: 440, dur: 0.07, gain: 0.06 });
        this.tone(out, { type: 'square', freq: 660, dur: 0.11, gain: 0.06, delay: 0.08 });
        break;
      case 'alert':
        for (let i = 0; i < 3; i++) {
          this.tone(out, { type: 'square', freq: 880, dur: 0.12, gain: 0.09, delay: i * 0.3 });
          this.tone(out, { type: 'square', freq: 587, dur: 0.14, gain: 0.09, delay: i * 0.3 + 0.13 });
        }
        break;
      case 'lowpower':
        this.tone(out, { type: 'sawtooth', freq: 320, to: 90, dur: 0.6, gain: 0.12 });
        break;
      case 'capture':
        [392, 494, 587, 784].forEach((f, i) => this.tone(out, { type: 'square', freq: f, dur: 0.1, gain: 0.07, delay: i * 0.07 }));
        break;
      case 'chat':
        this.tone(out, { type: 'sine', freq: 1175, dur: 0.09, gain: 0.12 });
        break;
      case 'nukeReady':
        [440, 554, 659, 880].forEach((f, i) => this.tone(out, { type: 'sawtooth', freq: f, dur: 0.22, gain: 0.08, delay: i * 0.12 }));
        break;
      case 'launch':
        this.noise(out, { dur: 2.6, gain: 0.5, filter: 'lowpass', freq: 400, to: 1800, attack: 0.3 });
        this.tone(out, { type: 'sawtooth', freq: 40, to: 110, dur: 2.4, gain: 0.18, attack: 0.2 });
        break;
      case 'nuke':
        this.noise(out, { dur: 0.3, gain: 0.8, filter: 'highpass', freq: 900 });
        this.noise(out, { dur: 4.5, gain: 0.95, filter: 'lowpass', freq: 1400, to: 45, attack: 0.02 });
        this.tone(out, { type: 'sine', freq: 62, to: 19, dur: 4.2, gain: 1 });
        this.noise(out, { dur: 3, gain: 0.35, filter: 'bandpass', freq: 240, to: 80, delay: 0.7, attack: 0.4 });
        break;
      case 'aaMG':
        this.noise(out, { dur: 0.07, gain: 0.16, filter: 'highpass', freq: 2200 * r() });
        this.tone(out, { type: 'square', freq: 900 * r(), to: 500, dur: 0.05, gain: 0.05 });
        break;
      case 'heliGun':
        this.noise(out, { dur: 0.09, gain: 0.2, filter: 'bandpass', freq: 900 * r() });
        this.tone(out, { type: 'sawtooth', freq: 300 * r(), to: 140, dur: 0.07, gain: 0.08 });
        break;
      case 'jetStrike':
      case 'bomberRun':
        this.tone(out, { type: 'sine', freq: 1400, to: 300, dur: 0.5, gain: 0.14 });
        this.noise(out, { dur: 0.4, gain: 0.3, filter: 'lowpass', freq: 900, to: 200 });
        break;
      case 'navalGun':
        this.noise(out, { dur: 0.35, gain: 0.5, filter: 'lowpass', freq: 700 * r(), to: 120 });
        this.tone(out, { type: 'sine', freq: 85, to: 38, dur: 0.3, gain: 0.5 });
        break;
      case 'shipMissile':
        this.noise(out, { dur: 0.5, gain: 0.16, filter: 'bandpass', freq: 1200, to: 400 });
        this.tone(out, { type: 'sawtooth', freq: 700, to: 1300, dur: 0.4, gain: 0.05 });
        break;
      case 'sniperRifle':
        this.noise(out, { dur: 0.14, gain: 0.35, filter: 'highpass', freq: 2600 });
        this.tone(out, { type: 'square', freq: 1800, to: 300, dur: 0.09, gain: 0.1 });
        break;
      case 'emp':
        this.tone(out, { type: 'sawtooth', freq: 2400, to: 120, dur: 0.35, gain: 0.18 });
        this.noise(out, { dur: 0.3, gain: 0.2, filter: 'highpass', freq: 3000 });
        break;
      case 'levelup':
        [392, 523, 659, 784].forEach((f, i) => this.tone(out, { type: 'square', freq: f, dur: 0.14, gain: 0.09, delay: i * 0.09 }));
        break;
      case 'skill':
        this.tone(out, { type: 'triangle', freq: 740, to: 1180, dur: 0.18, gain: 0.12 });
        break;
      case 'gift':
        this.tone(out, { type: 'sine', freq: 990, dur: 0.1, gain: 0.12 });
        this.tone(out, { type: 'sine', freq: 1320, dur: 0.16, gain: 0.12, delay: 0.09 });
        break;
      case 'research':
        [523, 659, 880].forEach((f, i) => this.tone(out, { type: 'triangle', freq: f, dur: 0.18, gain: 0.1, delay: i * 0.12 }));
        break;
      case 'scan':
        this.tone(out, { type: 'sine', freq: 1560, to: 1560, dur: 0.4, gain: 0.08 });
        this.tone(out, { type: 'sine', freq: 2080, to: 2080, dur: 0.3, gain: 0.05, delay: 0.12 });
        break;
      case 'ability':
        this.tone(out, { type: 'square', freq: 660, to: 990, dur: 0.2, gain: 0.1 });
        break;
      case 'victory':
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(out, { type: 'square', freq: f, dur: i === 5 ? 0.8 : 0.16, gain: 0.09, delay: i * 0.15 }));
        break;
      case 'defeat':
        [440, 415, 370, 294].forEach((f, i) => this.tone(out, { type: 'sawtooth', freq: f, dur: i === 3 ? 1.2 : 0.3, gain: 0.08, delay: i * 0.3 }));
        break;
      default:
        break;
    }
  }

  /** Air-raid siren for the whole nuclear warning period. */
  siren(seconds) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 560;
    lfo.type = 'triangle';
    lfo.frequency.value = 0.42;
    depth.gain.value = 210;
    lfo.connect(depth);
    depth.connect(osc.frequency);
    filter.type = 'lowpass';
    filter.frequency.value = 1700;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.14, t + 0.3);
    env.gain.setValueAtTime(0.14, t + Math.max(0.4, seconds - 0.6));
    env.gain.exponentialRampToValueAtTime(0.001, t + seconds + 0.4);
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + seconds + 0.5);
    lfo.stop(t + seconds + 0.5);
  }

  /** Looping desert wind with a slowly wandering filter. */
  startAmbient() {
    this.wantAmbient = true;
    if (!this.ctx || this.ambient) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 420;
    band.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.045;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoFreq = this.ctx.createGain();
    lfoFreq.gain.value = 190;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.022;
    lfo.connect(lfoFreq);
    lfoFreq.connect(band.frequency);
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(band);
    band.connect(gain);
    gain.connect(this.master);
    src.start();
    lfo.start();
    this.ambient = { src, lfo, gain };
  }

  stopAmbient() {
    this.wantAmbient = false;
    if (!this.ambient) return;
    this.ambient.src.stop();
    this.ambient.lfo.stop();
    this.ambient.gain.disconnect();
    this.ambient = null;
  }
}
