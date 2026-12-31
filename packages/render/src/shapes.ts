import type { GL } from './gl.ts';

/** What one drawn part is. The numbers are the same as in the shader. */
export const BOX = 0;
export const BALL = 1;
export const LIMB = 2;
export const DISC = 3;
export const GLOW = 4;
export const RING = 5;
export const WEDGE = 6;
export const STAR = 7;
export const SHEET = 8;

export type Color = readonly [r: number, g: number, b: number];
/** From "#rrggbb" to linear light. */
export const rgb = (hex: string): Color => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2) as never;
};

export interface Look {
  color?: Color;
  color2?: Color;
  alpha?: number;
  rough?: number;
  metal?: number;
  /** How strongly it shines by itself. */
  glow?: number;
  /** Which material or ball pattern. */
  pattern?: number;
  /** How far light gets into it: 0 plastic, 1 skin or wax. */
  soft?: number;
  /** Where the material begins, so that it moves together with the part. */
  at?: readonly [x: number, y: number];
}
const FLOATS = 24;
const WHITE: Color = [1, 1, 1];

/** Collects parts from back to front. All of them are drawn with one instanced call. */
export class Shapes {
  readonly data: Float32Array<ArrayBuffer>;
  count = 0;
  readonly #most: number;
  constructor(most = 4000) {
    this.#most = most;
    this.data = new Float32Array(most * FLOATS);
  }
  clear() {
    this.count = 0;
  }
  #add(
    kind: number,
    x: number,
    y: number,
    hw: number,
    hh: number,
    angle: number,
    p: readonly number[],
    l: Look,
  ) {
    if (this.count >= this.#most) return;
    const c = l.color ?? WHITE;
    const c2 = l.color2 ?? c;
    this.data.set(
      [
        x,
        y,
        hw,
        hh,
        Math.cos(angle),
        Math.sin(angle),
        kind,
        l.pattern ?? 0,
        p[0] ?? 0,
        p[1] ?? 0,
        p[2] ?? 0,
        p[3] ?? 0,
        c[0],
        c[1],
        c[2],
        l.alpha ?? 1,
        l.rough ?? 0.6,
        l.metal ?? 0,
        l.glow ?? 0,
        l.soft ?? 0,
        c2[0],
        c2[1],
        c2[2],
        0,
      ],
      this.count++ * FLOATS,
    );
  }
  box(x: number, y: number, hw: number, hh: number, round: number, look: Look, angle = 0) {
    this.#add(BOX, x, y, hw, hh, angle, [round, ...(look.at ?? [])], look);
  }
  /** A ball seen from the front, turned by a quaternion. */
  ball(x: number, y: number, r: number, turn: readonly number[], look: Look) {
    this.#add(BALL, x, y, r, r, 0, turn, look);
  }
  /** From a to b, with a radius at both ends. */
  limb(ax: number, ay: number, bx: number, by: number, r0: number, r1: number, look: Look) {
    const len = Math.hypot(bx - ax, by - ay);
    const r = Math.max(r0, r1);
    const angle = Math.atan2(by - ay, bx - ax);
    this.#add(LIMB, (ax + bx) / 2, (ay + by) / 2, len / 2 + r, r, angle, [len / 2, r0, r1], look);
  }
  disc(x: number, y: number, rx: number, ry: number, look: Look, angle = 0) {
    this.#add(DISC, x, y, rx, ry, angle, [], look);
  }
  glow(x: number, y: number, r: number, color: Color, strength: number) {
    this.#add(GLOW, x, y, r, r, 0, [], { color, glow: strength });
  }
  ring(x: number, y: number, r: number, thick: number, look: Look) {
    this.#add(RING, x, y, r + thick, r + thick, 0, [r, thick], look);
  }
  /** Narrow at the top: how wide it is there, as a share of the width below. */
  wedge(x: number, y: number, hw: number, hh: number, top: number, look: Look, angle = 0) {
    this.#add(WEDGE, x, y, hw, hh, angle, [top, ...(look.at ?? [])], look);
  }
  /** A piece of the sheet that `Stage.ink` got: u0, v0, u1, v1 from the top left corner. */
  sheet(x: number, y: number, hw: number, hh: number, part: readonly number[], look: Look, a = 0) {
    this.#add(SHEET, x, y, hw, hh, a, part, look);
  }
  star(x: number, y: number, r: number, look: Look, angle = 0, points = 5) {
    this.#add(STAR, x, y, r, r, angle, [points], look);
  }
}

/** Uploads parts and draws them. */
export class ShapeBuffer {
  readonly #gl: GL;
  readonly #vao: WebGLVertexArrayObject;
  readonly #buffer: WebGLBuffer;
  #n = 0;
  constructor(gl: GL, most = 4000) {
    this.#gl = gl;
    this.#vao = gl.createVertexArray()!;
    this.#buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, most * FLOATS * 4, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }
  load(s: Shapes) {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.data, 0, s.count * FLOATS);
    this.#n = s.count;
  }
  draw() {
    const gl = this.#gl;
    gl.bindVertexArray(this.#vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#n);
    gl.bindVertexArray(null);
  }
}
