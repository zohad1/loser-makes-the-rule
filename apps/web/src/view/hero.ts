import { type Color, type Look, rgb, type Shapes } from '@loser/render';
import { type Pen, sticker } from './pen.ts';

/** What the picture needs to know about a player. */
export interface HeroView {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1 or -1: which way is up, which way it looks. */
  up: number;
  face: number;
  ax: number;
  ay: number;
  ground: boolean;
  wall: number;
  size: number;
  charge: number;
  catching: boolean;
  /** The ball in its hands. */
  ball?: { x: number; y: number; r: number; draw: () => void };
  stun: boolean;
  frozen: boolean;
  dash: boolean;
  safe: number;
  alpha: number;
  body: number;
  hat: string;
  color: Color;
}

const WHITE = rgb('#fbf7ee');
const DARK = rgb('#1b1620');
const SKIN = rgb('#4a3a45');
const turnZ = (a: number) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)] as const;
/** First around x, then y, then z. */
const quat = (x: number, y: number, z: number) => {
  const [a, b, c] = [x / 2, y / 2, z / 2];
  const [sx, cx, sy, cy, sz, cz] = [
    Math.sin(a),
    Math.cos(a),
    Math.sin(b),
    Math.cos(b),
    Math.sin(c),
    Math.cos(c),
  ];
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ] as const;
};

/** The skeleton of one player: springs, steps and the look on its face. */
export class Hero {
  #phase = 0;
  #squash = 0;
  #squashV = 0;
  #lean = 0;
  #was = { ground: true, vy: 0 };
  #blink = 2;
  #look = 1;
  #push = 0;
  #hurt = 0;
  #cheer = 0;
  #time = Math.random() * 9;

  push() {
    this.#push = 1;
  }
  hurt() {
    this.#hurt = 1;
    this.#squashV -= 7;
  }
  cheer(on: boolean) {
    this.#cheer = on ? 1 : 0;
  }

  draw(s: Shapes, v: HeroView, dt: number) {
    // Springs
    this.#time += dt;
    const { size } = v;
    if (v.ground && !this.#was.ground) this.#squashV -= Math.min(9, Math.abs(this.#was.vy) * 0.42);
    if (!v.ground && this.#was.ground && v.vy * v.up > 5) this.#squashV += 5;
    this.#was = { ground: v.ground, vy: v.vy };
    this.#squashV += (-this.#squash * 320 - this.#squashV * 17) * dt;
    this.#squash = Math.max(-0.32, Math.min(0.3, this.#squash + this.#squashV * dt));
    this.#lean += (-v.vx * 0.022 - this.#lean) * Math.min(1, dt * 14);
    this.#look += (v.face - this.#look) * Math.min(1, dt * 18);
    this.#push = Math.max(0, this.#push - dt * 5);
    this.#hurt = Math.max(0, this.#hurt - dt * 2.2);
    this.#blink -= dt;
    if (this.#blink < -0.12) this.#blink = 1.5 + Math.random() * 3;
    const run = v.ground && Math.abs(v.vx) > 0.7;
    this.#phase += (v.vx * dt * 1.75) / size;
    const cheer = this.#cheer && v.ground ? Math.abs(Math.sin(this.#time * 9)) : 0;

    const u = v.up;
    const at = (x: number, y: number): [number, number] => [v.x + x * size, v.y + y * size * u];
    const tall = 1 + this.#squash + (v.ground ? 0 : Math.min(0.14, Math.abs(v.vy) * 0.007));
    const wide = 1 / Math.sqrt(tall);
    const bob = run ? Math.abs(Math.sin(this.#phase)) * 0.07 : Math.sin(this.#time * 3) * 0.012;
    const by = 0.13 * tall + bob + cheer * 0.2 - (1 - tall) * 0.2;
    const lean = this.#lean * v.face * v.face - v.charge * 0.18 * v.face * -1;
    const [bx, bY] = at(-Math.sin(lean) * 0.1, by);
    const r = 0.5 * size;
    const skin: Look = { color: SKIN, rough: 0.55 };
    const shoe: Look = { color: v.color, rough: 0.32 };
    const sole: Look = { color: WHITE, rough: 0.6 };
    const ox = (x: number, y: number): [number, number] => {
      const c = Math.cos(lean);
      const n = Math.sin(lean);
      return [bx + (x * c - y * n) * size * wide, bY + (x * n + y * c) * size * tall * u];
    };

    // Feet
    const feet = [0, Math.PI].map((o, i) => {
      const side = i ? 1 : -1;
      if (v.ground || cheer) {
        const p = this.#phase + o;
        const x = run ? Math.sin(p) * 0.42 : side * 0.21;
        const y = run ? Math.max(0, Math.cos(p) * Math.sign(v.vx)) * 0.26 : 0;
        return { x, y: -0.6 + y + cheer * 0.2, tilt: run ? y * -1.6 * Math.sign(v.vx) : 0 };
      }
      const rise = Math.max(-1, Math.min(1, (v.vy * u) / 14));
      return {
        x: side * 0.22 - v.vx * 0.012,
        y: -0.56 + (rise > 0 ? side * 0.12 * rise : -0.02) + 0.05,
        tilt: -rise * 0.5 * v.face,
      };
    });

    // Hands
    const hold = v.ball;
    const swing = run ? Math.sin(this.#phase) * 0.3 : 0;
    let hands: [number, number][] = [
      ox(-0.52 - swing * 0.4, -0.16 + Math.abs(swing) * 0.3),
      ox(0.52 - swing * 0.4, -0.16 + Math.abs(swing) * 0.3),
    ];
    if (!v.ground) hands = [ox(-0.6, 0.1 + v.vy * u * -0.02), ox(0.6, 0.1 + v.vy * u * -0.02)];
    if (cheer || (this.#cheer && !v.ground)) hands = [ox(-0.5, 0.72), ox(0.5, 0.72)];
    if (hold) {
      const nx = -v.ay * hold.r * 0.85;
      const ny = v.ax * hold.r * 0.85;
      hands = [
        [hold.x + nx - v.ax * hold.r * 0.35, hold.y + ny - v.ay * hold.r * 0.35],
        [hold.x - nx - v.ax * hold.r * 0.35, hold.y - ny - v.ay * hold.r * 0.35],
      ];
    } else if (v.catching || this.#push > 0) {
      const far = v.catching ? 0.72 : 0.6 + this.#push * 0.55;
      const gap = v.catching ? 0.3 : 0.16;
      hands = [
        [bx + (v.ax * far - v.ay * gap) * size, bY + (v.ay * far + v.ax * gap) * size],
        [bx + (v.ax * far + v.ay * gap) * size, bY + (v.ay * far - v.ax * gap) * size],
      ];
    }

    // The hand that is further left belongs to the left arm
    if (hands[0]![0] > hands[1]![0]) hands.reverse();
    const look = this.#look;
    const gx = look * 0.13 + v.ax * 0.07;
    const gy = 0.07 + v.ay * 0.09;
    const mad = v.charge > 0.05 || this.#push > 0;
    const shut = this.#blink < 0;

    const figure = (p: Pen) => {
      const back = (i: number) => {
        const f = feet[i]!;
        const [hx, hy] = ox(i ? 0.17 : -0.17, -0.36);
        const [fx, fy] = at(f.x, f.y);
        const kx = (hx + fx) / 2 + 0.1 * v.face * size;
        const ky = (hy + fy) / 2;
        p.limb(hx, hy, kx, ky, 0.075 * size, 0.07 * size, skin);
        p.limb(kx, ky, fx, fy, 0.07 * size, 0.065 * size, skin);
        const c = Math.cos(f.tilt) * v.face;
        const n = Math.sin(f.tilt) * u;
        const w = 0.13 * size;
        p.limb(
          fx - c * 0.05 * size,
          fy - n * 0.05 * size,
          fx + c * w,
          fy + n * w,
          0.105 * size,
          0.095 * size,
          shoe,
        );
        p.limb(
          fx - c * 0.09 * size,
          fy - 0.085 * size * u,
          fx + c * 0.17 * size,
          fy - 0.085 * size * u + n * w,
          0.035 * size,
          0.035 * size,
          sole,
        );
      };
      const arm = (i: number) => {
        const [sx, sy] = ox(i ? 0.42 : -0.42, 0.02);
        const [hx, hy] = hands[i]!;
        const ex = (sx + hx) / 2 + (i ? 0.05 : -0.05) * size;
        const ey = (sy + hy) / 2 - 0.08 * size * u;
        p.limb(sx, sy, ex, ey, 0.06 * size, 0.055 * size, skin);
        p.limb(ex, ey, hx, hy, 0.055 * size, 0.055 * size, skin);
        p.disc(hx, hy, 0.115 * size, 0.115 * size, { color: WHITE, rough: 0.7 });
      };
      back(0);
      back(1);
      if (!hold) arm(look > 0 ? 1 : 0);
      const roll = quat(-v.ay * 0.22 * 1, look * 0.55, lean + (v.stun ? this.#time * 9 : 0));
      p.ball(bx, bY, r * (wide * 0.5 + tall * 0.5), roll, {
        color: v.color,
        color2: WHITE,
        pattern: v.body,
        rough: 0.5,
      });
      this.#hat(p, v, ox, lean, size, u);
      if (p.grow === 0) this.#face(p, v, ox, { gx, gy, mad, shut, look });
      if (!hold) arm(look > 0 ? 0 : 1);
    };
    sticker(s, 0.05 + 0.012 * size, v.alpha, figure);
    hold?.draw();
    if (hold)
      sticker(s, 0.045, v.alpha, (p) => {
        for (const [hx, hy] of hands)
          p.disc(hx, hy, 0.115 * size, 0.115 * size, { color: WHITE, rough: 0.7 });
      });
    if (v.frozen) {
      s.box(v.x, v.y, 0.68 * size, 0.86 * size, 0.14, {
        color: rgb('#8fd8ff'),
        alpha: 0.55,
        rough: 0.05,
        glow: 0.12,
      });
      s.box(
        v.x - 0.3 * size,
        v.y + 0.3 * size,
        0.05,
        0.32 * size,
        0.05,
        {
          color: WHITE,
          alpha: 0.8,
          rough: 0.1,
        },
        0.2,
      );
    }
  }

  #face(
    p: Pen,
    v: HeroView,
    ox: (x: number, y: number) => [number, number],
    f: { gx: number; gy: number; mad: boolean; shut: boolean; look: number },
  ) {
    const z = v.size;
    const white: Look = { color: WHITE, rough: 0.12, glow: 0.05 };
    const dark: Look = { color: DARK, rough: 0.1 };
    const out = v.stun || this.#hurt > 0.45;
    for (const side of [-1, 1]) {
      // The far eye is narrower, because it is on the side of the ball
      const far = side * f.look < 0 ? 1 : 0.86;
      const [x, y] = ox(f.gx + side * 0.155, f.gy + 0.03);
      if (out) {
        for (const a of [0.8, -0.8]) {
          const c = Math.cos(a) * 0.1 * z;
          const n = Math.sin(a) * 0.1 * z;
          p.limb(x - c, y - n, x + c, y + n, 0.046 * z, 0.046 * z, { color: DARK, rough: 0.4 });
          p.limb(x - c, y - n, x + c, y + n, 0.022 * z, 0.022 * z, { color: WHITE, rough: 0.4 });
        }
        continue;
      }
      const open = f.shut ? 0.12 : f.mad ? 0.78 : 1;
      p.disc(x, y, 0.137 * z * far, 0.18 * z * open + 0.012, dark);
      p.disc(x, y, 0.115 * z * far, 0.158 * z * open, white);
      if (!f.shut) {
        const px = x + (f.look * 0.028 + v.ax * 0.036) * z;
        const py = y + (v.ay * 0.05 - 0.005) * z;
        p.disc(px, py, 0.066 * z * far, 0.084 * z * open, dark);
        p.disc(px - 0.02 * z, py + 0.035 * z, 0.02 * z, 0.024 * z, { color: WHITE, glow: 0.4 });
      }
      if (f.mad) {
        const [a, b] = ox(f.gx + side * 0.27, f.gy + 0.25);
        const [c, d] = ox(f.gx + side * 0.05, f.gy + 0.15);
        p.limb(a, b, c, d, 0.04 * z, 0.032 * z, dark);
      }
    }
    // Mouth
    const [mx, my] = ox(f.gx, f.gy - 0.24);
    if (out || this.#cheer) {
      p.disc(mx, my, 0.1 * z, (this.#cheer ? 0.1 : 0.07) * z, dark);
      p.disc(mx, my - 0.03 * z * v.up, 0.06 * z, 0.045 * z, { color: rgb('#e0455a'), rough: 0.4 });
    } else if (f.mad) p.box(mx, my, 0.085 * z, 0.028 * z, 0.02 * z, dark);
    else {
      const [a, b] = ox(f.gx - 0.08, f.gy - 0.21);
      const [c, d] = ox(f.gx + 0.08, f.gy - 0.21);
      p.limb(a, b, mx, my, 0.02 * z, 0.026 * z, dark);
      p.limb(mx, my, c, d, 0.026 * z, 0.02 * z, dark);
    }
  }

  #hat(
    p: Pen,
    v: HeroView,
    ox: (x: number, y: number) => [number, number],
    lean: number,
    z: number,
    u: number,
  ) {
    const a = lean * u;
    const own: Look = { color: v.color, rough: 0.7, pattern: 10 };
    const f = v.face;
    if (v.hat === 'band') {
      const [x0, y0] = ox(-0.44, 0.24);
      const [x1, y1] = ox(0.44, 0.24);
      const [x, y] = ox(0, 0.33);
      p.limb(x0, y0, x, y, 0.06 * z, 0.075 * z, own);
      p.limb(x, y, x1, y1, 0.075 * z, 0.06 * z, own);
    } else if (v.hat === 'cap') {
      const [x, y] = ox(-0.03 * f, 0.4);
      p.disc(x, y, 0.36 * z, 0.2 * z, own, a);
      const [x0, y0] = ox(0.12 * f, 0.35);
      const [x1, y1] = ox(0.6 * f, 0.31);
      p.limb(x0, y0, x1, y1, 0.05 * z, 0.04 * z, own);
    } else if (v.hat === 'cone') {
      const [x, y] = ox(0, 0.78);
      const orange: Look = { color: rgb('#ff6a1a'), rough: 0.45 };
      const [bx, by] = ox(0, 0.46);
      p.wedge(x, y, 0.27 * z, 0.32 * z, 0.22, orange, u > 0 ? a : a + Math.PI);
      p.wedge(
        x,
        y,
        0.2 * z,
        0.075 * z,
        0.75,
        { color: WHITE, rough: 0.4 },
        u > 0 ? a : a + Math.PI,
      );
      p.box(bx, by, 0.36 * z, 0.045 * z, 0.03, orange, a);
    } else if (v.hat === 'bucket') {
      const [x, y] = ox(0, 0.6);
      const zinc: Look = { color: rgb('#aeb9c2'), rough: 0.35, metal: 1, pattern: 5 };
      p.wedge(x, y, 0.38 * z, 0.22 * z, 0.78, zinc, u > 0 ? a : a + Math.PI);
      const [bx, by] = ox(0, 0.4);
      p.box(bx, by, 0.42 * z, 0.04 * z, 0.03, zinc, a);
    } else if (v.hat === 'whistle') {
      const [x, y] = ox(-0.03 * f, 0.41);
      const black: Look = { color: rgb('#23202b'), rough: 0.6 };
      p.disc(x, y, 0.35 * z, 0.18 * z, black, a);
      const [x0, y0] = ox(0.12 * f, 0.35);
      const [x1, y1] = ox(0.58 * f, 0.31);
      p.limb(x0, y0, x1, y1, 0.05 * z, 0.035 * z, { color: WHITE, rough: 0.5 });
      const [wx, wy] = ox(0.3 * f, -0.3);
      p.limb(wx, wy, wx + 0.14 * f * z, wy, 0.07 * z, 0.04 * z, {
        color: rgb('#e8b530'),
        metal: 1,
        rough: 0.2,
      });
    } else if (v.hat === 'crown') {
      const gold: Look = { color: rgb('#ffc23a'), rough: 0.18, metal: 1 };
      for (const k of [-0.24, 0, 0.24]) {
        const [x, y] = ox(k, 0.64);
        p.wedge(x, y, 0.13 * z, 0.16 * z, 0.05, gold, u > 0 ? a : a + Math.PI);
      }
      const [x, y] = ox(0, 0.49);
      p.box(x, y, 0.35 * z, 0.075 * z, 0.03, gold, a);
      if (p.grow === 0) p.disc(x, y, 0.045 * z, 0.045 * z, { color: rgb('#e0245a'), rough: 0.05 });
    }
  }
}
export { turnZ };
