import type { Event } from '@loser/sim';

/** Every sound is calculated here. There are no files. */
export class Sound {
  ctx?: AudioContext;
  #out!: GainNode;
  #fx!: GainNode;
  #music!: GainNode;
  #hall!: ConvolverNode;
  #noise!: AudioBuffer;
  #volume = { sound: 0.8, music: 0.5 };
  #next = 0;
  #beat = 0;
  /** How many rules hang on the wall. Each one adds an instrument. */
  heat = 0;
  /** "off", "menu" or "match". */
  tune: 'off' | 'menu' | 'match' = 'off';
  readonly #last = new Map<string, number>();

  /** Browsers allow sound only after the first click. */
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -14;
    press.ratio.value = 5;
    // A limiter at the end, so that many sounds at once do not clip. The gain takes back the
    // loudness that the browser adds by itself after a compressor.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -4;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.08;
    const end = ctx.createGain();
    end.gain.value = 0.76;
    press.connect(limit).connect(end).connect(ctx.destination);
    this.#out = ctx.createGain();
    // Measured in a match: -28 dB without this, and other games on the web are at about -20
    this.#out.gain.value = 2.2;
    this.#out.connect(press);
    this.#fx = ctx.createGain();
    this.#fx.connect(this.#out);
    this.#music = ctx.createGain();
    this.#music.connect(this.#out);
    this.#noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.#noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // The echo of a sports hall: 1.3 seconds, dark at the end
    this.#hall = ctx.createConvolver();
    const len = ctx.sampleRate * 1.3;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        low += (Math.random() * 2 - 1 - low) * (0.7 - 0.55 * t);
        d[i] = low * (1 - t) ** 3;
      }
    }
    this.#hall.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    this.#fx.connect(this.#hall);
    this.#music.connect(this.#hall);
    this.#hall.connect(wet).connect(this.#out);
    this.volume(this.#volume.sound, this.#volume.music);
  }
  volume(sound: number, music: number) {
    this.#volume = { sound, music };
    if (!this.ctx) return;
    this.#fx.gain.setTargetAtTime(sound, this.ctx.currentTime, 0.02);
    this.#music.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.05);
  }

  // ---- Building blocks --------------------------------------------------------------------

  #to(pan: number, out: AudioNode = this.#fx) {
    const p = this.ctx!.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    p.connect(out);
    return p;
  }
  #tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    time: number,
    vol: number,
    o: { at?: number; pan?: number; attack?: number; out?: AudioNode; curve?: number } = {},
  ) {
    const ctx = this.ctx!;
    const t = o.at ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + time * (o.curve ?? 1));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (o.attack ?? 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    osc.connect(g).connect(o.out ?? this.#to(o.pan ?? 0));
    osc.start(t);
    osc.stop(t + time + 0.02);
  }
  #hiss(
    type: BiquadFilterType,
    f0: number,
    f1: number,
    time: number,
    vol: number,
    o: { at?: number; pan?: number; q?: number; attack?: number; out?: AudioNode } = {},
  ) {
    const ctx = this.ctx!;
    const t = o.at ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.#noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = o.q ?? 0.8;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (o.attack ?? 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    src
      .connect(f)
      .connect(g)
      .connect(o.out ?? this.#to(o.pan ?? 0));
    src.start(t, Math.random() * 0.8);
    src.stop(t + time + 0.02);
  }
  /** Not the same sound twenty times in one moment. */
  #rare(key: string, ms: number) {
    const now = performance.now();
    if (now - (this.#last.get(key) ?? 0) < ms) return false;
    this.#last.set(key, now);
    return true;
  }

  // ---- What you hear ----------------------------------------------------------------------

  /** A referee whistle: two tones close together, and a pea that rattles. */
  whistle(long = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const time = long ? 0.75 : 0.32;
    const pea = ctx.createOscillator();
    const deep = ctx.createGain();
    pea.frequency.value = 38;
    deep.gain.value = 90;
    pea.connect(deep);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.02);
    g.gain.setValueAtTime(0.13, t + time - 0.06);
    g.gain.linearRampToValueAtTime(0, t + time);
    for (const f of [2310, 2430]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      deep.connect(o.frequency);
      o.connect(g);
      o.start(t);
      o.stop(t + time);
    }
    pea.start(t);
    pea.stop(t + time);
    g.connect(this.#fx);
    this.#hiss('bandpass', 2400, 2400, time, 0.05, { q: 3, attack: 0.02 });
  }
  buzzer() {
    if (!this.ctx) return;
    for (const f of [148, 187, 223]) this.#tone('sawtooth', f, f, 0.7, 0.09, { attack: 0.01 });
  }
  /** A pencil on paper, while somebody writes. */
  scratch() {
    if (!this.ctx || !this.#rare('scratch', 90)) return;
    this.#hiss('bandpass', 3200 + Math.random() * 1500, 2300, 0.07, 0.05, { q: 2 });
  }
  /** Paper on a wall, with a flat hand. */
  slap() {
    if (!this.ctx) return;
    this.#hiss('lowpass', 2600, 240, 0.12, 0.6);
    this.#tone('sine', 150, 60, 0.12, 0.4);
    this.#hiss('highpass', 5000, 3000, 0.16, 0.08, { attack: 0.03 });
  }
  tick() {
    if (this.ctx && this.#rare('tick', 40)) this.#tone('triangle', 720, 560, 0.05, 0.16);
  }
  press() {
    if (!this.ctx) return;
    this.#tone('square', 190, 90, 0.07, 0.1);
    this.#hiss('bandpass', 1800, 700, 0.06, 0.2);
  }
  level() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this.#tone('triangle', f, f, 0.34, 0.16, { at: t + i * 0.085 });
      this.#tone('square', f / 2, f / 2, 0.2, 0.04, { at: t + i * 0.085 });
    });
  }
  /** Feet, balls and everything else that happened in the last ticks. */
  events(list: readonly Event[], x: (p: number) => number) {
    if (this.ctx?.state !== 'running') return;
    for (const e of list) {
      const at = 'x' in e ? e.x : 'p' in e ? x(e.p) : 14;
      const pan = (at - 14) / 18;
      const r = 0.94 + Math.random() * 0.12;
      switch (e.t) {
        case 'jump':
          this.#tone('sine', 210 * r, 430 * r, 0.13, 0.17, { pan, curve: 0.7 });
          break;
        case 'land':
          if (this.#rare(`land${e.p}`, 70)) {
            this.#hiss('lowpass', 700, 160, 0.08, 0.3, { pan });
            // Rubber soles on a wooden floor
            if (Math.random() < 0.3) this.#tone('sine', 1500 * r, 2200 * r, 0.07, 0.035, { pan });
          }
          break;
        case 'throw':
          this.#hiss(
            'bandpass',
            500 + e.power * 500,
            1900 + e.power * 1600,
            0.16,
            0.24 + e.power * 0.2,
            { pan, q: 1.4 },
          );
          this.#tone('sine', 190, 85, 0.1, 0.24, { pan });
          break;
        case 'shove':
          this.#hiss('bandpass', 900, 300, 0.1, e.hit >= 0 ? 0.5 : 0.2, { pan });
          if (e.hit >= 0) this.#tone('sine', 240, 90, 0.12, 0.4, { pan });
          break;
        case 'pick':
          this.#tone('triangle', 420 * r, 620 * r, 0.06, 0.1, { pan });
          break;
        case 'catch':
          this.#hiss('lowpass', 3000, 300, 0.07, 0.6, { pan });
          this.#tone('triangle', 784, 784, 0.12, 0.2, { pan });
          this.#tone('triangle', 1175, 1175, 0.24, 0.2, { pan, at: this.ctx.currentTime + 0.07 });
          break;
        case 'hurt':
          // Rubber against rubber
          this.#tone('sine', 520 * r, 95, 0.2, 0.6, { pan, curve: 0.4 });
          this.#hiss('lowpass', 2800, 200, 0.1, 0.7, { pan });
          break;
        case 'out':
          this.#tone('sawtooth', 640, 70, 0.55, 0.16, { pan });
          this.#tone('sine', 300, 42, 0.5, 0.6, { pan, curve: 0.5 });
          this.#hiss('lowpass', 4000, 120, 0.4, 0.5, { pan });
          this.#crowd(0.55);
          break;
        case 'bounce':
          if (e.v > 4 && this.#rare(`b${Math.round(e.x)}`, 45)) {
            const v = Math.min(1, e.v / 24);
            this.#tone('sine', (150 + v * 130) * r, 80, 0.09, 0.08 + v * 0.24, { pan, curve: 0.5 });
            this.#hiss('bandpass', 1400, 500, 0.035, v * 0.18, { pan });
          }
          break;
        case 'boom':
          this.#tone('sine', 130, 28, 0.7, 0.9, { pan, curve: 0.5 });
          this.#hiss('lowpass', 3500, 70, 0.7, 0.9, { pan });
          break;
        case 'spring':
          this.#tone('triangle', 160, 720, 0.24, 0.26, { pan, curve: 0.6 });
          this.#tone('sine', 330, 90, 0.3, 0.1, { pan });
          break;
        case 'skill':
          this.#hiss('bandpass', 700, 3800, 0.2, 0.26, { pan, q: 2.5, attack: 0.03 });
          break;
        case 'back':
          this.#tone('sine', 300, 800, 0.3, 0.16, { pan });
          break;
        case 'rule':
          if (this.#rare(`rule${e.n}`, 260)) {
            const f = [523, 587, 659, 784, 880, 1047][e.n % 6]!;
            this.#tone('sine', f, f, 0.35, 0.13, { pan });
            this.#tone('sine', f * 2.76, f * 2.76, 0.16, 0.06, { pan });
          }
          break;
        case 'overtime':
          this.buzzer();
          break;
        case 'wrote':
          this.slap();
          break;
        case 'phase':
          if (e.phase === 'fight') this.whistle();
          if (e.phase === 'end') {
            this.whistle(true);
            this.#crowd(1);
            this.level();
          }
          break;
      }
    }
  }
  /** Some people on the benches. */
  #crowd(power: number) {
    if (!this.#rare('crowd', 500)) return;
    for (const [f, q] of [
      [620, 2],
      [1150, 2.5],
      [2100, 1.6],
    ] as const)
      this.#hiss('bandpass', f, f * 0.8, 0.8 + power * 0.7, 0.12 * power, { q, attack: 0.12 });
  }

  // ---- Music: a hall organ, a bass and hands ------------------------------------------------

  /** Called often. It writes the notes for the next moment into the future. */
  play() {
    const { ctx } = this;
    if (ctx?.state !== 'running' || this.tune === 'off' || this.#volume.music === 0) {
      this.#next = 0;
      return;
    }
    const step = 60 / (this.tune === 'menu' ? 104 : 118 + this.heat * 3) / 4;
    if (this.#next < ctx.currentTime) this.#next = ctx.currentTime + 0.05;
    while (this.#next < ctx.currentTime + 0.16) {
      this.#sixteenth(this.#beat++, this.#next, step);
      this.#next += step;
    }
  }
  #sixteenth(n: number, at: number, len: number) {
    const s = n % 16;
    const bar = Math.floor(n / 16) % 8;
    const heat = this.tune === 'menu' ? 2 : this.heat;
    const out = this.#music;
    const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
    // G, G, C, D: four chords that every sports hall knows
    const root = [43, 43, 48, 50, 43, 52, 48, 50][bar]!;
    const third = root === 52 ? 3 : 4;
    const bass = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0][s];
    if (bass) {
      const up = s === 12 ? 7 : s === 10 ? 12 : 0;
      this.#tone('triangle', hz(root + up - 12), hz(root + up - 12), len * 2.6, 0.5, { at, out });
      this.#tone('square', hz(root + up), hz(root + up), len * 1.6, 0.06, { at, out });
    }
    // Stomp, stomp, clap
    if (s === 0 || s === 4 || (heat > 3 && s === 11)) {
      this.#tone('sine', 120, 42, 0.16, 0.75, { at, out });
      this.#hiss('lowpass', 300, 90, 0.08, 0.4, { at, out });
    }
    if (s === 8 || (heat > 4 && s === 14))
      for (const d of [0, 0.011, 0.023])
        this.#hiss('bandpass', 1300, 1000, 0.1, 0.42, { at: at + d, out, q: 1.1 });
    if (heat >= 1 && s % 2 === 0)
      this.#hiss('highpass', 8000, 7000, 0.035, s % 4 ? 0.1 : 0.05, { at, out });
    // The organ answers the clap
    const stab = heat >= 2 && (s === 10 || s === 13 || (bar % 4 === 3 && s === 15));
    if (stab)
      for (const k of [12, 12 + third, 19, 24])
        for (const [h, v] of [
          [1, 0.055],
          [2, 0.03],
          [3, 0.018],
        ] as const)
          this.#tone('sine', hz(root + k) * h, hz(root + k) * h, len * 2.1, v, {
            at,
            out,
            attack: 0.008,
          });
    if (heat >= 3) {
      const tune = [0, -1, 4, -1, 7, -1, 4, 9, -1, 7, -1, 4, 2, -1, 0, -1][(s + bar * 4) % 16]!;
      if (tune >= 0 && bar % 2)
        this.#tone('square', hz(67 + tune), hz(67 + tune), len * 1.4, 0.035, { at, out });
    }
    if (heat >= 5)
      this.#tone('sawtooth', hz(root + 24 + [0, 7, 12, 7][s % 4]!), hz(root + 24), len, 0.018, {
        at,
        out,
      });
  }
}
