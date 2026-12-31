import { type Air, type Color, DAY, type Look, rgb, type Shapes } from '@loser/render';
import { ARENAS, HIGH, type Solid, shift, WIDE } from '@loser/sim';
import { SIGNS } from './ink.ts';
import { INK } from './pen.ts';

const MID = WIDE / 2;
/** Numbers that look random and are the same on every computer. */
const dice = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};
const white: Look = { color: rgb('#e8e4da'), rough: 0.6 };
const steel: Look = { color: rgb('#9aa4ad'), rough: 0.35, metal: 1, pattern: 5 };
const black: Look = { color: rgb('#1d1922'), rough: 0.6 };

export interface View {
  air: Partial<Air>;
  /** The wall behind everything. Drawn once. */
  wall: (s: Shapes) => void;
  /** Lamps and other things in front of the wall that give light. */
  lamps: (s: Shapes, on: number, time: number) => void;
}

const lamp = (s: Shapes, x: number, y: number, w: number, color: Color, power: number) => {
  s.limb(x - w * 0.7, y + 0.1, x - w * 0.7, HIGH, 0.025, 0.025, black);
  s.limb(x + w * 0.7, y + 0.1, x + w * 0.7, HIGH, 0.025, 0.025, black);
  s.box(x, y + 0.13, w + 0.12, 0.13, 0.08, { color: rgb('#3a3640'), rough: 0.4 });
  s.box(x, y, w, 0.075, 0.06, { color, glow: power, rough: 0.3 });
};

const hall: View = {
  air: {
    fill: [0.24, 0.24, 0.29],
    key: [0.55, 0.47, 0.36],
    haze: 0.045,
    warm: [1.03, 1, 1.03],
  },
  wall(s) {
    s.box(MID, 9, 15, 7, 0, { color: rgb('#8fa3a0'), rough: 0.85, pattern: 3 });
    // Windows under the ceiling, evening outside
    for (const x of [3.2, 8.4, 19.6, 24.8]) {
      s.box(x, 9.6, 2.05, 1.25, 0.06, { color: rgb('#5b4a3a'), rough: 0.6, pattern: 4 });
      s.box(x, 9.6, 1.9, 1.1, 0.02, {
        color: rgb('#28406e'),
        color2: rgb('#c06a55'),
        rough: 0.12,
        pattern: 9,
        glow: 0.12,
      });
      for (const k of [-0.95, 0, 0.95])
        s.box(x + k, 9.6, 0.05, 1.1, 0, { color: rgb('#5b4a3a'), rough: 0.6 });
      s.box(x, 9.6, 1.9, 0.045, 0, { color: rgb('#5b4a3a'), rough: 0.6 });
    }
    // Wooden panels
    s.box(MID, 4, 15, 3.4, 0, {
      color: rgb('#a5825f'),
      color2: rgb('#8a6544'),
      rough: 0.55,
      pattern: 4,
    });
    for (let x = 0; x <= 28; x += 1.4) s.box(x, 4, 0.028, 3.4, 0, { color: rgb('#4d2f18') });
    s.box(MID, 7.42, 15, 0.09, 0.03, { color: rgb('#6b4322'), rough: 0.5, pattern: 4 });
    s.box(MID, 6.75, 15, 0.13, 0, { color: rgb('#a3493e'), rough: 0.5 });
    s.box(MID, 6.42, 15, 0.05, 0, { color: rgb('#e9dfc6'), rough: 0.5 });
    // Wall bars
    for (const x of [9.1, 18.9]) {
      for (const k of [-1.1, 0, 1.1])
        s.box(x + k, 3.6, 0.08, 2.65, 0.03, { color: rgb('#c89a5e'), rough: 0.45, pattern: 4 });
      for (let y = 1.4; y < 6.3; y += 0.36)
        s.limb(x - 1.1, y, x + 1.1, y, 0.045, 0.045, { color: rgb('#dcb377'), rough: 0.4 });
    }
    // Basket
    s.box(MID, 9.75, 1.5, 1.05, 0.08, { color: rgb('#6c6872'), rough: 0.4 });
    s.box(MID, 9.75, 1.42, 0.97, 0.06, { color: rgb('#dfe3e2'), rough: 0.25 });
    for (const [w, c] of [
      [0.56, '#c43c22'],
      [0.47, '#dfe3e2'],
    ] as const)
      s.box(MID, 9.65, w, w * 0.78, 0, { color: rgb(c), rough: 0.3 });
    s.ring(MID, 8.98, 0.02, 0.02, black);
    s.disc(MID, 9.02, 0.5, 0.11, { color: rgb('#d1481f'), rough: 0.35, metal: 0 });
    s.disc(MID, 9.03, 0.43, 0.07, { color: rgb('#3a2018') });
    for (let i = -4; i <= 4; i++)
      s.limb(MID + i * 0.1, 8.97, MID + i * 0.065, 8.3, 0.016, 0.014, white);
    for (let i = 0; i < 4; i++)
      s.limb(
        MID - 0.38 + i * 0.03,
        8.8 - i * 0.16,
        MID + 0.38 - i * 0.03,
        8.8 - i * 0.16,
        0.013,
        0.013,
        white,
      );
    // Papers and signs
    s.sheet(5.15, 5.0 - 1.75, 0.72, 1.0, SIGNS.hours, { rough: 0.8 });
    s.sheet(22.9, 3.2, 0.72, 0.67, SIGNS.poster, { rough: 0.35 });
    s.box(26.4, 2.7, 1.05, 1.75, 0.03, { color: rgb('#3f6d63'), rough: 0.4 });
    s.box(26.4, 2.7, 0.02, 1.7, 0, black);
    s.box(26.4, 2.6, 0.75, 0.06, 0.05, steel);
    s.sheet(26.4, 5.0, 0.62, 0.29, SIGNS.exit, { rough: 0.3, glow: 0.8 });
    // Mats against the wall
    for (const [x, c] of [
      [1.1, '#35588f'],
      [1.9, '#9c3a33'],
    ] as const)
      s.box(x, 2.2, 0.32, 1.2, 0.1, { color: rgb(c), rough: 0.5, pattern: 7 }, -0.06);
  },
  lamps(s, on) {
    for (const x of [4.2, 10.8, 17.2, 23.8]) lamp(s, x, 14.95, 1.25, [1, 0.82, 0.58], 8.5 * on);
  },
};

const pool: View = {
  air: {
    fill: [0.13, 0.19, 0.23],
    key: [0.42, 0.46, 0.44],
    sky: [0.1, 0.14, 0.17],
    ground: [0.02, 0.09, 0.1],
    haze: 0.07,
    warm: [0.98, 1.02, 1.04],
  },
  wall(s) {
    s.box(MID, 8, 15, 8.2, 0, { color: rgb('#9dbdb9'), rough: 0.24, pattern: 2 });
    s.box(MID, 5.25, 15, 0.5, 0, { color: rgb('#2f8f9d'), rough: 0.2, pattern: 2 });
    s.box(MID, 11.25, 15, 0.25, 0, { color: rgb('#2f8f9d'), rough: 0.2, pattern: 2 });
    // One wide window to the garden
    s.box(MID, 8.35, 5.6, 2.15, 0.1, { color: rgb('#f0efe8'), rough: 0.4 });
    s.box(MID, 8.35, 5.4, 1.95, 0.03, {
      color: rgb('#1d3c5e'),
      color2: rgb('#e08a63'),
      rough: 0.1,
      pattern: 9,
      glow: 0.16,
    });
    const r = dice(5);
    for (let i = 0; i < 26; i++) {
      const x = 8.8 + r() * 10.4;
      const h = 0.5 + r() * 1.1;
      s.wedge(x, 6.45 + h, 0.3 + r() * 0.3, h, 0.1, { color: rgb('#16313a'), rough: 0.9 });
    }
    for (const k of [-2.7, 0, 2.7]) s.box(MID + k, 8.35, 0.07, 1.95, 0, white);
    // Showers and towels
    for (const x of [2.2, 25.8]) {
      s.box(x, 6.0, 1.3, 2.6, 0.05, { color: rgb('#8fb7b5'), rough: 0.2, pattern: 2 });
      s.limb(x - 0.6, 7.6, x - 0.6, 5.2, 0.05, 0.05, steel);
      s.limb(x - 0.6, 7.6, x - 0.2, 7.6, 0.05, 0.05, steel);
      s.wedge(x - 0.15, 7.45, 0.22, 0.12, 0.3, steel);
      s.box(x + 0.6, 5.6, 0.34, 0.75, 0.05, {
        color: rgb(x < 14 ? '#c8553d' : '#e0a93b'),
        rough: 0.9,
        pattern: 10,
      });
    }
    s.sheet(4.9, 3.65, 0.6, 0.28, SIGNS.depth, { rough: 0.3 });
    s.sheet(23.1, 3.65, 0.6, 0.28, SIGNS.exit, { rough: 0.3, glow: 0.8 });
    // Inside the pool
    s.box(MID, 1.3, 8, 1.35, 0, { color: rgb('#4fb3b8'), rough: 0.15, pattern: 2 });
    for (let y = 0.7; y < 2.4; y += 0.55)
      for (let x = 6.4; x < 22; x += 0.42)
        s.disc(x, y, 0.13, 0.1, {
          color: rgb(Math.floor(x / 1.68) % 2 ? '#c8412f' : '#eceae2'),
          rough: 0.3,
        });
  },
  lamps(s, on, time) {
    for (const x of [6.5, MID, 21.5]) lamp(s, x, 14.95, 1.5, [0.86, 0.95, 1], 4.4 * on);
    // Lamps under water
    for (const x of [8, 12, 16, 20])
      s.disc(x, 0.75, 0.26, 0.26, {
        color: [0.25, 1, 0.92],
        glow: (4.6 + Math.sin(time * 1.3 + x) * 0.4) * Math.max(0.35, on),
      });
  },
};

const NEON: Color[] = [
  [1, 0.12, 0.42],
  [0.1, 0.75, 1],
  [1, 0.62, 0.08],
];
const roof: View = {
  air: {
    fill: [0.13, 0.13, 0.24],
    key: [0.22, 0.25, 0.42],
    sky: [0.05, 0.055, 0.13],
    ground: [0.12, 0.05, 0.07],
    haze: 0.09,
    warm: [1.02, 0.97, 1.08],
  },
  wall(s) {
    s.box(MID, 8, 15, 8.5, 0, { color: rgb('#141a3c'), rough: 1 });
    // The glow of the city over the horizon
    for (let i = 0; i < 9; i++)
      s.box(MID, 1 + i * 0.7, 15, 0.7, 0, { color: rgb('#7a3a5c'), alpha: 0.16, rough: 1 });
    const r = dice(11);
    for (let i = 0; i < 90; i++) {
      const k = r();
      s.disc(r() * 28, 6.5 + r() * 9, 0.02 + k * 0.025, 0.02 + k * 0.025, {
        color: [0.8, 0.88, 1],
        glow: 0.35 + k * 0.7,
      });
    }
    s.disc(23.6, 10.1, 1.05, 1.05, { color: rgb('#f3e6c8'), glow: 0.55, rough: 1 });
    for (const [x, y, k] of [
      [23.3, 10.4, 0.2],
      [23.9, 9.8, 0.28],
      [23.95, 10.55, 0.12],
    ] as const)
      s.disc(x, y, k, k, { color: rgb('#cbb68e'), rough: 1, alpha: 0.7 });
    // Two rows of houses
    for (const [row, color, lit] of [
      [0, '#26264e', 0.35],
      [1, '#171733', 0.75],
    ] as const) {
      for (let x = -0.5; x < 28.5; ) {
        const w = 0.7 + r() * 1.1;
        const h = (row ? 2.2 : 4.2) + r() * (row ? 3 : 3.6);
        s.box(x + w, h / 2, w, h / 2, 0.02, { color: rgb(color), rough: 0.95 });
        if (r() < 0.4) s.box(x + w, h + 0.25, 0.04, 0.3, 0, { color: rgb(color), rough: 1 });
        for (let wy = 0.4; wy < h - 0.25; wy += 0.42)
          for (let wx = 0.25; wx < w * 2 - 0.15; wx += 0.36)
            if (r() < 0.3)
              s.box(x + wx, wy, 0.075, 0.1, 0, {
                color: r() < 0.8 ? [1, 0.72, 0.36] : [0.6, 0.85, 1],
                glow: lit * (0.3 + r() * 0.6),
              });
        x += w * 2 + r() * 0.5;
      }
    }
    // Billboard for the rules
    for (const x of [1.5, 9, 19, 26.5])
      s.box(x, 6, 0.12, 6.2, 0.02, { color: rgb('#23212f'), rough: 0.6 });
    s.box(MID, 12.9, 13.75, 1.42, 0.06, { color: rgb('#2e2b3c'), rough: 0.6 });
    s.box(MID, 12.9, 13.6, 1.28, 0.03, {
      color: rgb('#5d5566'),
      rough: 0.7,
      pattern: 4,
    });
    s.box(MID, 11.42, 13.75, 0.06, 0.02, steel);
    s.sheet(5.2, 10.55, 1.75, 0.54, SIGNS.brand, { color: rgb('#d8cfc0'), rough: 0.6 });
  },
  lamps(s, on) {
    for (const x of [3, 8.6, 19.4, 25]) {
      s.limb(x, 14.35, x, 14.85, 0.035, 0.035, black);
      s.wedge(x, 14.85, 0.4, 0.14, 0.6, { color: rgb('#3a3640'), rough: 0.4 });
      s.box(x, 14.7, 0.33, 0.05, 0.04, { color: [1, 0.86, 0.62], glow: 11 * on });
    }
  },
};

const canteen: View = {
  air: {
    fill: [0.27, 0.24, 0.24],
    key: [0.55, 0.45, 0.32],
    haze: 0.05,
    warm: [1.05, 1.01, 0.97],
  },
  wall(s) {
    s.box(MID, 9.5, 15, 7, 0, { color: rgb('#c4ad7c'), rough: 0.8, pattern: 3 });
    s.box(MID, 3, 15, 2.6, 0, { color: rgb('#dfe6dc'), rough: 0.2, pattern: 2 });
    for (let i = 0; i < 28; i++)
      for (const k of [0, 1])
        s.box(i + 0.5, 5.3 + k * 0.5, 0.5, 0.25, 0, {
          color: rgb((i + k) % 2 ? '#a8322b' : '#eee8da'),
          rough: 0.25,
        });
    // The hatch to the kitchen
    s.box(MID, 6.35, 4.3, 1.75, 0.08, steel);
    s.box(MID, 6.35, 4.1, 1.55, 0.03, { color: rgb('#3a2a24'), rough: 0.8 });
    s.box(MID, 6.9, 4.1, 0.04, 0, steel);
    for (let i = 0; i < 9; i++) {
      const x = MID - 3.4 + i * 0.85;
      s.limb(x, 6.85, x, 6.4, 0.02, 0.02, steel);
      if (i % 3 === 0) s.disc(x, 6.2, 0.2, 0.2, steel);
      else if (i % 3 === 1) s.wedge(x, 6.2, 0.2, 0.2, 1, { ...steel, color: rgb('#b5653a') });
      else s.box(x, 6.15, 0.06, 0.24, 0.05, steel);
    }
    s.box(MID, 4.85, 4.4, 0.1, 0.03, steel);
    s.sheet(7.9, 8.7, 1.0, 1.0, SIGNS.menu, { rough: 0.9 });
    s.box(7.9, 7.66, 1.05, 0.05, 0.02, { color: rgb('#7b4a26'), pattern: 4 });
    s.box(20.1, 8.7, 1.05, 0.98, 0.03, { color: rgb('#7b4a26'), pattern: 4, rough: 0.5 });
    s.sheet(20.1, 8.7, 0.97, 0.9, SIGNS.chalk, { rough: 0.9 });
    // Fridge and machine
    for (const [x, c] of [
      [2.4, '#2f6fae'],
      [25.6, '#b3362d'],
    ] as const) {
      s.box(x, 3.1, 1.1, 2.1, 0.1, { color: rgb(c), rough: 0.3 });
      s.box(x - 0.18, 3.35, 0.75, 1.5, 0.05, { color: [0.75, 0.9, 1], glow: 0.35, rough: 0.1 });
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++)
          s.box(x - 0.7 + i * 0.35, 2.2 + j * 0.72, 0.1, 0.2, 0.05, {
            color: rgb(['#e2493b', '#f0b429', '#3fa36b', '#7a57c2'][(i + j * 3) % 4]!),
            rough: 0.3,
            glow: 0.1,
          });
      s.box(x + 0.83, 3.6, 0.14, 0.4, 0.03, black);
    }
    s.box(MID, 11.4, 15, 0.08, 0, { color: rgb('#8a6a2a'), rough: 0.6 });
  },
  lamps(s, on, time) {
    for (const [i, x] of [4.6, 9.4, 18.6, 23.4].entries()) {
      const sway = Math.sin(time * 0.8 + i) * 0.06;
      s.limb(x, HIGH, x + sway, 14.9, 0.025, 0.025, black);
      s.wedge(x + sway, 14.75, 0.75, 0.24, 0.3, { color: rgb('#b8392e'), rough: 0.3 });
      s.disc(x + sway, 14.5, 0.36, 0.13, { color: [1, 0.76, 0.46], glow: 9 * on });
    }
    // Heat lamps in the hatch
    for (const x of [11.4, 16.6])
      s.box(x, 7.75, 0.5, 0.05, 0.04, { color: [1, 0.36, 0.12], glow: 5 * on });
  },
};
export const VIEWS = [hall, pool, roof, canteen];
export const airOf = (arena: number): Air => ({ ...DAY, ...VIEWS[arena]!.air });

const LINE = 0.07;
const edge = (s: Shapes, x: number, y: number, w: number, h: number, r: number, a = 0) =>
  s.box(x, y, w + LINE, h + LINE, r + LINE, { color: INK, rough: 1 }, a);

/** What you can stand on. It is brighter at the top, where the feet are. */
export function solids(s: Shapes, arena: number, tick: number, time: number, on: number) {
  ARENAS[arena]!.solids.forEach((o, i) => {
    const [dx, dy] = shift(o, tick);
    solid(s, o, o.x + dx, o.y + dy, i, time, on);
  });
}
function solid(s: Shapes, o: Solid, x: number, y: number, i: number, time: number, on: number) {
  const { w, h } = o;
  const at = [x, y] as const;
  const top = y + h;
  switch (o.look) {
    case 'wall':
    case 'ceiling':
      return;
    case 'parquet':
      s.box(x, y, w, h, 0, {
        color: rgb('#d79a55'),
        color2: rgb('#b87433'),
        rough: 0.3,
        pattern: 1,
      });
      s.box(x, top - 0.04, w, 0.04, 0, { color: rgb('#f3c989'), rough: 0.2 });
      for (const [k, c] of [
        [3, '#e9e4d6'],
        [9.5, '#2f6fae'],
        [14, '#c23b2e'],
        [18.5, '#2f6fae'],
        [25, '#e9e4d6'],
      ] as const)
        s.box(k, top - 0.05, 0.35, 0.055, 0, { color: rgb(c), rough: 0.25 });
      return;
    case 'lino':
      s.box(x, y, w, h, 0, { color: rgb('#6b6f78'), rough: 0.3, pattern: 6 });
      for (let k = 0; k < 28; k++)
        s.box(k + 0.5, top - 0.12, 0.5, 0.12, 0, {
          color: rgb(k % 2 ? '#e8e1d0' : '#38343f'),
          rough: 0.18,
        });
      return;
    case 'tiles':
      s.box(x, y, w, h, 0.02, { color: rgb('#d5e4df'), rough: 0.18, pattern: 2 });
      if (y > 1) s.box(x, top - 0.09, w + 0.05, 0.09, 0.05, { color: rgb('#2f8f9d'), rough: 0.2 });
      return;
    case 'roof':
      edge(s, x, y, w, h, 0);
      s.box(x, y, w, h, 0, { color: rgb('#5d5866'), rough: 0.9, pattern: 6 });
      s.box(x, top - 0.12, w + 0.12, 0.12, 0.03, { color: rgb('#8f8a96'), rough: 0.7, pattern: 6 });
      for (let k = -8; k <= 8; k += 2)
        s.box(x + k, 0.65, 0.42, 0.5, 0.03, {
          color: k % 4 ? [1, 0.7, 0.35] : rgb('#22202e'),
          glow: k % 4 ? 0.7 : 0,
          rough: 0.2,
        });
      return;
    case 'vault': {
      edge(s, x, y - 0.05, w, h - 0.05, 0.05);
      const wood: Look = { color: rgb('#cf9250'), rough: 0.45, pattern: 4, at };
      for (let k = 0; k < 3; k++) {
        s.box(x, y - h + 0.2 + k * 0.4, w - 0.03, 0.18, 0.03, wood);
        s.box(x, y - h + 0.2 + k * 0.4, 0.28, 0.06, 0.05, { color: rgb('#4d2f18') });
      }
      s.box(x, top - 0.16, w, 0.16, 0.12, {
        color: rgb('#8c3f2b'),
        rough: 0.4,
        pattern: 7,
        at,
      });
      return;
    }
    case 'counter':
      edge(s, x, y, w, h, 0.03);
      s.box(x, y, w, h, 0.03, { ...steel, at });
      s.box(x, y - 0.1, w - 0.15, h - 0.3, 0.03, { color: rgb('#a8322b'), rough: 0.3 });
      s.box(x, top - 0.08, w + 0.08, 0.08, 0.04, { ...steel, color: rgb('#d5dce0'), at });
      return;
    case 'vent':
      edge(s, x, y, w, h, 0.05);
      s.box(x, y, w, h, 0.05, { ...steel, color: rgb('#8b94a3'), at });
      s.disc(x, y - 0.05, 0.56, 0.56, { color: INK, rough: 0.8 });
      for (let k = 0; k < 4; k++) {
        const a = time * 5 * (i % 2 ? 1 : -1) + (k * Math.PI) / 2;
        s.limb(
          x,
          y - 0.05,
          x + Math.cos(a) * 0.45,
          y - 0.05 + Math.sin(a) * 0.45,
          0.06,
          0.13,
          steel,
        );
      }
      s.ring(x, y - 0.05, 0.56, 0.05, steel);
      return;
    case 'spring': {
      edge(s, x, y, w, h * 0.7, 0.05);
      s.box(x, y - 0.03, w, h * 0.6, 0.05, { color: rgb('#2a2733'), rough: 0.5 });
      s.box(x, top - 0.05, w - 0.06, 0.075, 0.06, {
        color: [1, 0.24, 0.3],
        rough: 0.4,
        glow: 0.7 + Math.sin(time * 4) * 0.2,
      });
      for (const k of [-0.25, 0, 0.25])
        s.wedge(x + k, y - 0.03, 0.07, 0.06, 0.05, { color: rgb('#ffe066'), glow: 0.4 });
      return;
    }
    case 'sign': {
      const c = NEON[i % 3]!;
      edge(s, x, y, w, h, 0.06);
      s.box(x, y, w, h, 0.06, { ...steel, color: rgb('#6b6b7d'), at });
      const flick = Math.sin(time * 31 + i * 7) > 0.985 ? 0.4 : 1;
      s.limb(x - w + 0.18, y - 0.02, x + w - 0.18, y - 0.02, 0.055, 0.055, {
        color: c,
        glow: 4.2 * flick * Math.max(0.5, on),
      });
      return;
    }
    case 'lift':
      for (const k of [-w + 0.12, w - 0.12]) s.limb(x + k, y, x + k, HIGH + 1, 0.03, 0.03, black);
      edge(s, x, y, w, h, 0.04);
      s.box(x, y, w, h, 0.04, {
        color: rgb('#ffc21a'),
        color2: rgb('#221d28'),
        rough: 0.4,
        pattern: 8,
        at,
      });
      s.disc(x, y - h - 0.12, 0.12, 0.1, { color: [1, 0.35, 0.1], glow: 2.4 });
      return;
    case 'float':
      edge(s, x, y, w, h, 0.12);
      s.box(x, y, w, h, 0.12, { color: rgb('#ff7a3c'), rough: 0.75, pattern: 10, at });
      for (const k of [-1.5, 0, 1.5])
        s.box(x + k, y, 0.14, h, 0.03, { color: rgb('#fff3dd'), rough: 0.7 });
      return;
    case 'board':
      for (const k of [-0.7, 0.7]) {
        s.limb(x + k, y, x + k * 1.5, 3, 0.09, 0.09, { color: INK });
        s.limb(x + k, y, x + k * 1.5, 3, 0.055, 0.055, steel);
      }
      edge(s, x, y, w, h, 0.08);
      s.box(x, y, w, h, 0.08, { color: rgb('#46b7c0'), rough: 0.6, at });
      s.box(x, top - 0.05, w - 0.06, 0.05, 0.04, { color: rgb('#d9f4f0'), rough: 0.8 });
      return;
    case 'table':
      for (const k of [-w + 0.4, w - 0.4]) {
        s.limb(x + k, y, x + k * 1.05, 1, 0.1, 0.1, { color: INK });
        s.limb(x + k, y, x + k * 1.05, 1, 0.06, 0.06, steel);
      }
      edge(s, x, y, w, h, 0.05);
      s.box(x, y, w, h, 0.05, { color: rgb('#c98b4c'), rough: 0.4, pattern: 4, at });
      s.box(x, top - 0.05, w, 0.05, 0.03, { color: rgb('#f2ddb4'), rough: 0.25 });
      return;
    case 'tray':
      for (const k of [-w + 0.2, w - 0.2]) s.limb(x + k, y, x + k * 0.4, HIGH, 0.025, 0.025, black);
      edge(s, x, y, w, h, 0.12);
      s.box(x, y, w, h, 0.12, { ...steel, color: rgb('#c5ccd2'), at });
      return;
    case 'shelf':
      edge(s, x, y, w, h, 0.03);
      s.box(x, y, w, h, 0.03, { ...steel, at });
      for (const [k, c] of [
        [-1.2, '#d94b3d'],
        [-0.5, '#e9b13a'],
        [0.4, '#4a9a63'],
        [1.2, '#d94b3d'],
      ] as const) {
        s.box(x + k, y - h - 0.32, 0.24, 0.28, 0.05, { color: rgb(c), rough: 0.35 });
        s.box(x + k, y - h - 0.32, 0.24, 0.1, 0, { color: rgb('#f1ead9'), rough: 0.5 });
      }
      s.box(x, y - h - 0.64, w, 0.05, 0.02, steel);
      return;
    default:
      // A gym bench that hangs on two ropes
      for (const k of [-w + 0.35, w - 0.35]) {
        s.limb(x + k, y, x + k, HIGH, 0.045, 0.045, { color: rgb('#3b2c22'), rough: 1 });
        s.limb(x + k, y, x + k, HIGH, 0.025, 0.025, { color: rgb('#c9a878'), rough: 0.95 });
      }
      edge(s, x, y, w, h, 0.05);
      s.box(x, y, w, h, 0.05, { color: rgb('#d99c55'), rough: 0.4, pattern: 4, at });
      s.box(x, top - 0.045, w - 0.02, 0.045, 0.03, { color: rgb('#ffdca0'), rough: 0.25 });
      for (const k of [-w + 0.35, w - 0.35])
        s.box(x + k, y, 0.13, h + 0.05, 0.03, { color: rgb('#b9382c'), rough: 0.5 });
  }
}

/** In front of the players, so that you see who is under water. */
export function water(s: Shapes, arena: number, time: number) {
  const w = ARENAS[arena]!.water;
  if (!w) return;
  const x = (w.x0 + w.x1) / 2;
  const hw = (w.x1 - w.x0) / 2;
  s.box(x, w.y / 2, hw, w.y / 2, 0, { color: [0.03, 0.42, 0.46], alpha: 0.4, rough: 0.1 });
  for (let i = 0; i < 32; i++) {
    const a = w.x0 + (i / 32) * (w.x1 - w.x0);
    const b = a + (w.x1 - w.x0) / 32;
    const f = (k: number) =>
      w.y + Math.sin(k * 1.7 + time * 2) * 0.05 + Math.sin(k * 3.1 - time * 2.7) * 0.03;
    s.limb(a, f(a), b, f(b), 0.035, 0.035, { color: [0.75, 1, 0.97], rough: 0.05, glow: 0.5 });
  }
}
