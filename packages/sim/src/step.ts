import { act, blast, fall, fire, hurt, leave } from './effects.ts';
import { ARENAS, HIGH, type Solid, shift, WIDE } from './level.ts';
import { clamp, DX, DY, toward } from './math.ts';
import { deal, newRound } from './round.ts';
import { HOUSES, type House, read, WALL } from './rules.ts';
import {
  aimOf,
  BANANA,
  type Ball,
  BOMB,
  CATCH,
  DOWN,
  type Event,
  FIRE,
  HZ,
  type Input,
  LEFT,
  type Player,
  pickOf,
  RIGHT,
  random,
  SKILL,
  SPRING,
  type State,
  UP,
} from './state.ts';

export const dt = 1 / HZ;
export const READY = 90;
export const FIGHT = 20 * HZ;
export const OVERTIME = 14 * HZ;
export const WRITE = 12 * HZ;

/** Everything that one step needs again and again. */
export interface Ctx {
  s: State;
  ev: Event[];
  solids: Solid[];
  has: Set<House>;
  /** How many rules have set each other off. */
  depth: number;
}

export const sizeOf = (c: Ctx, p: Player) => {
  const small = p.tiny > 0 || c.has.has('tiny');
  return p.giant > 0 ? (small ? 1 : 1.55) : small ? 0.6 : 1;
};
/** Which way is up for this player: 1 or -1. */
export const upOf = (s: State, p?: Player) => ((p?.flip ?? 0) > 0 !== s.turn > 0 ? -1 : 1);
export const playing = (p: Player) => p.outAt === 0 && p.back === 0;
export const heldBy = (s: State, i: number) => s.balls.find((b) => b.held === i);

export function housesOf(s: State): Set<House> {
  const out = new Set<House>();
  for (const r of s.rules) if (r.house >= 0) out.add(HOUSES[r.house]!.id);
  return out;
}

/** The arena at this tick, with moving parts where they are now. */
export function solidsAt(s: State): Solid[] {
  return ARENAS[s.arena]!.solids.map((o) => {
    if (!o.move) return o;
    const [dx, dy] = shift(o, s.tick);
    return { ...o, x: o.x + dx, y: o.y + dy };
  });
}

/** One sixtieth of a second. The same state and the same inputs always give the same result. */
export function step(s: State, inputs: ArrayLike<Input>, ev: Event[] = []): Event[] {
  s.tick++;
  if (s.round === 0) newRound(s, ev);
  if (s.hold > 0) {
    s.hold--;
    return ev;
  }
  s.clock++;
  const c: Ctx = { s, ev, solids: solidsAt(s), has: housesOf(s), depth: 0 };
  if (s.dark > 0) s.dark--;
  if (s.turn > 0) s.turn--;
  if (s.gust !== 0) s.gust = toward(s.gust, 0, 1);
  for (const w of s.waits) for (let i = 0; i < w.length; i++) if (w[i]! > 0) w[i]!--;

  for (let i = 0; i < s.players.length; i++) movePlayer(c, i, inputs[i] ?? 0);
  meet(c);
  for (const b of s.balls) moveBall(c, b);
  touch(c);
  things(c);
  flow(c, inputs);
  return ev;
}

// ---- Players ------------------------------------------------------------------------------

const TIMERS = [
  'coyote',
  'catching',
  'catchWait',
  'shoveWait',
  'skillWait',
  'safe',
  'stun',
  'giant',
  'tiny',
  'frozen',
  'flip',
  'ghost',
  'quick',
  'heavy',
] as const;

function movePlayer(c: Ctx, i: number, inp: Input) {
  const { s, ev, has } = c;
  const p = s.players[i]!;
  for (const k of TIMERS) if (p[k] > 0) p[k]--;
  if (p.outAt > 0) return;
  if (p.back > 0) {
    if (--p.back > 0) return;
    p.x = 4 + random(s) * (WIDE - 8);
    p.y = HIGH - 1.6;
    p.vx = p.vy = 0;
    p.safe = 80;
    ev.push({ t: 'back', p: i });
  }
  const raw = inp & 255;
  const able = p.frozen === 0 && p.stun === 0 && s.phase !== 'ready';
  const b = able ? raw : 0;
  const hit = able ? raw & ~p.was : 0;
  const released = able ? p.was & ~raw : 0;
  p.was = raw;
  if (p.frozen === 0) p.aim = aimOf(inp);
  const dx = DX[p.aim]!;
  const dy = DY[p.aim]!;
  const size = sizeOf(c, p);
  const up = upOf(s, p);
  const arena = ARENAS[s.arena]!;
  const w = arena.water;
  const wet = !!w && p.x > w.x0 && p.x < w.x1 && p.y < w.y;
  const ball = heldBy(s, i);

  // Left and right
  const want = (b & RIGHT ? 1 : 0) - (b & LEFT ? 1 : 0);
  if (b & (FIRE | CATCH) || ball) p.face = dx >= 0 ? 1 : -1;
  else if (want) p.face = want;
  const top =
    9 *
    (p.quick ? 1.6 : 1) *
    (p.giant ? 0.85 : 1) *
    (p.heavy ? 0.7 : 1) *
    (p.charge ? 0.62 : 1) *
    (wet ? 0.7 : 1);
  if (p.dashing > 0) {
    p.dashing--;
    p.vy = 0;
    if (p.dashing === 0) p.vx *= 0.45;
  } else {
    const grip = p.ground ? (has.has('ice') ? 0.13 : 1) : 0.65;
    const pull = (want ? 95 : p.ground ? 80 : 26) * grip * (p.stun ? 0.2 : 1);
    p.vx = toward(p.vx, want * top, pull * dt);
  }

  // Jump: early and late presses count
  p.buffer = hit & UP ? 7 : Math.max(0, p.buffer - 1);
  if (p.ground) p.coyote = 6;
  const near = p.ground ? 0 : wallNear(c, p, size);
  if (p.buffer > 0 && able) {
    let v = 0;
    if (p.coyote > 0) v = 17.4;
    else if (near) {
      v = 15.6;
      p.vx = -near * 10.5;
      p.face = -near;
    } else if (wet) v = 10.5;
    if (v) {
      p.vy = up * v * (p.heavy ? 0.8 : 1);
      p.buffer = p.coyote = 0;
      p.rising = true;
      p.ground = false;
      ev.push({ t: 'jump', p: i });
      fire(c, 'jump', i);
    }
  }
  if (p.rising && (p.vy * up <= 0 || !(b & UP))) {
    if (p.vy * up > 0) p.vy *= 0.45;
    p.rising = false;
  }

  // Gravity
  if (p.dashing === 0) {
    let g = 42 * (has.has('moon') ? 0.4 : 1) * (p.heavy ? 1.6 : 1) * (wet ? 0.3 : 1);
    if (Math.abs(p.vy) < 3.2 && b & UP) g *= 0.5;
    p.vy -= up * g * dt;
    const most = p.slamming ? 32 : near && want === near && !p.ground ? 4.5 : wet ? 5 : 21;
    if (p.vy * up < -most) p.vy = p.slamming ? -up * most : toward(p.vy, -up * most, 2.4);
    p.vx += windOf(c, 7) * dt;
  }

  if (hit & SKILL && p.skillWait === 0) {
    act(c, i, want);
    fire(c, 'skill', i);
  }

  collide(c, i, size, up, !!(b & DOWN));

  // Throw, or shove with empty hands
  if (ball && b & FIRE) p.charge = Math.min(36, p.charge + 1);
  if (ball && released & FIRE && p.charge > 0) {
    const power = p.charge / 36;
    const v = 16 + 15 * power;
    ball.held = -1;
    ball.live = i;
    ball.heat = 150;
    ball.mine = 16;
    ball.bounces = 0;
    ball.vx = dx * v + p.vx * 0.3;
    ball.vy = dy * v + p.vy * 0.15;
    p.vx -= dx * 2 * power;
    p.charge = 0;
    ev.push({ t: 'throw', p: i, power });
    fire(c, 'throw', i);
  }
  if (!ball || p.frozen > 0 || p.stun > 0) p.charge = 0;
  if (!ball && hit & FIRE && p.shoveWait === 0) shove(c, i, dx, dy, size);
  if (hit & CATCH && p.catchWait === 0) {
    p.catching = 13;
    p.catchWait = 42;
  }

  // Slow triggers
  p.still = p.ground && Math.abs(p.vx) < 0.5 ? p.still + 1 : 0;
  p.air = p.ground ? 0 : p.air + 1;
  p.empty = heldBy(s, i) ? 0 : p.empty + 1;
  if (p.still === 60) {
    p.still = 0;
    fire(c, 'still', i);
  }
  if (p.air === 66) {
    p.air = 0;
    fire(c, 'air', i);
  }
  if (p.empty === 180) {
    p.empty = 0;
    fire(c, 'empty', i);
  }
  if (p.y < -2.5 || p.y > HIGH + 5 || p.x < -4 || p.x > WIDE + 4) fall(c, i);
}

const windOf = (c: Ctx, force: number) => {
  const { s } = c;
  const steady = (ARENAS[s.arena]!.wind ?? 0) + (c.has.has('wind') ? 1 : 0);
  const side = Math.floor(s.tick / 480) % 2 ? 1 : -1;
  return steady * side * force + (s.gust > 0 ? 24 : s.gust < 0 ? -24 : 0);
};

/** A wall within a hand's width counts for a wall jump. */
function wallNear(c: Ctx, p: Player, size: number) {
  const hw = 0.42 * size + 0.16;
  const hh = 0.72 * size - 0.12;
  for (const o of c.solids)
    if (!o.thin && Math.abs(p.y - o.y) < o.h + hh && Math.abs(p.x - o.x) < o.w + hw)
      return o.x > p.x ? 1 : -1;
  return 0;
}

function collide(c: Ctx, i: number, size: number, up: number, down: boolean) {
  const { s, solids, ev, has } = c;
  const p = s.players[i]!;
  const hw = 0.42 * size;
  const hh = 0.72 * size;
  const rubber = has.has('rubber');
  const wasGround = p.ground;
  const wasWall = p.wall;
  // The platform takes its passengers along
  const under = p.on >= 0 ? ARENAS[s.arena]!.solids[p.on] : undefined;
  if (under?.move) {
    const [ax, ay] = shift(under, s.tick - 1);
    const [bx, by] = shift(under, s.tick);
    p.x += bx - ax;
    p.y += by - ay;
  }
  p.wall = 0;
  p.x += p.vx * dt;
  for (const o of solids) {
    if (o.thin) continue;
    const ox = o.w + hw - Math.abs(p.x - o.x);
    const oy = o.h + hh - Math.abs(p.y - o.y);
    if (ox <= 0 || oy <= 0.02 || ox >= oy) continue;
    const side = p.x > o.x ? 1 : -1;
    p.x += side * ox;
    if (p.vx * side < 0) p.vx = rubber ? -p.vx * 0.85 : 0;
    p.wall = -side;
    p.dashing = 0;
  }
  if (p.wall && !wasWall && !wasGround) fire(c, 'wall', i);

  const feet = p.y - up * hh;
  const speed = p.vy;
  p.y += p.vy * dt;
  p.ground = false;
  p.on = -1;
  for (let n = 0; n < solids.length; n++) {
    const o = solids[n]!;
    const ox = o.w + hw - Math.abs(p.x - o.x);
    const oy = o.h + hh - Math.abs(p.y - o.y);
    if (ox <= 0.02 || oy <= 0) continue;
    let side = p.y > o.y ? 1 : -1;
    if (o.thin) {
      const edge = o.y + up * o.h;
      if (down || p.vy * up > 0 || (feet - edge) * up < -0.09) continue;
      side = up;
      p.y = edge + up * hh;
    } else {
      // A bump of the head at a corner slides past it
      if (side !== up && ox < 0.42 && p.vy * up > 0) {
        p.x += (p.x > o.x ? 1 : -1) * ox;
        continue;
      }
      p.y += side * oy;
    }
    if (p.vy * side < 0) p.vy = rubber && Math.abs(p.vy) > 6 ? -p.vy * 0.78 : 0;
    if (side === up) {
      p.ground = true;
      p.on = n;
      if (o.spring) {
        p.vy = up * 25;
        p.ground = false;
        ev.push({ t: 'spring', x: p.x, y: o.y });
      }
      if (o.floor && has.has('lava') && s.phase === 'fight' && p.safe === 0) {
        hurt(c, i, -1, 0, 0);
        p.vy = up * 20;
        p.ground = false;
      }
    }
  }
  if (p.ground && !wasGround) {
    if (p.slamming) slam(c, i, up);
    p.slamming = false;
    if (speed * up < -5) {
      ev.push({ t: 'land', p: i });
      fire(c, 'land', i);
    }
  }
}

function slam(c: Ctx, i: number, up: number) {
  const { s } = c;
  const me = s.players[i]!;
  c.ev.push({ t: 'boom', x: me.x, y: me.y - up * 0.6 });
  for (let j = 0; j < s.players.length; j++) {
    const o = s.players[j]!;
    if (j === i || !playing(o)) continue;
    const d = Math.abs(o.x - me.x);
    if (d > 3.4 || Math.abs(o.y - me.y) > 1.6) continue;
    leave(c, j);
    o.vy = upOf(s, o) * 15;
    o.vx += (o.x > me.x ? 1 : -1) * 6;
    o.stun = Math.max(o.stun, 16);
  }
  for (const b of s.balls)
    if (b.held < 0 && Math.abs(b.x - me.x) < 4 && Math.abs(b.y - me.y) < 1.6) b.vy = up * 14;
}

function shove(c: Ctx, i: number, dx: number, dy: number, size: number) {
  const { s, ev } = c;
  const p = s.players[i]!;
  p.shoveWait = 26;
  let hit = -1;
  for (let j = 0; j < s.players.length; j++) {
    const o = s.players[j]!;
    if (j === i || !playing(o) || o.safe > 0) continue;
    const ax = o.x - p.x;
    const ay = o.y - p.y;
    const d = Math.sqrt(ax * ax + ay * ay);
    if (d > 1.15 * size + 0.75 || (d > 0.2 && (ax * dx + ay * dy) / d < 0.25)) continue;
    o.vx += dx * 13 * size;
    o.vy = dy * 8 + upOf(s, o) * 5;
    o.stun = Math.max(o.stun, 11);
    leave(c, j);
    hit = j;
  }
  // A ball in front of the hands flies off, and it hurts a little less long than a throw
  for (const b of s.balls) {
    const ax = b.x - p.x;
    const ay = b.y - p.y;
    if (b.held >= 0 || ax * ax + ay * ay > 2.6 * size || ax * dx + ay * dy < 0) continue;
    b.vx = dx * 17;
    b.vy = dy * 17;
    b.live = i;
    b.heat = 50;
    b.mine = 16;
    b.bounces = 0;
  }
  ev.push({ t: 'shove', p: i, hit });
  fire(c, 'shove', i);
}

/** Players push each other apart. */
function meet(c: Ctx) {
  const { s } = c;
  for (let i = 0; i < s.players.length; i++)
    for (let j = i + 1; j < s.players.length; j++) {
      const a = s.players[i]!;
      const b = s.players[j]!;
      if (!playing(a) || !playing(b) || a.dashing || b.dashing) continue;
      const near = 0.5 * (sizeOf(c, a) + sizeOf(c, b));
      const ax = b.x - a.x;
      const ay = b.y - a.y;
      if (Math.abs(ax) > near || Math.abs(ay) > near * 1.4) continue;
      const k = (near - Math.abs(ax)) * 0.25 * (ax >= 0 ? 1 : -1);
      a.x -= k;
      b.x += k;
      if (s.phase === 'fight') {
        fire(c, 'meet', i);
        fire(c, 'meet', j);
      }
    }
}

// ---- Balls --------------------------------------------------------------------------------

function moveBall(c: Ctx, b: Ball) {
  const { s, has, solids, ev } = c;
  b.r = toward(b.r, has.has('big') ? 0.72 : 0.33, 0.02);
  if (b.mine > 0) b.mine--;
  if (b.held >= 0) {
    const p = s.players[b.held]!;
    const reach = 0.5 * sizeOf(c, p) + b.r * 0.7;
    b.x = p.x + DX[p.aim]! * reach;
    b.y = p.y + DY[p.aim]! * reach;
    b.vx = p.vx;
    b.vy = p.vy;
    return;
  }
  const arena = ARENAS[s.arena]!;
  const up = upOf(s);
  const superball = has.has('super');
  if (b.live !== -1 && --b.heat <= 0) b.live = -1;
  const fast = b.live >= 0 && b.bounces === 0;
  const g = (fast ? 9 : 27) * (has.has('moon') ? 0.4 : 1);
  const w = arena.water;
  const h = dt / 2;
  const wind = windOf(c, 6);
  for (let q = 0; q < 2; q++) {
    b.vy -= up * g * h;
    b.vx += wind * h;
    if (w && b.x > w.x0 && b.x < w.x1 && b.y < w.y) {
      b.vy += (g + 34) * h;
      b.vx -= b.vx * 2.4 * h;
      b.vy -= b.vy * 3 * h;
    }
    const low = b.y - up * b.r;
    b.x += b.vx * h;
    b.y += b.vy * h;
    for (const o of solids) {
      const ax = b.x - o.x;
      const ay = b.y - o.y;
      const cx = clamp(ax, -o.w, o.w);
      const cy = clamp(ay, -o.h, o.h);
      let nx = ax - cx;
      let ny = ay - cy;
      const d2 = nx * nx + ny * ny;
      if (d2 >= b.r * b.r) continue;
      if (o.thin) {
        const edge = o.y + up * o.h;
        if (b.vy * up > 0 || (low - edge) * up < -0.12 || Math.abs(ax) > o.w) continue;
        nx = 0;
        ny = up;
        b.y = edge + up * b.r;
      } else if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        nx /= d;
        ny /= d;
        b.x += nx * (b.r - d);
        b.y += ny * (b.r - d);
      } else if (o.w - Math.abs(ax) < o.h - Math.abs(ay)) {
        nx = ax >= 0 ? 1 : -1;
        ny = 0;
        b.x = o.x + nx * (o.w + b.r);
      } else {
        nx = 0;
        ny = ay >= 0 ? 1 : -1;
        b.y = o.y + ny * (o.h + b.r);
      }
      const v = b.vx * nx + b.vy * ny;
      if (v >= 0) continue;
      const back = superball ? 2 : o.spring && ny * up > 0 ? 2.1 : 1.66;
      b.vx -= back * v * nx;
      b.vy -= back * v * ny;
      if (v > -1.2 && !superball) {
        // It rolls out
        b.vx *= 0.985;
        if (Math.abs(b.vy) < 0.8) b.vy = 0;
      } else if (v < -3) {
        b.bounces++;
        ev.push({ t: 'bounce', x: b.x, y: b.y, v: -v, live: b.live });
        if (b.live >= 0 && b.bounces >= (superball ? 9 : 3)) b.live = -1;
      }
    }
  }
  const v2 = b.vx * b.vx + b.vy * b.vy;
  if (b.live >= 0 && v2 < 49) b.live = -1;
  if (v2 > 1600) {
    const k = 40 / Math.sqrt(v2);
    b.vx *= k;
    b.vy *= k;
  }
  if (b.y < -3 || b.y > HIGH + 7 || b.x < -4 || b.x > WIDE + 4) {
    b.x = 5 + random(s) * (WIDE - 10);
    b.y = arena.open ? HIGH + 1 : HIGH - 1;
    b.vx = b.vy = 0;
    b.live = -1;
  }
}

/** Balls against each other and against players. */
function touch(c: Ctx) {
  const { s, has, ev } = c;
  const { balls, players } = s;
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]!;
    if (a.held >= 0) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j]!;
      if (b.held >= 0) continue;
      let nx = b.x - a.x;
      let ny = b.y - a.y;
      const r = a.r + b.r;
      const d2 = nx * nx + ny * ny;
      if (d2 >= r * r || d2 < 1e-9) continue;
      const d = Math.sqrt(d2);
      nx /= d;
      ny /= d;
      const m = (r - d) / 2;
      a.x -= nx * m;
      a.y -= ny * m;
      b.x += nx * m;
      b.y += ny * m;
      const v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (v >= 0) continue;
      const k = 0.9 * v;
      a.vx += k * nx;
      a.vy += k * ny;
      b.vx -= k * nx;
      b.vy -= k * ny;
    }
  }
  for (const b of balls) {
    for (let i = 0; i < players.length && b.held < 0; i++) {
      const p = players[i]!;
      if (!playing(p)) continue;
      const size = sizeOf(c, p);
      const reach = b.r + 0.6 * size;
      let nx = p.x - b.x;
      let ny = p.y - b.y;
      const d2 = nx * nx + ny * ny;
      const danger = b.live !== -1 && b.live !== i && s.phase === 'fight';
      const mine = heldBy(s, i);
      if (has.has('magnet') && !mine && !danger && d2 < 30 && d2 > 0.01 && b.mine === 0) {
        const d = Math.sqrt(d2);
        b.vx += (nx / d) * 0.6;
        b.vy += (ny / d) * 0.9;
      }
      if (danger && p.catching > 0 && d2 < (reach + 0.6) * (reach + 0.6)) {
        const from = b.live;
        p.catching = 0;
        p.catchWait = 0;
        p.catches++;
        b.live = -1;
        if (mine) {
          b.vx *= -0.6;
          b.vy *= -0.6;
        } else {
          b.held = i;
          p.empty = 0;
        }
        ev.push({ t: 'catch', p: i, from });
        if (from >= 0) hurt(c, from, i, 0, 0);
        fire(c, 'catch', i);
        continue;
      }
      if (d2 > reach * reach) continue;
      if (danger) {
        if (p.safe > 0 || p.dashing > 0) continue;
        const d = Math.sqrt(d2) || 1;
        nx /= d;
        ny /= d;
        const by = b.live;
        b.live = -1;
        const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        hurt(c, i, by, b.vx / v, b.vy / v);
        b.vx = -nx * 7;
        b.vy = -ny * 5 + 4;
        b.mine = 0;
      } else if (!mine && p.frozen === 0 && p.stun === 0 && !(b.mine > 0 && b.live === i)) {
        b.held = i;
        b.live = -1;
        ev.push({ t: 'pick', p: i });
        fire(c, 'pick', i);
      }
    }
  }
}

// ---- Bombs, bananas, trampolines ----------------------------------------------------------

function things(c: Ctx) {
  const { s, ev } = c;
  const up = upOf(s);
  for (const t of s.things) {
    t.time--;
    t.vy -= up * 30 * dt;
    const low = t.y;
    t.y += t.vy * dt;
    for (const o of c.solids) {
      const edge = o.y + up * o.h;
      if (Math.abs(t.x - o.x) > o.w || (low - edge) * up < -0.1 || (t.y - edge) * up > 0) continue;
      t.y = edge;
      t.vy = 0;
    }
    if (t.kind === BOMB) {
      if (t.time === 0) blast(c, t.x, t.y + up * 0.4, t.by, 2.7, -1);
      continue;
    }
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i]!;
      if (!playing(p) || t.time <= 0 || (i === t.by && t.time > (t.kind === SPRING ? 465 : 560)))
        continue;
      const u = upOf(s, p);
      const hh = 0.72 * sizeOf(c, p);
      if (Math.abs(p.x - t.x) > 0.8 || Math.abs(p.y - u * hh - t.y) > 0.4) continue;
      if (t.kind === SPRING && p.vy * u <= 0) {
        p.vy = u * 23;
        p.ground = false;
        ev.push({ t: 'spring', x: t.x, y: t.y });
      } else if (t.kind === BANANA && p.stun === 0) {
        p.stun = 26;
        p.vx = (p.vx === 0 ? p.face : p.vx > 0 ? 1 : -1) * 13;
        p.vy = u * 5;
        leave(c, i);
        t.time = 0;
      }
    }
  }
  s.things = s.things.filter((t) => t.time > 0 && t.y > -3 && t.y < HIGH + 3);
}

// ---- The course of a match ----------------------------------------------------------------

function go(c: Ctx, phase: State['phase']) {
  c.s.phase = phase;
  c.s.clock = 0;
  c.ev.push({ t: 'phase', phase });
}

function flow(c: Ctx, inputs: ArrayLike<Input>) {
  const { s, ev } = c;
  // Whoever is out first writes while the others still play
  if (s.writer >= 0 && s.hand && !s.pick && s.phase !== 'end') {
    const pick = pickOf(inputs[s.writer] ?? 0);
    const choice = pick ? read(pick, s.hand) : null;
    if (choice && !('tear' in choice && choice.tear >= s.rules.length)) s.pick = pick;
  }
  if (s.phase === 'ready') {
    if (s.clock >= READY) go(c, 'fight');
  } else if (s.phase === 'fight') {
    if (s.clock % 240 === 0)
      for (let i = 0; i < s.players.length; i++) if (playing(s.players[i]!)) fire(c, 'clock', i);
    if (s.clock === FIGHT) ev.push({ t: 'overtime' });
    if (s.clock > FIGHT && s.clock % 45 === 0)
      s.balls.push(dropAt(s, 2 + random(s) * (WIDE - 4), -2));
    if (s.balls.length > 26) s.balls.splice(s.balls.findIndex((b) => b.held < 0) >>> 0, 1);
    const alive = s.players.filter((p) => p.outAt === 0);
    if (s.clock >= FIGHT + OVERTIME && alive.length > 1) {
      // Time is up: the one with the fewest hearts goes
      const least = Math.min(...alive.map((p) => p.hearts));
      const weak = s.players.findIndex((p) => p.outAt === 0 && p.hearts === least);
      s.players[weak]!.hearts = 1;
      s.players[weak]!.safe = 0;
      hurt(c, weak, -1, 0, 0);
    }
    const left = s.players.findIndex((p) => p.outAt === 0);
    if (s.players.filter((p) => p.outAt === 0).length > 1) return;
    s.winner = left;
    if (left >= 0) s.players[left]!.points++;
    go(c, left >= 0 && s.players[left]!.points >= s.goal ? 'end' : 'rule');
  } else if (s.phase === 'rule') {
    if (!s.pick && s.clock >= WRITE) s.pick = 1 + Math.floor(random(s) * 9);
    if (!s.pick || s.clock < 100) return;
    const choice = read(s.pick, s.hand!)!;
    if ('tear' in choice) s.rules.splice(choice.tear, 1);
    else {
      s.rules.push({ ...choice, by: s.writer, round: s.round });
      if (s.rules.length > WALL) s.rules.shift();
    }
    ev.push({ t: 'wrote', p: s.writer, tear: 'tear' in choice });
    newRound(s, ev);
  }
}

/** A ball that falls from the ceiling. */
export const dropAt = (s: State, x: number, live: number): Ball => ({
  x: clamp(x, 0.6, WIDE - 0.6),
  y: ARENAS[s.arena]!.open ? HIGH + 0.8 : HIGH - 0.8,
  vx: 0,
  vy: -13,
  r: 0.33,
  held: -1,
  live,
  heat: 100,
  mine: 0,
  bounces: 0,
});

export { deal };
