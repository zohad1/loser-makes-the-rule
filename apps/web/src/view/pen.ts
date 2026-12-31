import { type Color, type Look, rgb, type Shapes } from '@loser/render';

export const INK = rgb('#17121c');
/** Players, in the order in which they join. Distinguishable for color-blind people as well. */
export const PLAYER: Color[] = [rgb('#ff4d2e'), rgb('#2f8dff'), rgb('#ffc414'), rgb('#2fc46b')];
export const PLAYER_HEX = ['#ff4d2e', '#2f8dff', '#ffc414', '#2fc46b'];

/**
 * Draws a figure twice: first everything a bit bigger in ink, then the figure itself. That gives
 * one closed outline around all of its parts.
 */
export class Pen {
  readonly s: Shapes;
  readonly grow: number;
  readonly alpha: number;
  constructor(s: Shapes, grow: number, alpha = 1) {
    this.s = s;
    this.grow = grow;
    this.alpha = alpha;
  }
  #look(l: Look): Look {
    if (this.grow > 0) return { color: INK, rough: 1, alpha: this.alpha };
    return this.alpha === 1 ? l : { ...l, alpha: (l.alpha ?? 1) * this.alpha };
  }
  limb(ax: number, ay: number, bx: number, by: number, r0: number, r1: number, l: Look) {
    this.s.limb(ax, ay, bx, by, r0 + this.grow, r1 + this.grow, this.#look(l));
  }
  ball(x: number, y: number, r: number, turn: readonly number[], l: Look) {
    if (this.grow > 0) this.s.disc(x, y, r + this.grow, r + this.grow, this.#look(l));
    else this.s.ball(x, y, r, turn, this.#look(l));
  }
  disc(x: number, y: number, rx: number, ry: number, l: Look, angle = 0) {
    this.s.disc(x, y, rx + this.grow, ry + this.grow, this.#look(l), angle);
  }
  box(x: number, y: number, hw: number, hh: number, r: number, l: Look, angle = 0) {
    const g = this.grow;
    this.s.box(x, y, hw + g, hh + g, r + g, this.#look(l), angle);
  }
  wedge(x: number, y: number, hw: number, hh: number, top: number, l: Look, angle = 0) {
    const g = this.grow;
    this.s.wedge(x, y, hw + g, hh + g, g ? Math.min(1, top + 0.12) : top, this.#look(l), angle);
  }
}
/** Both rounds of the figure. */
export function sticker(s: Shapes, width: number, alpha: number, draw: (p: Pen) => void) {
  draw(new Pen(s, width, alpha));
  draw(new Pen(s, 0, alpha));
}
