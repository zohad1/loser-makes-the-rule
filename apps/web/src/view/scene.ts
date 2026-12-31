import { type Air, type Color, type Quality, rgb, Shapes, Stage } from '@loser/render';
import {
  BANANA,
  BOMB,
  DX,
  DY,
  type Event,
  FIGHT,
  HATS,
  HIGH,
  heldBy,
  OVERTIME,
  type State,
  upOf,
  WIDE,
} from '@loser/sim';
import { airOf, solids, VIEWS, water } from './arenas.ts';
import { Hero } from './hero.ts';
import { Ink, PAPER } from './ink.ts';
import { INK, PLAYER, sticker } from './pen.ts';

export interface Outfit {
  body: number;
  hat: number;
}
interface Bit {
  kind: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
  color: Color;
  glow: number;
  fall: number;
  turn: number;
}
const WHITE: Color = [1, 0.97, 0.9];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** The six places for rules on the wall. */
const SPOTS = [2.35, 6.2, 10.05, 17.95, 21.8, 25.65].map((x) => [x, 12.9] as const);
const PAPER_W = 1.86;
const PAPER_H = 1.09;

/** Turns a state of the simulation into a picture. It never changes the state. */
/** Nobody hangs a paper up straight. */
const tilt = (i: number) => ((i * 37) % 5) * 0.008 - 0.016;

export class Scene {
  readonly stage: Stage;
  readonly #parts = new Shapes(4000);
  readonly #ink = new Ink();
  readonly #rand = Math.random;
  #heroes: Hero[] = [];
  #turns: { q: [number, number, number, number] }[] = [];
  #trails: { x: number; y: number }[][] = [];
  #bits: Bit[] = [];
  #time = 0;
  #shake = 0;
  #hit = 0;
  #on = 1;
  #arena = -1;
  #flash: number[] = [];
  #slide: readonly { x: number; y: number }[] = [];
  #ride = { x: 0, y: 0, zoom: 1 };
  /** Less movement of the camera, for people who feel sick from it. */
  calm = false;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.stage = new Stage(canvas, [WIDE, HIGH], quality);
  }

  #burst(
    n: number,
    x: number,
    y: number,
    speed: number,
    b: Partial<Bit> & { color: Color },
    angle = 0,
    spread = Math.PI * 2,
  ) {
    for (let i = 0; i < n && this.#bits.length < 500; i++) {
      const a = angle + (this.#rand() - 0.5) * spread;
      const v = speed * (0.4 + this.#rand() * 0.6);
      this.#bits.push({
        kind: 0,
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        r: 0.08,
        age: 0,
        life: 0.5,
        glow: 0,
        fall: 14,
        turn: this.#rand() * 6,
        ...b,
        ...(b.life ? { life: b.life * (0.6 + this.#rand() * 0.4) } : {}),
      });
    }
  }
  #ring(x: number, y: number, r: number, color: Color, glow = 2) {
    this.#bits.push({
      kind: 1,
      x,
      y,
      vx: 0,
      vy: 0,
      r,
      age: 0,
      life: 0.35,
      color,
      glow,
      fall: 0,
      turn: 0,
    });
  }

  /** What happened in this tick. */
  events(list: readonly Event[], s: State) {
    for (const e of list) {
      const p = 'p' in e ? s.players[e.p] : undefined;
      const color = 'p' in e ? (PLAYER[e.p] ?? WHITE) : WHITE;
      const feet = p ? p.y - 0.62 * upOf(s, p) : 0;
      const dust = { color: rgb('#d8cbb4'), kind: 0 as const, life: 0.45, r: 0.13, fall: -1.5 };
      if (e.t === 'jump' && p) this.#burst(4, p.x, feet, 2, dust, -Math.PI / 2, 2.6);
      else if (e.t === 'land' && p) this.#burst(6, p.x, feet, 3, dust, Math.PI / 2, 2.9);
      else if (e.t === 'skill' && p) {
        this.#ring(p.x, p.y, 1.1, color);
        this.#burst(10, p.x, p.y, 6, { color, glow: 2, r: 0.05, life: 0.4 });
      } else if (e.t === 'throw' && p) {
        this.#heroes[e.p]?.push();
        this.#burst(
          5 + e.power * 8,
          p.x + DX[p.aim]! * 0.8,
          p.y + DY[p.aim]! * 0.8,
          5 + e.power * 6,
          { color, glow: 1.5, r: 0.045, life: 0.25, fall: 0 },
          Math.atan2(DY[p.aim]!, DX[p.aim]!),
          1,
        );
      } else if (e.t === 'shove' && p) this.#heroes[e.p]?.push();
      else if (e.t === 'catch' && p) {
        this.#ring(p.x, p.y, 1.3, WHITE, 1.4);
        this.#burst(14, p.x, p.y, 8, {
          kind: 2,
          color: [1, 0.85, 0.3],
          glow: 2.5,
          r: 0.12,
          life: 0.5,
        });
        this.#shake = Math.max(this.#shake, 0.35);
      } else if (e.t === 'hurt') {
        this.#heroes[e.p]?.hurt();
        this.#ring(e.x, e.y, 1.2, WHITE, 1.3);
        this.#burst(18, e.x, e.y, 10, { color, glow: 1.6, r: 0.09, life: 0.55 });
        this.#burst(6, e.x, e.y, 5, {
          kind: 2,
          color: WHITE,
          glow: 2,
          r: 0.16,
          life: 0.45,
          fall: 0,
        });
        this.#shake = Math.max(this.#shake, 0.6);
        this.#hit = 1;
      } else if (e.t === 'out') {
        this.#ring(e.x, e.y, 2.6, color, 2.2);
        this.#ring(e.x, e.y, 1.4, WHITE, 1.5);
        this.#burst(40, e.x, e.y, 15, { color, glow: 1.2, r: 0.13, life: 0.9 });
        this.#burst(14, e.x, e.y, 9, { kind: 2, color: WHITE, glow: 0.8, r: 0.2, life: 0.8 });
        this.#shake = 1;
        this.#hit = 1.6;
      } else if (e.t === 'bounce' && e.v > 7) {
        this.#burst(
          3,
          e.x,
          e.y,
          3,
          e.live >= 0 ? { color: PLAYER[e.live]!, glow: 2, r: 0.05, life: 0.25 } : dust,
        );
      } else if (e.t === 'boom') {
        this.#ring(e.x, e.y, 2.8, [1, 0.6, 0.2], 7);
        this.#burst(34, e.x, e.y, 14, {
          color: [1, 0.5, 0.12],
          glow: 5,
          r: 0.12,
          life: 0.5,
          fall: 3,
        });
        this.#burst(16, e.x, e.y, 5, { color: rgb('#4a434f'), r: 0.4, life: 0.9, fall: -3 });
        this.#shake = 1;
      } else if (e.t === 'spring') this.#ring(e.x, e.y, 0.9, [1, 0.35, 0.4], 3);
      else if (e.t === 'rule') this.#flash[e.n] = 1;
      else if (e.t === 'phase' && e.phase === 'end') this.#party();
    }
  }
  #party() {
    for (const x of [2, 26])
      for (let i = 0; i < 60; i++)
        this.#burst(
          1,
          x,
          4,
          20,
          { kind: 3, color: PLAYER[i % 4]!, r: 0.11, life: 3.2, fall: 7 },
          x < 14 ? 1.1 : 2.04,
          0.8,
        );
  }

  #prepare(s: State) {
    const fresh = this.#ink.write(s.rules);
    if (!fresh && this.#arena === s.arena) return;
    if (fresh) this.stage.ink(this.#ink.canvas);
    if (this.#arena !== s.arena) this.#trails = [];
    this.#arena = s.arena;
    const wall = new Shapes(4000);
    VIEWS[s.arena]!.wall(wall);
    s.rules.forEach((_, i) => {
      const [x, y] = SPOTS[i]!;
      wall.box(x + 0.05, y - 0.08, PAPER_W - 0.06, PAPER_H - 0.06, 0.02, {
        color: INK,
        alpha: 0.35,
      });
      wall.sheet(x, y, PAPER_W, PAPER_H, PAPER(i), { rough: 0.85 }, tilt(i));
    });
    this.stage.wall(wall);
  }

  /** `k` is how far the time is between the last two ticks. */
  draw(
    s: State,
    was: State,
    k: number,
    dt: number,
    outfits: readonly Outfit[],
    slide: readonly { x: number; y: number }[] = [],
  ) {
    this.#slide = slide;
    this.#time += dt;
    const time = this.#time;
    const parts = this.#parts;
    parts.clear();
    this.#prepare(s);
    const dark = s.dark > 0 || s.rules.some((r) => r.house === 4);
    const flick = dark ? 0 : 1;
    this.#on += (flick - this.#on) * Math.min(1, dt * (dark ? 14 : 5));
    const on = this.#on;

    VIEWS[s.arena]!.lamps(parts, on, time);
    this.#board(s, on);
    // A rule that has just gone off comes off the wall for a moment
    this.#flash = this.#flash.map((f) => Math.max(0, f - dt * 1.8));
    solids(parts, s.arena, s.tick + k, time, on);
    // In front of the ropes: a rule must always be readable
    s.rules.forEach((r, i) => {
      const f = this.#flash[i] ?? 0;
      const [x, y] = SPOTS[i]!;
      if (f <= 0) {
        parts.sheet(x, y, PAPER_W, PAPER_H, PAPER(i), { rough: 0.85 }, tilt(i));
        return;
      }
      const z = 1 + 0.14 * Math.sin(Math.min(1, (1 - f) * 3) * Math.PI);
      const c = PLAYER[r.by] ?? WHITE;
      parts.box(x, y, PAPER_W * z + 0.1, PAPER_H * z + 0.1, 0.1, {
        color: c,
        glow: f * 2.6,
        alpha: f,
      });
      const look = { rough: 0.85, glow: f * 0.35 };
      parts.sheet(x, y, PAPER_W * z, PAPER_H * z, PAPER(i), look, tilt(i) * (1 - f));
    });
    this.#things(s, time);
    this.#balls(s, was, k, dt);
    for (let i = 0; i < s.players.length; i++) this.#player(s, was, i, k, dt, outfits[i], on);
    water(parts, s.arena, time);
    this.#fly(dt);

    // Camera
    this.#shake = Math.max(0, this.#shake - dt * 2.6);
    this.#hit = Math.max(0, this.#hit - dt * 3.5);
    const q = this.calm ? 0 : this.#shake ** 2;
    this.#ride.x = Math.sin(time * 71) * 0.16 * q;
    this.#ride.y = Math.sin(time * 83 + 2) * 0.14 * q;
    const base = airOf(s.arena);
    const low = (c: Color): Color => c.map((v) => v * mix(0.1, 1, on)) as unknown as Color;
    const air: Air = {
      ...base,
      fill: low(base.fill),
      key: low(base.key),
      sky: low(base.sky),
      power: mix(0.06, 1, on),
      x: this.#ride.x,
      y: this.#ride.y,
      zoom: 1 + 0.012 * q,
      hit: this.calm ? 0 : this.#hit,
    };
    this.stage.draw(parts, air, time);
  }

  /** Everybody next to each other on a bench: the lobby and the results. */
  crew(seats: readonly (Outfit & { bot?: boolean })[], dt: number, winner: number) {
    this.#time += dt;
    const parts = this.#parts;
    parts.clear();
    if (this.#arena !== -2) {
      this.#arena = -2;
      this.#bits = [];
      const wall = new Shapes(4000);
      VIEWS[0]!.wall(wall);
      this.stage.wall(wall);
      this.#ink.write([]);
      this.stage.ink(this.#ink.canvas);
    }
    this.#on += (1 - this.#on) * Math.min(1, dt * 5);
    VIEWS[0]!.lamps(parts, this.#on, this.#time);
    const y = 6;
    parts.box(14, 0.4, 14.2, 0.52, 0, { color: rgb('#c98b46'), rough: 0.3, pattern: 4 });
    parts.box(14, 0.9, 14.2, 0.04, 0, { color: rgb('#ffdca0'), rough: 0.25 });
    parts.box(14, y - 0.2, 13.4, 0.27, 0.12, { color: INK, rough: 1 });
    for (const x of [2.2, 9.9, 18.1, 25.8]) {
      parts.box(x, y - 2.9, 0.2, 2.6, 0.05, { color: INK, rough: 1 });
      parts.box(x, y - 2.9, 0.13, 2.53, 0.04, { color: rgb('#a3493e'), rough: 0.5 });
    }
    parts.box(14, y - 0.2, 13.33, 0.2, 0.08, { color: rgb('#d99c55'), rough: 0.35, pattern: 4 });
    parts.box(14, y - 0.05, 13.3, 0.05, 0.03, { color: rgb('#ffdca0'), rough: 0.25 });
    for (let i = 0; i < 4; i++) {
      const s = seats[i];
      const x = 3.8 + i * 6.8;
      if (!s) continue;
      this.#heroes[i] ??= new Hero();
      const h = this.#heroes[i]!;
      h.cheer(i === winner);
      const color = PLAYER[i]!;
      const lost = winner >= 0 && i !== winner;
      const size = i === winner ? 2.9 : 2.6;
      const face = i < 2 ? 1 : -1;
      h.draw(
        parts,
        {
          x,
          y: y + 0.7 * size,
          vx: 0,
          vy: 0,
          up: 1,
          face,
          ax: face * (0.8 + Math.sin(this.#time * 0.7 + i) * 0.2),
          ay: lost ? -0.7 : Math.sin(this.#time * 0.9 + i * 2) * 0.35,
          ground: true,
          wall: 0,
          size,
          charge: 0,
          catching: false,
          stun: false,
          frozen: false,
          dash: false,
          safe: 0,
          alpha: 1,
          body: s.body + 1,
          hat: HATS[s.hat]?.id ?? 'none',
          color,
        },
        dt,
      );
    }
    if (winner >= 0 && Math.random() < dt * 14)
      this.#burst(
        1,
        Math.random() * 28,
        15.6,
        2,
        { kind: 3, color: PLAYER[Math.floor(Math.random() * 4)]!, r: 0.12, life: 5, fall: 5 },
        -Math.PI / 2,
        1,
      );
    this.#fly(dt);
    this.stage.draw(parts, { ...airOf(0), haze: 0.03 }, this.#time);
  }

  /** The scoreboard: time and points out of lamps with seven segments. */
  #board(s: State, on: number) {
    const p = this.#parts;
    p.box(14, 12.9, 1.98, 1.3, 0.12, { color: INK });
    p.box(14, 12.9, 1.9, 1.22, 0.08, { color: rgb('#2b2833'), rough: 0.5 });
    const power = 2.4 * Math.max(0.5, on);
    const late = s.phase === 'fight' && s.clock > FIGHT;
    const left =
      s.phase === 'fight' ? Math.max(0, (late ? FIGHT + OVERTIME : FIGHT) - s.clock) / 60 : 20;
    const t = Math.min(99, Math.ceil(left));
    const color: Color = late || t <= 5 ? [1, 0.14, 0.08] : [1, 0.55, 0.12];
    this.#digit(13.58, 13.36, 0.3, Math.floor(t / 10), color, power);
    this.#digit(14.42, 13.36, 0.3, t % 10, color, power);
    const n = s.players.length;
    s.players.forEach((q, i) => {
      const x = 14 + (i - (n - 1) / 2) * 0.88;
      this.#digit(x, 12.22, 0.2, q.points, PLAYER[i]!, power * 0.8);
      p.box(x, 11.79, 0.3, 0.035, 0.03, { color: PLAYER[i]!, glow: 1.2 });
    });
  }
  #digit(x: number, y: number, h: number, n: number, color: Color, glow: number) {
    const w = h * 0.86;
    const g = h * 0.13;
    const on = [0x77, 0x24, 0x5d, 0x6d, 0x2e, 0x6b, 0x7b, 0x25, 0x7f, 0x6f][n % 10]!;
    const seg: [number, number, boolean][] = [
      [0, h, true],
      [-w, h / 2, false],
      [w, h / 2, false],
      [0, 0, true],
      [-w, -h / 2, false],
      [w, -h / 2, false],
      [0, -h, true],
    ];
    seg.forEach(([dx, dy, flat], i) => {
      const lit = (on >> i) & 1;
      const l = { color: lit ? color : rgb('#3a3541'), glow: lit ? glow : 0, rough: 0.5 };
      const a = flat ? w * 0.72 : 0;
      const b = flat ? 0 : (h / 2) * 0.62;
      this.#parts.limb(x + dx - a, y + dy - b, x + dx + a, y + dy + b, g, g, l);
    });
  }

  #things(s: State, time: number) {
    for (const t of s.things) {
      if (t.kind === BOMB) {
        const beat = Math.sin(time * (t.time < 40 ? 40 : 16)) > 0;
        sticker(this.#parts, 0.05, 1, (p) => {
          p.ball(t.x, t.y, 0.3, [0, 0, 0, 1], { pattern: 12, rough: 0.3 });
          p.box(
            t.x + 0.16,
            t.y + 0.28,
            0.09,
            0.07,
            0.02,
            { color: rgb('#8a8791'), metal: 1, rough: 0.3 },
            -0.5,
          );
        });
        this.#parts.disc(t.x + 0.27, t.y + 0.4, 0.07, 0.07, {
          color: [1, beat ? 0.5 : 0.15, 0.08],
          glow: beat ? 9 : 3,
        });
      } else if (t.kind === BANANA)
        sticker(this.#parts, 0.045, 1, (p) => {
          const c = { color: rgb('#ffd21f'), rough: 0.45 };
          for (const [a, b] of [
            [-0.32, -0.1],
            [-0.1, -0.14],
            [0.14, -0.14],
            [0.34, -0.08],
          ] as const)
            p.limb(t.x, t.y + 0.14, t.x + a, t.y + b, 0.08, 0.05, c);
          p.disc(t.x, t.y + 0.2, 0.05, 0.07, { color: rgb('#6b4a1a') });
        });
      else
        sticker(this.#parts, 0.05, 1, (p) => {
          p.limb(t.x - 0.35, t.y - 0.18, t.x - 0.25, t.y + 0.05, 0.035, 0.035, {
            color: rgb('#8a8791'),
          });
          p.limb(t.x + 0.35, t.y - 0.18, t.x + 0.25, t.y + 0.05, 0.035, 0.035, {
            color: rgb('#8a8791'),
          });
          p.box(t.x, t.y + 0.1, 0.5, 0.06, 0.05, { color: [1, 0.24, 0.3], glow: 0.7 });
        });
    }
  }

  #balls(s: State, was: State, k: number, dt: number) {
    s.balls.forEach((b, i) => {
      const o = was.balls[i] ?? b;
      const far = Math.abs(b.x - o.x) + Math.abs(b.y - o.y) > 2;
      const x = far ? b.x : mix(o.x, b.x, k);
      const y = far ? b.y : mix(o.y, b.y, k);
      this.#turns[i] ??= { q: [0, 0, 0, 1] };
      this.#spin(this.#turns[i]!.q, b.vx, b.vy, b.r, dt);
      const live = b.live !== -1 && b.held < 0;
      const color =
        b.live >= 0 ? PLAYER[b.live]! : b.live === -2 ? ([1, 0.25, 0.1] as const) : WHITE;
      this.#trails[i] ??= [];
      const trail = this.#trails[i]!;
      if (live && !far) trail.unshift({ x, y });
      else trail.length = 0;
      if (trail.length > 14) trail.length = 14;
      for (let j = trail.length - 1; j > 0; j--) {
        const f = 1 - j / trail.length;
        const [a, c] = [trail[j]!, trail[j - 1]!];
        this.#parts.limb(a.x, a.y, c.x, c.y, b.r * 0.85 * f, b.r * 0.85 * f, {
          color,
          glow: 1.6 * f,
          alpha: 0.5 * f,
        });
      }
      if (b.held < 0) this.#ball(x, y, b.r, i, live ? color : undefined);
    });
  }
  #ball(x: number, y: number, r: number, i: number, live?: Color) {
    const p = this.#parts;
    if (live) {
      p.disc(x, y, r + 0.13, r + 0.13, { color: live, glow: 3.4 });
      p.glow(x, y, r + 1.5, live, 0.55);
    }
    p.disc(x, y, r + 0.055, r + 0.055, { color: INK, rough: 1 });
    p.ball(x, y, r, this.#turns[i]!.q, {
      color: rgb('#f4413a'),
      color2: rgb('#fff1dc'),
      pattern: 11,
      rough: 0.45,
      glow: live ? 0.5 : 0,
    });
  }
  /** Rolls a ball along its way: turns the quaternion around the axis across the velocity. */
  #spin(q: [number, number, number, number], vx: number, vy: number, r: number, dt: number) {
    const a = (-vx * dt) / r / 2;
    const b = (-vy * dt) / r / 2;
    const [x, y, z, w] = q;
    // Mostly around z, a bit around x, so that the pattern shows more than one side
    const [ax, az] = [b * 0.6 + a * 0.35, a];
    q[0] = x + ax * w - az * y;
    q[1] = y + az * x - ax * z;
    q[2] = z + az * w + ax * y;
    q[3] = w - ax * x - az * z;
    const l = Math.hypot(...q);
    for (let i = 0; i < 4; i++) q[i]! /= l;
  }

  #player(
    s: State,
    was: State,
    i: number,
    k: number,
    dt: number,
    fit: Outfit | undefined,
    on: number,
  ) {
    const p = s.players[i]!;
    const o = was.players[i] ?? p;
    this.#heroes[i] ??= new Hero();
    const hero = this.#heroes[i]!;
    if (p.outAt > 0 || p.back > 0) return;
    const far = Math.abs(p.x - o.x) + Math.abs(p.y - o.y) > 2;
    const off = this.#slide[i];
    const x = (far ? p.x : mix(o.x, p.x, k)) + (off?.x ?? 0);
    const y = (far ? p.y : mix(o.y, p.y, k)) + (off?.y ?? 0);
    const size =
      (p.giant > 0 ? 1.55 : 1) * (p.tiny > 0 || s.rules.some((r) => r.house === 10) ? 0.62 : 1);
    const color = PLAYER[i]!;
    const n = s.balls.findIndex((b) => b.held === i);
    const b = n < 0 ? undefined : heldBy(s, i);
    const ax = DX[p.aim]!;
    const ay = DY[p.aim]!;
    const bx = b ? x + (b.x - p.x) : 0;
    const by = b ? y + (b.y - p.y) : 0;
    const me = this.#parts;
    hero.cheer(s.phase === 'end' && s.winner === i);
    if (p.dashing > 0)
      for (let j = 1; j < 5; j++)
        me.disc(x - p.vx * 0.012 * j, y - p.vy * 0.012 * j, 0.5 * size, 0.5 * size, {
          color,
          alpha: 0.28 - j * 0.05,
          glow: 0.8,
        });
    if (p.safe > 0 && !p.dashing) {
      const f = 0.5 + 0.5 * Math.sin(this.#time * 18);
      me.ring(x, y, 0.92 * size, 0.035, { color: WHITE, alpha: 0.3 + f * 0.3, glow: 0.25 });
    }
    // A power cut must not hide the players from themselves
    if (on < 0.6) me.glow(x, y, 1.5, color, 0.5 * (1 - on));
    if (p.charge > 0 && b) {
      const f = p.charge / 36;
      for (let j = 1; j <= 3 + f * 5; j++) {
        const d = 1 + j * (0.34 + f * 0.2);
        me.disc(x + ax * d, y + ay * d, 0.075 - j * 0.004, 0.075 - j * 0.004, {
          color: f >= 1 ? WHITE : color,
          glow: 1 + f * 2,
          alpha: 0.9 - j * 0.07,
        });
      }
    }
    if (p.catching > 0)
      me.ring(x + ax * 0.5, y + ay * 0.5, 0.62 * size, 0.04, { color: WHITE, glow: 0.8 });
    hero.draw(
      me,
      {
        x,
        y,
        vx: p.vx,
        vy: p.vy,
        up: upOf(s, p),
        face: p.face,
        ax,
        ay,
        ground: p.ground,
        wall: p.wall,
        size,
        charge: p.charge / 36,
        catching: p.catching > 0,
        ...(b ? { ball: { x: bx, y: by, r: b.r, draw: () => this.#ball(bx, by, b.r, n) } } : {}),
        stun: p.stun > 0,
        frozen: p.frozen > 0,
        dash: p.dashing > 0,
        safe: p.safe,
        alpha: p.ghost > 0 ? 0.1 : 1,
        body: (fit?.body ?? i) + 1,
        hat: HATS[fit?.hat ?? 0]?.id ?? 'none',
        color,
      },
      dt,
    );
    // Hearts over the head
    if (p.ghost > 0 || s.phase === 'end') return;
    const up = upOf(s, p);
    const hy = y + up * (0.98 * size + (fit?.hat ? 0.35 : 0));
    for (let h = 0; h < 3; h++) {
      const hx = x + (h - 1) * 0.27;
      me.disc(hx, hy, 0.115, 0.115, { color: INK });
      if (h < p.hearts) me.disc(hx, hy, 0.078, 0.078, { color, glow: 0.8, rough: 0.3 });
    }
  }

  #fly(dt: number) {
    const p = this.#parts;
    this.#bits = this.#bits.filter((b) => {
      b.age += dt;
      if (b.age > b.life) return false;
      b.vy -= b.fall * dt;
      b.vx *= 1 - dt * (b.kind === 3 ? 1.4 : 2.2);
      if (b.kind === 3) b.vy = Math.max(b.vy, -2.4);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const f = 1 - b.age / b.life;
      const l = { color: b.color, glow: b.glow * f, alpha: Math.min(1, f * 1.6), rough: 0.8 };
      if (b.kind === 1) p.ring(b.x, b.y, b.r * (1 - f * f), 0.09 * f, l);
      else if (b.kind === 2) p.star(b.x, b.y, b.r * (0.5 + f * 0.7), l, b.turn + b.age * 5);
      else if (b.kind === 3)
        p.box(
          b.x + Math.sin(b.age * 5 + b.turn) * 0.2,
          b.y,
          b.r,
          b.r * 0.6 * Math.abs(Math.sin(b.age * 8 + b.turn)) + 0.01,
          0.01,
          l,
          b.turn + b.age * 2,
        );
      else p.disc(b.x, b.y, b.r * (0.35 + 0.65 * f), b.r * (0.35 + 0.65 * f), l);
      return true;
    });
  }
}
