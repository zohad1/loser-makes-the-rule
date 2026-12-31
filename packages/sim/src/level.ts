/** Metres. x goes right, y goes up. The whole arena is always on the screen. */
export const WIDE = 28;
export const HIGH = 15.75;

export interface Solid {
  /** Centre and half size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** You can jump through it from below, and drop through it. */
  thin?: boolean;
  /** Burns under "The floor is lava". */
  floor?: boolean;
  /** Throws you up. */
  spring?: boolean;
  /** Goes there and back: how far, and how many ticks for one full trip. */
  move?: { dx: number; dy: number; ticks: number };
  /** What it looks like. */
  look?: string;
}
export interface Arena {
  id: string;
  name: string;
  level: number;
  solids: Solid[];
  starts: [x: number, y: number][];
  balls: [x: number, y: number][];
  /** Below this height is water. */
  water?: { x0: number; x1: number; y: number };
  /** There are no side walls. Who falls out loses a heart. */
  open?: boolean;
  /** Metres per second squared, always. */
  wind?: number;
}

const box = (x: number, y: number, w: number, h: number, more: Partial<Solid> = {}): Solid => ({
  x,
  y,
  w: w / 2,
  h: h / 2,
  ...more,
});
const sides = [box(-0.5, 9, 1, 24, { look: 'wall' }), box(WIDE + 0.5, 9, 1, 24, { look: 'wall' })];
const lid = box(WIDE / 2, HIGH + 0.5, WIDE + 2, 1, { look: 'ceiling' });
const thin = (x: number, y: number, w: number, more: Partial<Solid> = {}) =>
  box(x, y, w, 0.3, { thin: true, look: 'bench', ...more });

export const ARENAS: Arena[] = [
  {
    id: 'hall',
    name: 'Sports hall',
    level: 1,
    solids: [
      ...sides,
      lid,
      box(14, 0.5, 30, 1, { floor: true, look: 'parquet' }),
      box(14, 1.75, 2.6, 1.5, { look: 'vault' }),
      thin(5, 4.3, 5),
      thin(23, 4.3, 5),
      thin(14, 7.2, 6),
      thin(3, 9.4, 3.4),
      thin(25, 9.4, 3.4),
    ],
    starts: [
      [5, 5.6],
      [23, 5.6],
      [9, 2.2],
      [19, 2.2],
    ],
    balls: [
      [12, 8.2],
      [14, 8.2],
      [16, 8.2],
      [3, 10.4],
      [25, 10.4],
      [14, 3.2],
    ],
  },
  {
    id: 'pool',
    name: 'Swimming pool',
    level: 2,
    water: { x0: 6, x1: 22, y: 2.6 },
    solids: [
      ...sides,
      lid,
      box(2.5, 1.5, 7, 3, { floor: true, look: 'tiles' }),
      box(25.5, 1.5, 7, 3, { floor: true, look: 'tiles' }),
      box(14, -0.2, 17, 1, { floor: true, look: 'tiles' }),
      thin(14, 4.4, 4.4, { look: 'float', move: { dx: 3, dy: 0, ticks: 480 } }),
      thin(6.2, 6.6, 4.2, { look: 'board' }),
      thin(21.8, 6.6, 4.2, { look: 'board' }),
      box(8.7, 6.7, 1, 0.3, { spring: true, look: 'spring' }),
      box(19.3, 6.7, 1, 0.3, { spring: true, look: 'spring' }),
      thin(14, 9.8, 5),
    ],
    starts: [
      [3, 4.2],
      [25, 4.2],
      [5.6, 7.9],
      [22.4, 7.9],
    ],
    balls: [
      [12.5, 10.8],
      [14, 10.8],
      [15.5, 10.8],
      [10, 3],
      [18, 3],
      [14, 5.4],
    ],
  },
  {
    id: 'roof',
    name: 'On the roof',
    level: 4,
    open: true,
    solids: [
      box(14, 0.9, 19, 1.8, { floor: true, look: 'roof' }),
      box(9.2, 2.6, 2, 1.6, { look: 'vent' }),
      box(18.8, 2.6, 2, 1.6, { look: 'vent' }),
      thin(14, 5.2, 5, { look: 'sign' }),
      thin(2.6, 4.6, 3.2, { look: 'lift', move: { dx: 0, dy: 1.7, ticks: 420 } }),
      thin(25.4, 4.6, 3.2, { look: 'lift', move: { dx: 0, dy: -1.7, ticks: 420 } }),
      thin(7.6, 8.4, 3.6, { look: 'sign' }),
      thin(20.4, 8.4, 3.6, { look: 'sign' }),
    ],
    starts: [
      [7, 3],
      [21, 3],
      [7.6, 9.7],
      [20.4, 9.7],
    ],
    balls: [
      [13, 6.2],
      [15, 6.2],
      [12, 2.6],
      [16, 2.6],
      [2.6, 7.6],
      [25.4, 7.6],
    ],
  },
  {
    id: 'canteen',
    name: 'School canteen',
    level: 7,
    solids: [
      ...sides,
      lid,
      box(14, 0.5, 30, 1, { floor: true, look: 'lino' }),
      thin(6.4, 2.9, 4.6, { look: 'table' }),
      thin(21.6, 2.9, 4.6, { look: 'table' }),
      box(14, 1.7, 2.4, 1.4, { look: 'counter' }),
      thin(14, 9, 3, { look: 'tray', move: { dx: 7.5, dy: 0, ticks: 600 } }),
      thin(2, 6.2, 4, { look: 'shelf' }),
      thin(26, 6.2, 4, { look: 'shelf' }),
      box(14, 2.55, 1, 0.3, { spring: true, look: 'spring' }),
    ],
    starts: [
      [6.4, 4.1],
      [21.6, 4.1],
      [2, 7.4],
      [26, 7.4],
    ],
    balls: [
      [10.5, 2],
      [17.5, 2],
      [2, 7.4],
      [26, 7.4],
      [8, 4],
      [20, 4],
    ],
  },
];

/** Where a moving solid is at this tick. It goes at an even speed and turns at the ends. */
export function shift(s: Solid, tick: number): [dx: number, dy: number] {
  if (!s.move) return [0, 0];
  const t = (tick % s.move.ticks) / s.move.ticks;
  const k = t < 0.25 ? t * 4 : t < 0.75 ? 2 - t * 4 : t * 4 - 4;
  return [s.move.dx * k, s.move.dy * k];
}
