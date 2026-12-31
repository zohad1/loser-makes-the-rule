/**
 * Every browser must calculate the same match. So the simulation uses only + - * / and square
 * roots, which IEEE 754 defines to the last bit. Sine and cosine may differ between browsers,
 * so directions come from a table that is rounded once.
 */
export const DIRS = 64;
const round = (v: number) => Math.round(v * 1e6) / 1e6;
export const DX = Array.from({ length: DIRS }, (_, i) => round(Math.cos((i / DIRS) * 2 * Math.PI)));
export const DY = Array.from({ length: DIRS }, (_, i) => round(Math.sin((i / DIRS) * 2 * Math.PI)));

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const toward = (v: number, goal: number, by: number) =>
  v < goal ? Math.min(goal, v + by) : Math.max(goal, v - by);

/** The closest of the 64 directions. For input and bots, not inside a step. */
export const dirOf = (x: number, y: number) =>
  ((Math.round((Math.atan2(y, x) / (2 * Math.PI)) * DIRS) % DIRS) + DIRS) % DIRS;

/** Mulberry32. The state is one number, so it can be saved with everything else. */
export function next(state: number): [state: number, value: number] {
  const s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}
