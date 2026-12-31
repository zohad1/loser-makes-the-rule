import { Bot, type Event, hash } from '@loser/sim';
import { type Packet, Session, type SessionOptions, type Snapshot } from '../src/session.ts';

export interface Net {
  /** There and back, in milliseconds. */
  rtt: number;
  jitter?: number;
  loss?: number;
  delay?: number;
  every?: number;
  guests?: number;
  seconds: number;
  seed?: number;
  arena?: number;
  /** Frames of the first guest stop between these milliseconds, as in a hidden tab. */
  asleep?: [from: number, to: number];
  each?: (sessions: Broken[], clock: number) => void;
}
/** A session that a test can spoil. */
class Broken extends Session {
  spoil() {
    for (const s of this.kept()) s.rng ^= 77;
  }
}
/** Several browsers in one program, with an invented network and an invented clock. */
export function line(o: Net) {
  let clock = 0;
  let dice = 7;
  const random = () => {
    dice = (dice * 16807) % 2147483647;
    return dice / 2147483647;
  };
  const mail: { at: number; to: string; from: string; p?: Packet; s?: Snapshot }[] = [];
  const count = { packets: 0, bytes: 0, lost: 0, apart: 0, snapshots: 0 };
  const way = () => o.rtt / 2 + random() * (o.jitter ?? 0);
  const guests = Array.from({ length: o.guests ?? 1 }, (_, i) => `g${i}`);
  const all = ['host', ...guests];
  const owners = [0, 1, 2, 3].map((i) => all[i] ?? 'host');
  const seed = o.seed ?? 5;
  const base = {
    setup: { seed, arena: o.arena ?? 0, skills: [0, 1, 2, 3], goal: 50 },
    host: 'host',
    owners,
    now: () => clock,
    ...(o.delay === undefined ? {} : { delay: o.delay }),
    ...(o.every ? { every: o.every } : {}),
  } satisfies Partial<SessionOptions>;
  const seen: Record<string, Event[]> = {};
  const sessions = all.map((me) => {
    seen[me] = [];
    const s = new Broken({
      ...base,
      me,
      guests: me === 'host' ? guests : [],
      send: (to, p) => {
        count.packets++;
        count.bytes += JSON.stringify(p).length;
        if (random() < (o.loss ?? 0)) count.lost++;
        else mail.push({ at: clock + way(), to, from: me, p: structuredClone(p) });
      },
    });
    s.onSnapshot = (to, snap) => {
      count.snapshots++;
      mail.push({ at: clock + way() + o.rtt, to, from: me, s: structuredClone(snap) });
    };
    s.onApart = () => {
      count.apart++;
      sessions[0]!.join(me);
    };
    return s;
  });
  const bots = owners.map((_, i) => new Bot(seed * 13 + i, 1));
  const slides: number[] = [];
  const frame = all.map((_, i) => 16.67 + i * 0.4);
  const next = all.map((_, i) => i * 5);
  while (clock < o.seconds * 1000) {
    clock++;
    o.each?.(sessions, clock);
    for (let i = mail.length - 1; i >= 0; i--) {
      if (mail[i]!.at > clock) continue;
      const m = mail.splice(i, 1)[0]!;
      const s = sessions[all.indexOf(m.to)]!;
      if (m.p) s.receive(m.from, m.p);
      else if (m.s) s.load(m.s);
    }
    sessions.forEach((s, i) => {
      if (clock < next[i]!) return;
      if (i === 1 && o.asleep && clock > o.asleep[0] && clock < o.asleep[1]) return;
      const ms = Math.min(clock - next[i]! + frame[i]!, 250);
      next[i] = clock + frame[i]!;
      const was = s.slide.map((v) => Math.hypot(v.x, v.y));
      seen[all[i]!]!.push(...s.update(ms, (seat, state) => bots[seat]!.think(state, seat)));
      s.slide.forEach((v, k) => {
        const d = Math.hypot(v.x, v.y) - was[k]!;
        if (d > 0.02) slides.push(d);
      });
    });
  }
  const sure = Math.min(...sessions.map((s) => s.sure));
  return { sessions, count, slides: slides.sort((a, b) => a - b), sure, seen, hash };
}
