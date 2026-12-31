import {
  copy,
  create,
  type Event,
  hash,
  type Input,
  type Setup,
  type State,
  step,
} from '@loser/sim';

/** Values and how often they repeat: [value, count, value, count, ...]. */
type Runs = number[];
export interface FromHost {
  /** The tick at which the host is. */
  t: number;
  /** For every seat: the first tick, then the inputs. */
  s: number[];
  i: Runs[];
  /** The hash of a tick that cannot change any more. */
  h?: [tick: number, hash: number];
  /** The clock of the guest, given back, and how long the host kept it. */
  e?: [clock: number, kept: number];
}
export interface FromGuest {
  c: number;
  /** Up to which tick the inputs of every seat have arrived. */
  got: number[];
  s: number[];
  i: Runs[];
}
export interface Snapshot {
  tick: number;
  state: State;
}
export type Packet = FromHost | FromGuest;

/** So many ticks can be calculated again. The host never waits longer for an input than this. */
export const BACK = 30;
/** A guest stops when it is so far ahead of what the host has confirmed. */
const LEAD = 90;
const KEPT = 128;
const MOST = 240;
/** The choice of a rule is never guessed. */
const guess = (i: Input) => i & 0x3fff;
/** Shown only when no late input can take them back. */
const SURE = new Set<Event['t']>(['out', 'wrote', 'phase', 'overtime']);

export interface SessionOptions {
  setup: Setup;
  me: string;
  host: string;
  /** Who presses the buttons, for every seat. Computer players belong to the host. */
  owners: string[];
  /** Ticks between a button and its effect. It hides a part of the way to the others. */
  delay?: number;
  send?: (to: string, p: Packet) => void;
  /** Everybody else who gets the inputs, only at the host. */
  guests?: string[];
  /** Packets go out every so many ticks. */
  every?: number;
  now?: () => number;
}
interface Guest {
  got: number[];
  clock: number;
  heard: number;
}

/**
 * Every browser calculates the whole match. Only buttons travel, and the host decides which
 * ones count. What has not arrived is guessed, and a wrong guess is calculated again.
 */
export class Session {
  readonly setup: Setup;
  readonly me: string;
  readonly host: string;
  readonly owners: string[];
  delay: number;
  state: State;
  /** One tick earlier, so that the picture can slide between the two. */
  before: State;
  /** How far the picture is off after a correction, for every player. It fades away. */
  readonly slide: { x: number; y: number }[];
  onSnapshot: (to: string, s: Snapshot) => void = () => {};
  /** This browser has calculated something else than the host. */
  onApart: (tick: number) => void = () => {};
  /** For the notes: how much was calculated again, and how long the way is. */
  readonly stats = { back: 0, deepest: 0, again: 0, rtt: 0, closed: 0, stalls: 0 };

  readonly #o: SessionOptions;
  readonly #now: () => number;
  /** Inputs that count, for every seat and tick. */
  readonly #real: Input[][];
  /** What this browser pressed, before the host has confirmed it. */
  readonly #mine: Input[][];
  readonly #used: Input[][];
  readonly #have: number[];
  readonly #guests = new Map<string, Guest>();
  readonly #states = new Map<number, State>();
  readonly #events = new Map<number, Event[]>();
  readonly #shown = new Map<string, number>();
  #hashes = new Map<number, number>();
  #hashed = 0;
  #checks = new Map<number, number>();
  #told = 0;
  #dirty = Number.POSITIVE_INFINITY;
  #rest = 0;
  #speed = 1;
  #off = 0;
  #asked = Number.NEGATIVE_INFINITY;

  constructor(o: SessionOptions) {
    this.#o = o;
    this.setup = o.setup;
    this.me = o.me;
    this.host = o.host;
    this.owners = [...o.owners];
    this.#now = o.now ?? (() => performance.now());
    this.state = create(o.setup);
    this.before = copy(this.state);
    const seats = o.owners.length;
    const each = <T>(f: () => T) => Array.from({ length: seats }, f);
    this.#real = each(() => [0]);
    this.#mine = each(() => []);
    this.#used = each(() => [0]);
    this.#have = each(() => 0);
    this.slide = each(() => ({ x: 0, y: 0 }));
    this.#states.set(0, copy(this.state));
    for (const id of o.guests ?? [])
      this.#guests.set(id, { got: each(() => 0), clock: 0, heard: this.#now() });
    this.delay = o.delay ?? (this.alone ? 0 : 2);
  }

  get hosting() {
    return this.me === this.host;
  }
  get alone() {
    return this.hosting && this.#guests.size === 0;
  }
  get tick() {
    return this.state.tick;
  }
  /** Everything up to this tick is certain. */
  get sure() {
    return Math.min(this.tick, ...this.#have);
  }
  mine(seat: number) {
    return this.owners[seat] === this.me;
  }
  /** Every button of the match, for watching it again. */
  record() {
    return { setup: this.setup, inputs: this.#real.map((r) => pack(r, 1, this.sure)) };
  }

  /** The time goes on. `press` is asked once per tick and seat of this browser. */
  update(ms: number, press: (seat: number, s: State) => Input): Event[] {
    const out: Event[] = [];
    this.#rest += (Math.min(ms, 250) * 60 * this.#speed) / 1000;
    // Far behind, for example after the page was hidden: hurry
    let jump = this.#off > 20 ? Math.min(12, Math.floor(this.#off / 4)) : 0;
    this.#fix(out);
    while (this.#rest >= 1 || jump > 0) {
      if (jump > 0) {
        jump--;
        this.#off--;
      } else this.#rest--;
      if (!this.hosting && this.tick - Math.min(...this.#have) >= LEAD) {
        this.stats.stalls++;
        this.#rest = 0;
        break;
      }
      this.#press(press);
      this.#step(this.tick + 1, out, true);
      if (!this.alone && this.tick % (this.#o.every ?? 1) === 0) this.#send();
    }
    this.#tell(out);
    const fade = Math.exp(-ms / 70);
    for (const s of this.slide) {
      s.x *= fade;
      s.y *= fade;
    }
    return out;
  }
  /** How far the time is between `before` and `state`. */
  get part() {
    return Math.min(1, this.#rest);
  }

  /** The hash of a tick that is certain, if it is still there. */
  certain(tick: number) {
    const s = tick <= this.sure ? this.#states.get(tick) : undefined;
    return s && hash(s);
  }
  protected *kept() {
    yield this.state;
    yield* this.#states.values();
  }

  // ---- Inputs -----------------------------------------------------------------------------

  #press(press: (seat: number, s: State) => Input) {
    for (let i = 0; i < this.owners.length; i++) {
      if (!this.mine(i)) continue;
      const v = press(i, this.state);
      const list = this.hosting ? this.#real[i]! : this.#mine[i]!;
      const to = this.tick + 1 + this.delay;
      const from = this.hosting ? this.#have[i]! + 1 : to;
      if (!this.hosting) {
        // After a jump in time there is a gap
        for (let t = list.length; t < to; t++) list[t] = list[t - 1] ?? 0;
        list[to] = v;
        continue;
      }
      for (let t = from; t <= to; t++) list[t] = v;
      this.#have[i] = Math.max(this.#have[i]!, to);
    }
    if (!this.hosting) return;
    // Whoever is too late does not hold up the others
    const last = this.tick + 1 - BACK;
    for (let i = 0; i < this.owners.length; i++)
      while (this.#have[i]! < last) {
        const t = ++this.#have[i]!;
        this.#set(i, t, guess(this.#real[i]![t - 1] ?? 0));
        this.stats.closed++;
      }
  }
  #set(seat: number, t: number, v: Input) {
    this.#real[seat]![t] = v;
    if (t <= this.tick && this.#used[seat]![t] !== v) this.#dirty = Math.min(this.#dirty, t);
  }
  #input(seat: number, t: number): Input {
    const have = this.#have[seat]!;
    if (t <= have) return this.#real[seat]![t] ?? 0;
    if (this.mine(seat) && !this.hosting) return this.#mine[seat]![t] ?? 0;
    return guess(this.#real[seat]![have] ?? 0);
  }

  // ---- Time -------------------------------------------------------------------------------

  #step(t: number, out: Event[], fresh: boolean) {
    this.before = this.#states.get(t - 1) ?? copy(this.state);
    const inputs = this.owners.map((_, i) => {
      const v = this.#input(i, t);
      this.#used[i]![t] = v;
      return v;
    });
    const events = step(this.state, inputs);
    this.#states.set(t, copy(this.state));
    this.#states.delete(t - KEPT);
    this.#events.set(t, events);
    this.#events.delete(t - KEPT);
    for (const e of events) {
      if (SURE.has(e.t)) continue;
      if (!('p' in e)) {
        if (fresh) out.push(e);
        continue;
      }
      // The same thing, some ticks earlier or later than guessed, is not a second one
      const key = `${e.t}${e.p}${'n' in e ? e.n : ''}`;
      const at = this.#shown.get(key);
      if (!fresh && at !== undefined && at >= t - 10) continue;
      this.#shown.set(key, t);
      out.push(e);
    }
  }
  /** Goes back to the first wrong guess and calculates from there. */
  #fix(out: Event[]) {
    const from = this.#dirty;
    this.#dirty = Number.POSITIVE_INFINITY;
    const now = this.tick;
    if (from > now) return;
    const base = this.#states.get(from - 1);
    if (!base) {
      this.#apart(from);
      return;
    }
    const old = this.state;
    this.state = copy(base);
    for (let t = from; t <= now; t++) this.#step(t, out, false);
    this.stats.back++;
    this.stats.again += now - from + 1;
    this.stats.deepest = Math.max(this.stats.deepest, now - from + 1);
    this.state.players.forEach((p, i) => {
      const [dx, dy] = [old.players[i]!.x - p.x, old.players[i]!.y - p.y];
      const s = this.slide[i]!;
      if (Math.abs(dx) + Math.abs(dy) > 4) s.x = s.y = 0;
      else {
        s.x += dx;
        s.y += dy;
      }
    });
  }
  #tell(out: Event[]) {
    const sure = this.#dirty <= this.sure ? this.#dirty - 1 : this.sure;
    while (this.#told < sure) {
      const t = ++this.#told;
      for (const e of this.#events.get(t) ?? []) if (SURE.has(e.t)) out.push(e);
      if (this.alone || t % 60) continue;
      const h = hash(this.#states.get(t)!);
      this.#hashes.set(t, h);
      this.#hashes.delete(t - 600);
      this.#hashed = t;
      this.#compare(t);
    }
  }
  /** Asks for the whole state, and waits for it before asking again. */
  #apart(tick: number) {
    const now = this.#now();
    if (now - this.#asked < 2000) return;
    this.#asked = now;
    this.onApart(tick);
  }
  #compare(t: number) {
    const [a, b] = [this.#hashes.get(t), this.#checks.get(t)];
    if (a === undefined || b === undefined) return;
    this.#checks.delete(t);
    if (a !== b) this.#apart(t);
  }

  // ---- Packets ----------------------------------------------------------------------------

  #send() {
    const { send } = this.#o;
    if (!send) return;
    if (this.hosting) {
      for (const [id, g] of this.#guests) {
        // Too far behind for inputs: the whole state is shorter
        if (Math.min(...g.got) < this.tick - KEPT * 4) {
          this.#snapshot(id, g);
          continue;
        }
        const from = g.got.map((n) => n + 1);
        const p: FromHost = {
          t: this.tick,
          s: from,
          i: this.#real.map((r, i) => pack(r, from[i]!, Math.min(this.#have[i]!, from[i]! + MOST))),
        };
        if (this.#hashed) p.h = [this.#hashed, this.#hashes.get(this.#hashed)!];
        if (g.clock) p.e = [g.clock, Math.round(this.#now() - g.heard)];
        send(id, p);
      }
      return;
    }
    const seats = this.owners.flatMap((_, i) => (this.mine(i) ? [i] : []));
    const to = this.tick + this.delay;
    send(this.host, {
      c: Math.round(this.#now()),
      got: [...this.#have],
      s: seats.map((i) => this.#have[i]! + 1),
      i: seats.map((i) => pack(this.#mine[i]!, this.#have[i]! + 1, to)),
    });
  }

  receive(from: string, p: Packet) {
    if (this.hosting) {
      const g = this.#guests.get(from);
      if (!g || !('got' in p)) return;
      // The newest word counts, also if it is less than before: then the guest got a new state
      if (p.c >= g.clock) {
        g.got = this.owners.map((_, i) => Math.min(this.#have[i]!, p.got[i] ?? 0));
        g.clock = p.c;
        g.heard = this.#now();
      }
      let k = 0;
      this.owners.forEach((o, i) => {
        if (o === from && p.i[k]) this.#take(i, p.s[k]!, p.i[k]!, this.tick + 60);
        if (o === from) k++;
      });
      return;
    }
    if (from !== this.host || !('t' in p)) return;
    p.i.forEach((r, i) => {
      this.#take(i, p.s[i]!, r, Number.POSITIVE_INFINITY);
    });
    if (p.h && p.h[0] > this.#hashed - 600) {
      this.#checks.set(p.h[0], p.h[1]);
      this.#compare(p.h[0]);
    }
    if (p.e) {
      const rtt = Math.max(0, this.#now() - p.e[0] - p.e[1]);
      this.stats.rtt += (rtt - this.stats.rtt) * (this.stats.rtt ? 0.05 : 1);
      this.#aim(p.t + (this.stats.rtt / 2) * 0.06);
    } else this.#aim(p.t);
  }
  #take(seat: number, start: number, runs: Runs, most: number) {
    let t = start;
    for (let k = 0; k + 1 < runs.length; k += 2)
      for (let n = runs[k + 1]!; n > 0; n--, t++) {
        if (t !== this.#have[seat]! + 1 || t > most) continue;
        this.#have[seat] = t;
        this.#set(seat, t, runs[k]! & 0xfffff);
      }
  }
  /** Everybody should be at the same tick at the same moment. A bit faster or slower does it. */
  #aim(host: number) {
    const off = host - this.tick;
    this.#off = Math.abs(off - this.#off) > 30 ? off : this.#off + (off - this.#off) * 0.08;
    this.#speed = 1 + Math.max(-0.08, Math.min(0.08, this.#off * 0.012));
  }

  // ---- People come and go -----------------------------------------------------------------

  /** A new guest, or one whose state is wrong: gets everything. */
  join(id: string) {
    const g = this.#guests.get(id) ?? { got: [], clock: 0, heard: this.#now() };
    this.#guests.set(id, g);
    this.#snapshot(id, g);
  }
  #snapshot(id: string, g: Guest) {
    const tick = Math.max(0, Math.min(this.sure, this.#dirty - 1));
    const state = this.#states.get(tick);
    if (!state) return;
    g.got = this.owners.map(() => tick);
    this.onSnapshot(id, { tick, state: copy(state) });
  }
  load(s: Snapshot) {
    const now = this.#states;
    now.clear();
    this.#events.clear();
    this.#hashes.clear();
    this.#checks.clear();
    this.state = copy(s.state);
    this.before = copy(s.state);
    now.set(s.tick, copy(s.state));
    this.#told = s.tick;
    this.#dirty = Number.POSITIVE_INFINITY;
    this.owners.forEach((_, i) => {
      this.#have[i] = s.tick;
      this.#real[i]![s.tick] ??= 0;
      this.#mine[i]!.length = Math.min(this.#mine[i]!.length, s.tick + 1);
    });
  }
  /** The host plays on for somebody who has gone, usually with a computer player. */
  leave(id: string) {
    this.#guests.delete(id);
    this.owners.forEach((o, i) => {
      if (o === id) this.owners[i] = this.host;
    });
  }
}

export function pack(list: Input[], from: number, to: number): Runs {
  const out: Runs = [];
  for (let t = from; t <= to; t++) {
    const v = list[t] ?? 0;
    if (out.length && out.at(-2) === v) out[out.length - 1]!++;
    else out.push(v, 1);
  }
  return out;
}
export function unpack(runs: Runs): Input[] {
  const out: Input[] = [];
  for (let k = 0; k + 1 < runs.length; k += 2)
    for (let n = runs[k + 1]!; n > 0; n--) out.push(runs[k]!);
  return out;
}
