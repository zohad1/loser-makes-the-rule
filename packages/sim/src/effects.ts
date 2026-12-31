import { DX, DY } from './math.ts';
import { deal } from './round.ts';
import { THENS, type Then, WHENS, type When } from './rules.ts';
import { BANANA, BOMB, HEARTS, type Player, random, SKILLS, SPRING, type State } from './state.ts';
import { type Ctx, dropAt, heldBy, playing, sizeOf, upOf } from './step.ts';

const whenIndex = Object.fromEntries(WHENS.map((w, i) => [w.id, i])) as Record<When, number>;

/** Something happened to player `i`. Every rule on the wall that waits for it goes off. */
export function fire(c: Ctx, when: When, i: number) {
  const { s } = c;
  if (s.phase !== 'fight' || c.depth >= 3) return;
  const w = whenIndex[when];
  for (let n = 0; n < s.rules.length; n++) {
    const r = s.rules[n]!;
    const waits = s.waits[n];
    if (r.when !== w || !waits || waits[i]! > 0) continue;
    waits[i] = when === 'meet' || when === 'wall' ? 60 : 30;
    c.ev.push({ t: 'rule', n, p: i });
    c.depth++;
    then(c, THENS[r.what]!.id, i);
    c.depth--;
  }
}

/** Who has the most points. With equal points, who has the most hearts. */
export function leader(s: State) {
  let best = -1;
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i]!;
    const b = s.players[best];
    if (!playing(p)) continue;
    if (!b || p.points > b.points || (p.points === b.points && p.hearts > b.hearts)) best = i;
  }
  return best;
}

const launch = (s: State, p: Player) => {
  p.vy = upOf(s, p) * 21;
  p.ground = false;
};

function then(c: Ctx, id: Then, i: number) {
  const { s } = c;
  const p = s.players[i]!;
  const others = s.players.filter((o, j) => j !== i && playing(o));
  const place = (kind: number, time: number) => {
    if (s.things.length >= 14) s.things.shift();
    s.things.push({ kind, x: p.x, y: p.y, vy: 0, by: i, time });
  };
  const freeze = (o?: Player) => {
    if (o && o.frozen === 0 && o.safe < 60) o.frozen = 45;
  };
  switch (id) {
    case 'launch':
      return launch(s, p);
    case 'giant':
      p.giant = 300;
      return;
    case 'tiny':
      p.tiny = 300;
      return;
    case 'freeze':
      return freeze(p);
    case 'flip':
      p.flip = 150;
      p.ground = false;
      return;
    case 'ghost':
      p.ghost = 240;
      return;
    case 'quick':
      p.quick = 240;
      return;
    case 'heavy':
      p.heavy = 240;
      return;
    case 'drop':
      s.balls.push(dropAt(s, p.x, -2));
      return;
    case 'swap': {
      const o = others[Math.floor(random(s) * others.length)];
      if (!o) return;
      [p.x, o.x] = [o.x, p.x];
      [p.y, o.y] = [o.y, p.y];
      p.on = o.on = -1;
      p.safe = Math.max(p.safe, 14);
      o.safe = Math.max(o.safe, 14);
      return;
    }
    case 'bomb':
      return place(BOMB, 85);
    case 'banana':
      return place(BANANA, 600);
    case 'spring':
      return place(SPRING, 480);
    case 'fumble':
      return leave(c, i);
    case 'heal':
      if (!c.has.has('glass')) p.hearts = Math.min(HEARTS, p.hearts + 1);
      return;
    case 'freezeAll':
      for (const o of others) freeze(o);
      return;
    case 'launchAll':
      for (const o of others) launch(s, o);
      return;
    case 'leaderBall': {
      const l = s.players[leader(s)];
      if (l) s.balls.push(dropAt(s, l.x, -2));
      return;
    }
    case 'leaderFreeze':
      return freeze(s.players[leader(s)]);
    case 'dark':
      s.dark = 240;
      return;
    case 'hop':
      for (const b of s.balls) if (b.held < 0) b.vy = upOf(s) * 15;
      return;
    case 'gust':
      s.gust = random(s) < 0.5 ? -50 : 50;
      return;
    case 'more':
      s.balls.push(dropAt(s, 2 + random(s) * 24, -1));
      return;
    case 'turn':
      s.turn = 170;
      return;
    case 'blast':
      return blast(c, p.x, p.y, i, 2.3, i);
    case 'live':
      for (const b of s.balls)
        if (b.held < 0) {
          b.live = -2;
          b.heat = 90;
        }
      return;
  }
}

/** The ball falls out of the hands. */
export function leave(c: Ctx, i: number) {
  const ball = heldBy(c.s, i);
  c.s.players[i]!.charge = 0;
  if (!ball) return;
  ball.held = -1;
  ball.live = -1;
  ball.mine = 20;
  ball.vx = c.s.players[i]!.vx * 0.5;
  ball.vy = upOf(c.s) * 8;
}

export function blast(c: Ctx, x: number, y: number, by: number, r: number, spare: number) {
  const { s } = c;
  c.ev.push({ t: 'boom', x, y });
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i]!;
    if (!playing(p)) continue;
    const ax = p.x - x;
    const ay = p.y - y;
    const d = Math.sqrt(ax * ax + ay * ay);
    if (d > r + 0.4 * sizeOf(c, p)) continue;
    if (i === spare) p.vy = upOf(s, p) * 12;
    else hurt(c, i, by === i ? -1 : by, d > 0.01 ? ax / d : 0, d > 0.01 ? ay / d : 1);
  }
  for (const b of s.balls) {
    const ax = b.x - x;
    const ay = b.y - y;
    const d = Math.sqrt(ax * ax + ay * ay);
    if (b.held >= 0 || d > r * 1.5 || d < 0.01) continue;
    b.vx += (ax / d) * 16;
    b.vy += (ay / d) * 16;
  }
}

/** One heart less. `by` is the player who did it, or -1. */
export function hurt(c: Ctx, i: number, by: number, nx: number, ny: number) {
  const { s, ev } = c;
  const p = s.players[i]!;
  if (s.phase !== 'fight' || p.safe > 0 || !playing(p)) return;
  p.hearts--;
  p.stun = 14;
  p.safe = 56;
  p.dashing = 0;
  p.frozen = 0;
  p.vx += nx * 12;
  p.vy = ny * 7 + upOf(s, p) * 6;
  leave(c, i);
  const o = s.players[by];
  if (o && by !== i) o.hits++;
  s.hold = 4;
  if (p.hearts > 0) {
    ev.push({ t: 'hurt', p: i, by, x: p.x, y: p.y });
    fire(c, 'hurt', i);
    return;
  }
  p.outAt = ++s.outs;
  s.hold = 9;
  if (s.writer < 0) {
    s.writer = i;
    s.hand = deal(s);
  }
  ev.push({ t: 'out', p: i, by, x: p.x, y: p.y });
  fire(c, 'out', i);
}

/** Out of the arena. That costs a heart, and then you come back from above. */
export function fall(c: Ctx, i: number) {
  const p = c.s.players[i]!;
  p.safe = 0;
  hurt(c, i, -1, 0, 0);
  if (p.outAt === 0) p.back = 45;
}

/** The ability on its own key. */
export function act(c: Ctx, i: number, want: number) {
  const { s, ev } = c;
  const p = s.players[i]!;
  const up = upOf(s, p);
  const id = SKILLS[p.skill]!;
  ev.push({ t: 'skill', p: i });
  if (id === 'dash') {
    p.dashing = 9;
    p.vx = (want || p.face) * 25;
    p.vy = 0;
    p.skillWait = 80;
  } else if (id === 'hop') {
    p.vy = up * 17;
    p.rising = true;
    p.ground = false;
    p.skillWait = 60;
  } else if (id === 'magnet') {
    let best = 100;
    let ball: State['balls'][number] | undefined;
    for (const b of s.balls) {
      const d = (b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y);
      if (b.held < 0 && (b.live === -1 || b.live === i) && d < best) {
        best = d;
        ball = b;
      }
    }
    if (ball) {
      const d = Math.sqrt(best) || 1;
      ball.vx = ((p.x - ball.x) / d) * 24;
      ball.vy = ((p.y - ball.y) / d) * 24 + up * 2;
      ball.mine = 0;
    }
    p.skillWait = ball ? 140 : 20;
  } else if (id === 'slam') {
    p.vy = -up * 32;
    p.vx *= 0.3;
    p.slamming = !p.ground;
    p.skillWait = p.slamming ? 110 : 10;
  } else {
    p.ghost = 100;
    p.safe = Math.max(p.safe, 26);
    p.skillWait = 260;
  }
}

/** For bots and the picture: where a throw with this aim goes. */
export const aimLine = (p: Player) => [DX[p.aim]!, DY[p.aim]!] as const;
