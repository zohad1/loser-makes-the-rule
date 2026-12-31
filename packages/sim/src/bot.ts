import { ARENAS, type Solid } from './level.ts';
import { clamp, dirOf, next } from './math.ts';
import {
  CATCH,
  DOWN,
  FIRE,
  type Input,
  input,
  LEFT,
  type Player,
  RIGHT,
  SKILL,
  SKILLS,
  type State,
  UP,
} from './state.ts';
import { heldBy, housesOf, playing, solidsAt, upOf } from './step.ts';

interface Top {
  n: number;
  x0: number;
  x1: number;
  y: number;
  o: Solid;
}

/** How good a computer player is: how often it sees a ball coming, how exact it throws. */
const GRADES = [
  { sees: 0.35, catches: 0.25, wrong: 0.3, rest: 34 },
  { sees: 0.65, catches: 0.45, wrong: 0.14, rest: 16 },
  { sees: 0.92, catches: 0.65, wrong: 0.05, rest: 5 },
] as const;

/**
 * A computer player. It looks at the same state as everybody else and presses the same buttons.
 * It runs only at the host, so it may keep a memory that is not part of the state.
 */
export class Bot {
  readonly #grade: (typeof GRADES)[number];
  #rng: number;
  #seen = -1;
  #plan: 'catch' | 'jump' | 'none' = 'none';
  #charge = 0;
  #full = 20;
  #rest = 0;
  #stuck = 0;
  #at = 0;
  #victim = -1;
  #write = 0;
  #jumped = 0;
  #strafe = 1;

  constructor(seed: number, grade: number) {
    this.#rng = seed | 0;
    this.#grade = GRADES[clamp(grade, 0, 2)]!;
  }
  #r() {
    const [s, v] = next(this.#rng);
    this.#rng = s;
    return v;
  }

  think(s: State, i: number): Input {
    const p = s.players[i]!;
    if (s.writer === i && s.hand && !s.pick) {
      if (this.#write === 0) this.#write = 80 + Math.floor(this.#r() * 90);
      if (--this.#write === 0) return input(0, p.aim, this.#choose(s));
    }
    if (!playing(p) || s.phase === 'ready' || s.phase === 'end') {
      this.#charge = 0;
      return input(0, p.aim);
    }
    const solids = solidsAt(s);
    const foes = s.players
      .map((o, j) => ({ o, j }))
      .filter(({ o, j }) => j !== i && playing(o) && (o.ghost === 0 || this.#r() < 0.02));
    const ball = heldBy(s, i);
    let keys = 0;
    let aim = p.aim;
    const press = (k: number) => {
      if (!(p.was & k)) keys |= k;
    };

    // 1. Something flies at me
    const d = this.#danger(s, i);
    if (d) {
      if (this.#seen !== d.n) {
        this.#seen = d.n;
        this.#plan =
          this.#r() > this.#grade.sees
            ? 'none'
            : this.#r() < this.#grade.catches
              ? 'catch'
              : 'jump';
      }
      if (this.#plan === 'catch' && d.time < 0.16) {
        press(CATCH);
        aim = dirOf(d.x - p.x, d.y - p.y);
      } else if (this.#plan === 'jump' && d.time < 0.3) {
        press(SKILLS[p.skill] === 'dash' && p.skillWait === 0 ? SKILL : UP);
        if (SKILLS[p.skill] === 'ghost' && p.skillWait === 0) press(SKILL);
        keys |= p.was & UP;
      }
    } else this.#seen = -1;

    // 2. Where to go
    let goal: [number, number] = [14, p.y];
    const lava = housesOf(s).has('lava');
    const near = foes.sort((a, b) => dist(a.o, p) - dist(b.o, p))[0];
    if (ball) {
      if (this.#victim < 0 || !foes.some((f) => f.j === this.#victim))
        this.#victim = near ? near.j : -1;
      const foe = s.players[this.#victim];
      if (foe) {
        const far = dist(foe, p);
        const side = p.x < foe.x ? -1 : 1;
        if (this.#r() < 0.01) this.#strafe *= -1;
        goal = [clamp(foe.x + side * 6 + this.#strafe * 2, 2, 26), foe.y];
        if (this.#rest > 0) this.#rest--;
        else {
          const v = 16 + 15 * (this.#full / 36);
          const t = Math.sqrt(far) / v;
          const e = (this.#r() - 0.5) * this.#grade.wrong;
          const ax = foe.x + foe.vx * t * 0.8 - p.x;
          const ay = foe.y + foe.vy * t * 0.3 + 4.5 * t * t * upOf(s) - p.y;
          aim = dirOf(ax - ay * e, ay + ax * e);
          if (this.#charge < this.#full) {
            this.#charge++;
            keys |= FIRE;
          } else if (!clear(solids, p, foe) && this.#charge < 110) {
            this.#charge++;
            keys |= FIRE;
          } else {
            this.#charge = 0;
            this.#full = 8 + Math.floor(this.#r() * 28);
            this.#rest = this.#grade.rest + Math.floor(this.#r() * 20);
            this.#victim = -1;
          }
        }
      }
    } else {
      this.#charge = 0;
      const free = s.balls
        .filter((b) => b.held < 0 && b.live === -1 && b.y > 0)
        .sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (free) goal = [free.x, free.y];
      else if (near) goal = [near.o.x + (p.x < near.o.x ? -5 : 5), near.o.y];
      if (near && dist(near.o, p) < 2.4 && near.o.safe === 0 && p.shoveWait === 0) {
        aim = dirOf(near.o.x - p.x, near.o.y - p.y);
        if (this.#r() < 0.25) press(FIRE);
      }
      if (SKILLS[p.skill] === 'magnet' && free && p.skillWait === 0 && dist(free, p) > 9)
        press(SKILL);
    }
    if (SKILLS[p.skill] === 'slam' && near && p.skillWait === 0 && !p.ground)
      if (Math.abs(near.o.x - p.x) < 2 && near.o.y < p.y - 2) press(SKILL);

    // 3. How to get there
    keys |= this.#walk(s, i, solids, goal, lava);
    return input(keys, aim);
  }

  #danger(s: State, i: number) {
    const p = s.players[i]!;
    let best: { n: number; time: number; x: number; y: number } | undefined;
    s.balls.forEach((b, n) => {
      if (b.held >= 0 || b.live === -1 || b.live === i) return;
      const rx = p.x - b.x;
      const ry = p.y - b.y;
      const vx = b.vx - p.vx;
      const vy = b.vy - p.vy;
      const v2 = vx * vx + vy * vy;
      if (v2 < 9) return;
      const time = (rx * vx + ry * vy) / v2;
      if (time < 0 || time > 0.5) return;
      const mx = rx - vx * time;
      const my = ry - vy * time;
      if (mx * mx + my * my < 1.6 && (!best || time < best.time))
        best = { n, time, x: b.x, y: b.y };
    });
    return best;
  }

  #choose(s: State) {
    const r = this.#r();
    if (s.rules.length > 2 && r < 0.12) return 21 + Math.floor(this.#r() * s.rules.length);
    if (r < 0.3) return 10 + Math.floor(this.#r() * s.hand!.houses.length);
    return 1 + Math.floor(this.#r() * 9);
  }

  /** The platforms are a graph. It goes to the next one on the shortest way. */
  #walk(s: State, i: number, solids: Solid[], [gx, gy]: [number, number], lava: boolean) {
    const p = s.players[i]!;
    const up = upOf(s, p);
    let keys = 0;
    const go = (x: number, slack = 0.25) => {
      if (x > p.x + slack) keys |= RIGHT;
      else if (x < p.x - slack) keys |= LEFT;
    };
    const tops: Top[] = [];
    solids.forEach((o, n) => {
      if (o.w < 0.45 || o.look === 'wall' || o.look === 'ceiling') return;
      if (lava && o.floor) return;
      tops.push({ n, x0: o.x - o.w, x1: o.x + o.w, y: o.y + o.h, o });
    });
    const below = (x: number, y: number) => {
      let best: Top | undefined;
      for (const t of tops)
        if (x > t.x0 - 0.4 && x < t.x1 + 0.4 && t.y < y + 0.5 && (!best || t.y > best.y)) best = t;
      return best;
    };
    const here = tops.find((t) => t.n === p.on) ?? below(p.x, p.y);
    if (!here) {
      // Nothing under the feet: back to the closest platform
      const t = tops.sort((a, b) => gap(a, p) - gap(b, p))[0];
      if (t) go(clamp(p.x, t.x0 + 0.6, t.x1 - 0.6));
      if (p.coyote || p.wall) keys |= p.was & UP ? 0 : UP;
      else if (p.vy > 0) keys |= UP;
      if (SKILLS[p.skill] === 'hop' && p.vy < -4) keys |= SKILL;
      return keys;
    }
    const goal = below(gx, gy) ?? here;
    let to = here;
    if (goal.n !== here.n) {
      const from = new Map<number, Top>([[here.n, here]]);
      const queue = [here];
      while (queue.length && !from.has(goal.n)) {
        const a = queue.shift()!;
        for (const b of tops)
          if (!from.has(b.n) && reachable(a, b)) {
            from.set(b.n, a);
            queue.push(b);
          }
      }
      if (from.has(goal.n)) {
        to = goal;
        while (from.get(to.n)!.n !== here.n) to = from.get(to.n)!;
      }
    }
    const jump = () => {
      if (p.ground && this.#jumped <= 0) {
        if (!(p.was & UP)) {
          keys |= UP;
          this.#jumped = 26;
        }
      } else if (p.vy * up > 0) keys |= UP;
    };
    this.#jumped--;
    if (to.n === here.n) {
      const edge = ARENAS[s.arena]!.open ? 0.6 : 0.1;
      go(clamp(gx, here.x0 + edge, here.x1 - edge));
      if (gy > p.y + 1.4 && Math.abs(gx - p.x) < 1.5 && this.#r() < 0.1) jump();
    } else if (to.y > here.y + 0.3) {
      const x = to.o.thin
        ? clamp(p.x, to.x0 + 0.5, to.x1 - 0.5)
        : p.x < to.o.x
          ? to.x0 - (p.y < to.y + 0.6 ? 0.7 : -0.6)
          : to.x1 + (p.y < to.y + 0.6 ? 0.7 : -0.6);
      go(x);
      if (Math.abs(x - p.x) < 2.6 || !p.ground) jump();
    } else {
      const x = clamp(p.x, to.x0 + 0.6, to.x1 - 0.6);
      const over = x > here.x0 - 0.3 && x < here.x1 + 0.3;
      if (here.o.thin && over && Math.abs(x - p.x) < 0.6) keys |= DOWN;
      else go(over && !here.o.thin ? (p.x < here.o.x ? here.x0 - 1 : here.x1 + 1) : x);
      if (!over && Math.min(Math.abs(p.x - here.x0), Math.abs(p.x - here.x1)) < 0.5) jump();
    }
    // Against a wall or a corner: try a jump
    if (keys & (LEFT | RIGHT) && Math.abs(p.x - this.#at) < 0.02) {
      if (++this.#stuck > 12) jump();
    } else this.#stuck = 0;
    this.#at = p.x;
    return keys;
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
const gap = (t: Top, p: Player) =>
  Math.max(0, t.x0 - p.x, p.x - t.x1) + Math.abs(t.y - p.y) * (t.y > p.y ? 1.6 : 0.3);
const reachable = (a: Top, b: Top) => {
  const side = Math.max(0, b.x0 - a.x1, a.x0 - b.x1);
  const h = b.y - a.y;
  return h > 0 ? h < 3.5 && side < 3.6 : side < 6;
};
/** Nothing solid between the two. */
function clear(solids: Solid[], a: Player, b: Player) {
  for (let k = 1; k < 12; k++) {
    const x = a.x + ((b.x - a.x) * k) / 12;
    const y = a.y + ((b.y - a.y) * k) / 12;
    for (const o of solids) if (Math.abs(x - o.x) < o.w && Math.abs(y - o.y) < o.h) return false;
  }
  return true;
}
