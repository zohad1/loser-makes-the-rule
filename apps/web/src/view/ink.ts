import '@fontsource/caveat-brush/400.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/800.css';
import { HOUSES, type Rule, THENS, WHENS } from '@loser/sim';
import { PLAYER_HEX } from './pen.ts';

const W = 2048;
const H = 1024;
const CELL = { w: 512, h: 300 };
const HAND = '"Caveat Brush"';
const SIGN = '"Barlow Semi Condensed"';

/** The places on the sheet, as u0, v0, u1, v1. */
const part = (x: number, y: number, w: number, h: number) =>
  [x / W, y / H, (x + w) / W, (y + h) / H] as const;
export const PAPER = (i: number) =>
  part((i % 4) * CELL.w + 2, Math.floor(i / 4) * CELL.h + 2, CELL.w - 4, CELL.h - 4);
export const SIGNS = {
  exit: part(0, 602, 300, 140),
  depth: part(302, 602, 300, 140),
  menu: part(604, 602, 420, 420),
  hours: part(1026, 602, 300, 420),
  sale: part(1328, 602, 718, 200),
  brand: part(1328, 804, 718, 218),
  poster: part(0, 744, 300, 278),
  chalk: part(302, 744, 300, 278),
} as const;

/** Paper, pens and signs: everything in the arena that has letters on it. */
export class Ink {
  readonly canvas: HTMLCanvasElement;
  readonly #c: CanvasRenderingContext2D;
  #done = '';
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.#c = this.canvas.getContext('2d', { willReadFrequently: false })!;
  }
  static async fonts() {
    await Promise.all(
      [`400 40px ${HAND}`, `600 40px ${SIGN}`, `800 40px ${SIGN}`].map((f) =>
        document.fonts.load(f),
      ),
    );
  }

  /** Writes the rules. True if something changed. */
  write(rules: readonly Rule[], fresh = -1) {
    const key = JSON.stringify([rules, fresh]);
    if (key === this.#done) return false;
    if (!this.#done) this.#signs();
    this.#done = key;
    this.#c.clearRect(0, 0, W, CELL.h * 2);
    rules.forEach((r, i) => {
      this.#rule(r, (i % 4) * CELL.w, Math.floor(i / 4) * CELL.h);
    });
    return true;
  }

  #lines(text: string, font: string, size: number, wide: number) {
    const c = this.#c;
    c.font = `${font.replace('$', `${size}px`)}`;
    const out: string[] = [];
    let line = '';
    for (const w of text.split(' ')) {
      const next = line ? `${line} ${w}` : w;
      if (c.measureText(next).width > wide && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  }
  /** The biggest size at which the text still fits. */
  #fit(text: string, font: string, x: number, y: number, w: number, h: number, most: number) {
    let size = most;
    let lines = this.#lines(text, font, size, w);
    while (
      size > 14 &&
      (lines.length * size * 0.95 > h || lines.some((l) => this.#c.measureText(l).width > w))
    )
      lines = this.#lines(text, font, --size, w);
    const step = size * 0.95;
    const top = y + (h - lines.length * step) / 2 + size * 0.76;
    lines.forEach((l, i) => {
      this.#c.fillText(l, x, top + i * step);
    });
  }

  #rule(r: Rule, x: number, y: number) {
    const c = this.#c;
    const { w, h } = CELL;
    const color = PLAYER_HEX[r.by] ?? '#5a4f5f';
    const house = r.house >= 0;
    c.save();
    c.beginPath();
    c.rect(x + 2, y + 2, w - 4, h - 4);
    c.clip();
    // Paper: squared for a sentence, a printed notice for a house rule
    c.fillStyle = house ? '#ffd94a' : '#f7f2e4';
    c.fillRect(x + 10, y + 16, w - 20, h - 26);
    if (!house) {
      c.strokeStyle = 'rgba(80,130,190,.22)';
      c.lineWidth = 1.5;
      c.beginPath();
      for (let i = x + 34; i < x + w - 12; i += 24) {
        c.moveTo(i, y + 16);
        c.lineTo(i, y + h - 10);
      }
      for (let j = y + 38; j < y + h - 12; j += 24) {
        c.moveTo(x + 10, j);
        c.lineTo(x + w - 10, j);
      }
      c.stroke();
    }
    // The tape has the color of the person who wrote it
    c.fillStyle = color;
    c.save();
    c.translate(x + w / 2, y + 17);
    c.rotate(-0.03);
    c.fillRect(-74, -13, 148, 30);
    c.restore();
    c.textAlign = 'center';
    const mid = x + w / 2;
    if (house) {
      const o = HOUSES[r.house]!;
      c.fillStyle = '#1b1620';
      this.#fit(o.title.toUpperCase(), `800 $ ${SIGN}`, mid, y + 40, w - 64, 148, 84);
      c.fillRect(x + 40, y + 192, w - 80, 6);
      this.#fit(o.text, `600 $ ${SIGN}`, mid, y + 202, w - 60, 80, 42);
    } else {
      c.fillStyle = '#1f2a55';
      this.#fit(`When ${WHENS[r.when]!.text},`, `400 $ ${HAND}`, mid, y + 38, w - 56, 116, 66);
      c.fillStyle = '#b3201c';
      this.#fit(`${THENS[r.what]!.text}!`, `400 $ ${HAND}`, mid, y + 156, w - 56, 124, 76);
    }
    c.restore();
  }

  #signs() {
    const c = this.#c;
    const place = (p: readonly number[], draw: (w: number, h: number) => void) => {
      c.save();
      c.translate(p[0]! * W, p[1]! * H);
      const w = (p[2]! - p[0]!) * W;
      const h = (p[3]! - p[1]!) * H;
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      draw(w, h);
      c.restore();
    };
    c.textAlign = 'center';
    place(SIGNS.exit, (w, h) => {
      c.fillStyle = '#0c7a45';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#eafff2';
      c.font = `800 104px ${SIGN}`;
      c.fillText('EXIT', w / 2 - 22, h * 0.76);
      c.beginPath();
      c.moveTo(w - 24, h / 2);
      c.lineTo(w - 66, h / 2 - 30);
      c.lineTo(w - 66, h / 2 + 30);
      c.fill();
    });
    place(SIGNS.depth, (w, h) => {
      c.fillStyle = '#f4f7f5';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#12305e';
      c.font = `800 92px ${SIGN}`;
      c.fillText('1.80 m', w / 2, h * 0.73);
    });
    place(SIGNS.menu, (w, h) => {
      c.fillStyle = '#20302a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f2ead2';
      c.font = `400 74px ${HAND}`;
      c.fillText('Today', w / 2, 74);
      c.font = `400 50px ${HAND}`;
      ['Pasta', 'Pasta with sauce', 'Sauce', 'No seconds'].forEach((t, i) => {
        c.fillStyle = i === 3 ? '#ff8a6a' : '#f2ead2';
        c.fillText(t, w / 2, 156 + i * 68);
      });
    });
    place(SIGNS.hours, (w, h) => {
      c.fillStyle = '#f4efe2';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#c1272d';
      c.fillRect(0, 0, w, 96);
      c.fillStyle = '#fff';
      c.font = `800 62px ${SIGN}`;
      c.fillText('CLOSED', w / 2, 70);
      c.fillStyle = '#2a2430';
      c.font = `600 40px ${SIGN}`;
      ['No running', 'No shoving', 'No balls', 'after 8 pm'].forEach((t, i) => {
        c.fillText(t, w / 2, 166 + i * 62);
      });
    });
    place(SIGNS.sale, (w, h) => {
      c.fillStyle = '#ffffff';
      c.font = `800 132px ${SIGN}`;
      c.fillText('LOST PROPERTY', w / 2, h * 0.73, w - 20);
    });
    place(SIGNS.brand, (w, h) => {
      c.fillStyle = '#ffffff';
      c.font = `400 170px ${HAND}`;
      c.fillText('Bouncy & Sons', w / 2, h * 0.72, w - 20);
    });
    place(SIGNS.poster, (w, h) => {
      c.fillStyle = '#1d4f91';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffc414';
      c.beginPath();
      c.arc(w / 2, h * 0.42, 74, 0, 7);
      c.fill();
      c.fillStyle = '#fff';
      c.font = `800 46px ${SIGN}`;
      c.fillText('FAIR PLAY', w / 2, h - 58);
      c.font = `600 30px ${SIGN}`;
      c.fillText('(see wall for rules)', w / 2, h - 22);
    });
    place(SIGNS.chalk, (w, h) => {
      c.fillStyle = '#2b3a34';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e9efe6';
      c.font = `400 50px ${HAND}`;
      ['Losers', 'write', 'the rules'].forEach((t, i) => {
        c.fillText(t, w / 2, 88 + i * 62);
      });
    });
  }
}
