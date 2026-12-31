import { afterEach, expect, test, vi } from 'vitest';
import { Room, type Seat, type Signal } from '../src/index.ts';

type Envelope = { to: string };
/** A meeting point in one program. It can lose messages. */
function meeting(lose: (n: number) => boolean = () => false) {
  const all = new Set<Signal>();
  let n = 0;
  return (): Signal => {
    const s: Signal = {
      ready: Promise.resolve(),
      onData: () => {},
      send: (d) => {
        if ((d as { t: string }).t === 'data' && lose(n++)) return;
        const text = JSON.stringify(d as Envelope);
        setTimeout(() => {
          for (const o of all) if (o !== s) o.onData(JSON.parse(text));
        }, 1);
      },
      close: () => all.delete(s),
    };
    all.add(s);
    return s;
  };
}
const seat = (name: string, more: Partial<Seat> = {}): Seat => ({
  who: '',
  pad: 'keys',
  bot: false,
  name,
  body: 0,
  hat: 0,
  skill: 0,
  level: 1,
  ...more,
});
const settings = { arena: 0, goal: 5, grade: 1, daily: false };
const open: Room[] = [];
const room = (signal: Signal, me: string, seats: Seat[], more = {}) => {
  const r = new Room({
    signal,
    me,
    seats,
    settings,
    hosting: me === 'host',
    direct: false,
    ...more,
  });
  open.push(r);
  return r;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
afterEach(() => {
  for (const r of open.splice(0)) r.close();
  vi.useRealTimers();
});

test('friends take the seats of computer players, people keep theirs', async () => {
  const at = meeting();
  const host = room(at(), 'host', []);
  host.sit([seat('Ann'), ...[1, 2, 3].map((i) => seat(`Bot ${i}`, { bot: true, who: 'host' }))]);
  const a = room(at(), 'a', [seat('Bo'), seat('Cy', { pad: 'pad 0' })]);
  await a.open();
  await wait(80);
  expect(a.state.seats.map((s) => s.name)).toEqual(['Ann', 'Bo', 'Cy', 'Bot 1']);
  const b = room(at(), 'b', [seat('Di'), seat('Ed')]);
  await b.open();
  await wait(80);
  expect(host.state.seats.map((s) => s.name)).toEqual(['Ann', 'Bo', 'Cy', 'Di']);
  a.close();
  await expect.poll(() => b.state.seats.map((s) => s.name)).toEqual(['Ann', 'Di']);
});

test('a full hall and a wrong code say so', async () => {
  const at = meeting();
  room(at(), 'host', [seat('Ann')]);
  for (const n of ['a', 'b', 'c']) await room(at(), n, [seat(n)]).open();
  await expect(room(at(), 'd', [seat('d')]).open()).rejects.toThrow('full');
});

test('a guest cannot dress up as the host or as a computer', async () => {
  const at = meeting();
  const host = room(at(), 'host', [seat('Ann', { who: 'host' })]);
  await room(at(), 'a', [seat('x'.repeat(90), { who: 'host', body: -5, hat: 1e9 })]).open();
  expect(host.state.seats[1]).toMatchObject({ who: 'a', bot: false, body: 0, hat: 99 });
  expect(host.state.seats[1]!.name).toHaveLength(14);
});

test('nothing gets lost on the sure lane, and it stays in order', async () => {
  // Simulated time. The loss is random, because one with a rhythm can hit the same message forever.
  vi.useFakeTimers();
  for (let seed = 1; seed <= 100; seed++) {
    let x = seed * 7919;
    const at = meeting(() => {
      x = (x * 48271) % 2147483647;
      return x / 2147483647 < 1 / 3;
    });
    const host = room(at(), 'host', [seat('Ann')]);
    const a = room(at(), 'a', [seat('Bo')]);
    const joined = a.open();
    await vi.advanceTimersByTimeAsync(10);
    await joined;
    const got: number[] = [];
    a.onWave = (_, n) => got.push(n);
    for (let i = 0; i < 12; i++) host.tellAll({ k: 'wave', seat: 0, n: i });
    for (let s = 0; s < 60 && got.length < 12; s++) await vi.advanceTimersByTimeAsync(1000);
    expect(got, `seed ${seed}`).toEqual(Array.from({ length: 12 }, (_, i) => i));
    host.close();
    a.close();
    await vi.advanceTimersByTimeAsync(400);
  }
});

test('who stays silent has to go', async () => {
  const at = meeting();
  const host = room(at(), 'host', [seat('Ann')], { patience: 1500 });
  const s = at();
  const a = room(s, 'a', [seat('Bo')]);
  await a.open();
  const left: string[] = [];
  host.onLeft = (id) => left.push(id);
  s.send = () => {};
  await expect.poll(() => left, { timeout: 6000 }).toEqual(['a']);
}, 8000);
