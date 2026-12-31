// A page for looking at the picture without a menu: computer players, any arena, any second.
import type { Quality } from '@loser/render';
import { Bot, copy, create, type State, step } from '@loser/sim';
import { Ink } from './ink.ts';
import { Scene } from './scene.ts';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas')!;
const n = (k: string, d: number) => Number(q.get(k) ?? d);
await Ink.fonts();
const t0 = performance.now();
const scene = new Scene(canvas, (q.get('q') as Quality) ?? 'high');
await scene.stage.ready();
const crew = n('crew', 4);
let s: State = create({
  seed: n('seed', 3),
  arena: n('arena', 0),
  skills: Array.from({ length: crew }, (_, i) => i % 5),
});
let was = copy(s);
const bots = s.players.map((_, i) => new Bot(n('seed', 3) + i * 7, 1));
const fits = s.players.map((_, i) => ({
  body: (i + n('body', 0)) % 10,
  hat: (i + n('hat', 1)) % 7,
}));
const tick = () => {
  was = copy(s);
  scene.events(
    step(
      s,
      bots.map((b, i) => b.think(s, i)),
    ),
    s,
  );
};
const size = () => {
  const k = n('scale', devicePixelRatio);
  scene.stage.resize(Math.round(innerWidth * k), Math.round(innerHeight * k));
};
size();
addEventListener('resize', size);
const to = (ticks: number) => {
  while (s.tick < ticks) {
    tick();
    if (s.tick % 2 === 0) scene.draw(s, was, 1, 1 / 30, fits);
  }
};
to(n('at', 0));
let last = performance.now();
let rest = 0;
let frames = 0;
Object.assign(window, {
  look: {
    ready: true,
    load: performance.now() - t0,
    state: () => s,
    frames: () => frames,
    to,
    set: (v: State) => {
      s = v;
    },
  },
});
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!q.has('still')) {
    rest += dt * 60;
    while (rest >= 1) {
      tick();
      rest--;
    }
    scene.draw(s, was, rest, dt, fits);
    frames++;
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// "?show": all bodies and hats next to each other
if (q.has('show')) {
  const { Shapes } = await import('@loser/render');
  const { Hero } = await import('./hero.ts');
  const { airOf, VIEWS } = await import('./arenas.ts');
  const { PLAYER } = await import('./pen.ts');
  const { HATS } = await import('@loser/sim');
  const wall = new Shapes(4000);
  VIEWS[0]!.wall(wall);
  scene.stage.wall(wall);
  const parts = new Shapes(4000);
  const heroes = Array.from({ length: 10 }, () => new Hero());
  for (let f = 0; f < 40; f++) {
    parts.clear();
    VIEWS[0]!.lamps(parts, 1, 0);
    heroes.forEach((h, i) => {
      const run = i % 5 === 1;
      const air = i % 5 === 2;
      const [x, y] = [3 + (i % 5) * 5.5, i < 5 ? 9.2 : 3.4];
      const face = i % 5 > 2 ? -1 : 1;
      const mad = i % 5 === 3;
      h.draw(
        parts,
        {
          x,
          y,
          vx: run ? 7 : 0,
          vy: air ? 6 : 0,
          up: 1,
          face,
          ax: face * 0.94,
          ay: 0.34,
          ground: !air,
          wall: 0,
          size: 3.2,
          charge: mad ? 1 : 0,
          catching: i === 4,
          stun: i === 9,
          frozen: i === 5,
          dash: false,
          safe: 0,
          alpha: 1,
          body: i + 1,
          hat: HATS[i % 7]!.id,
          color: PLAYER[i % 4]!,
        },
        1 / 60,
      );
    });
    scene.stage.draw(parts, airOf(0), f / 60);
  }
}
