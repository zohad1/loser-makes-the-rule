import { OrderIn, OrderOut } from './order.ts';
import { type Handshake, type Kind, Peer } from './peer.ts';
import type { Packet, Snapshot } from './session.ts';
import type { Signal } from './signal.ts';

export const VERSION = 1;
export const MOST = 4;
/** Letters that nobody mixes up when a friend reads them aloud. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const newCode = (random: () => number = Math.random) =>
  Array.from({ length: 5 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');
export const cleanCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5);

/** One of the four places. `who` is the browser that presses the buttons. */
export interface Seat {
  who: string;
  /** Tells several players at one computer apart: keyboard, second half of it, or a gamepad. */
  pad: string;
  bot: boolean;
  name: string;
  body: number;
  hat: number;
  skill: number;
  level: number;
}
export interface Settings {
  arena: number;
  goal: number;
  /** How good the computer players are, from 0 to 2. */
  grade: number;
  /** Begins with the rule of the day on the wall. */
  daily: boolean;
}
export interface RoomState extends Settings {
  host: string;
  /** Browsers, in the order in which they came. */
  crew: string[];
  seats: Seat[];
  mics: string[];
  playing: boolean;
}
export interface Start extends Settings {
  seed: number;
  seats: Seat[];
}
export type Way = 'direct' | 'relay';

/** What the friends say to each other on the sure lane. */
export type Sure =
  | { k: 'state'; state: RoomState }
  | { k: 'seats'; seats: Seat[] }
  | { k: 'mic'; on: boolean }
  | { k: 'start'; start: Start }
  | { k: 'snap'; snap: Snapshot }
  | { k: 'lost' }
  | { k: 'wave'; seat: number; n: number };

type Body =
  | { t: 'hello'; seats: Seat[]; version: number }
  | { t: 'welcome'; state: RoomState }
  | { t: 'no'; reason: string }
  | { t: 'bye' }
  | { t: 'peer'; h: Handshake }
  | { t: 'data'; kind: Kind; text: string };
type Envelope = { from: string; to: string } & Body;
/** What goes over a lane: a message, or a sign of life that says how much was sent. */
type Parcel = { n: number; m: unknown } | { f: Packet } | { alive: number } | { again: number };

interface Friend {
  id: string;
  peer?: Peer;
  out: OrderOut;
  in: OrderIn;
  /** For how many milliseconds nothing came. */
  silent: number;
  /** There was a direct line, and now there is none. */
  broken: boolean;
  direct: boolean;
  relayed: number;
}
export interface RoomOptions {
  signal: Signal;
  me: string;
  seats: Seat[];
  settings: Settings;
  hosting: boolean;
  ice?: RTCIceServer[];
  /** Off in tests that run without a browser. */
  direct?: boolean;
  /** How long a friend may be silent, in milliseconds. */
  patience?: number;
}
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
/** Over the meeting point packets go out less often, because it counts every message. */
const RELAY_MS = 115;
/**
 * With a broken line a friend still talks over the meeting point. Who is silent there too for this
 * long has most likely closed the page without a word.
 */
const BROKEN_MS = 8000;

const number = (v: unknown, most: number) =>
  Math.max(0, Math.min(most, Math.floor(Number(v) || 0)));
/** Whatever a guest sends, only this much of it gets into the room. */
const clean = (s: Seat, who: string): Seat => ({
  who,
  pad: String(s.pad).slice(0, 12),
  bot: false,
  name: String(s.name).slice(0, 14),
  body: number(s.body, 99),
  hat: number(s.hat, 99),
  skill: number(s.skill, 99),
  level: number(s.level, 99),
});

/**
 * Friends who know the same code. Everybody starts over the meeting point and moves to a direct
 * connection when there is one.
 */
export class Room {
  readonly me: string;
  readonly hosting: boolean;
  state: RoomState;
  onState: (s: RoomState) => void = () => {};
  onStart: (s: Start) => void = () => {};
  onPacket: (from: string, p: Packet) => void = () => {};
  onSnapshot: (s: Snapshot) => void = () => {};
  /** A guest has calculated something else and needs the state. Only at the host. */
  onLost: (id: string) => void = () => {};
  onWave: (seat: number, n: number) => void = () => {};
  onStream: (id: string, stream: MediaStream | undefined) => void = () => {};
  onCame: (id: string) => void = () => {};
  onLeft: (id: string) => void = () => {};
  /** The room is gone for this player. */
  onGone: (reason: string) => void = () => {};
  readonly #o: RoomOptions;
  readonly #friends = new Map<string, Friend>();
  readonly #clock: ReturnType<typeof setInterval>;
  #track: MediaStreamTrack | null = null;
  #beaten = performance.now();
  #closed = false;
  #joined?: { ok(): void; no(e: Error): void };

  constructor(o: RoomOptions) {
    this.#o = o;
    this.me = o.me;
    this.hosting = o.hosting;
    this.state = {
      host: o.hosting ? this.me : '',
      crew: [this.me],
      seats: o.seats,
      mics: [],
      playing: false,
      ...o.settings,
    };
    o.signal.onData = (d) => this.#hear(d as Envelope);
    this.#clock = setInterval(() => this.#beat(), 1000);
  }

  /** Waits for the meeting point, and as a guest also for the host. */
  async open() {
    try {
      await this.#o.signal.ready;
      if (this.hosting) return;
      const hello = () => this.#post('*', { t: 'hello', seats: this.#o.seats, version: VERSION });
      const again = setInterval(hello, 1500);
      try {
        await new Promise<void>((ok, no) => {
          this.#joined = { ok, no };
          hello();
          setTimeout(() => no(new Error('Nobody waits under this code.')), 9000);
        });
      } finally {
        clearInterval(again);
        this.#joined = undefined;
      }
    } catch (e) {
      this.close();
      throw e;
    }
  }
  way(id: string): Way {
    return this.#friends.get(id)?.peer?.open ? 'direct' : 'relay';
  }
  get guests() {
    return [...this.#friends.keys()];
  }

  // ---- What the game calls ----------------------------------------------------------------

  /** The players at this computer. */
  sit(seats: Seat[]) {
    if (this.hosting) this.#sit(this.me, seats);
    else this.tell(this.state.host, { k: 'seats', seats });
  }
  /** Only the host changes the room. */
  set(part: Partial<Settings & Pick<RoomState, 'playing'>>) {
    Object.assign(this.state, part);
    this.#shout();
  }
  start(start: Start) {
    this.set({ playing: true });
    this.tellAll({ k: 'start', start });
  }
  mic(on: boolean) {
    if (this.hosting) this.#mic(this.me, on);
    else this.tell(this.state.host, { k: 'mic', on });
  }
  tell(id: string, m: Sure) {
    const f = this.#friends.get(id);
    if (f) this.#push(f, 'sure', f.out.wrap(m));
  }
  tellAll(m: Sure) {
    for (const id of this.#friends.keys()) this.tell(id, m);
  }
  packet(id: string, p: Packet) {
    const f = this.#friends.get(id);
    if (!f) return;
    if (!f.peer?.open) {
      const now = performance.now();
      if (now - f.relayed < RELAY_MS) return;
      f.relayed = now;
    }
    this.#push(f, 'fast', { f: p });
  }
  voice(track: MediaStreamTrack | null) {
    this.#track = track;
    for (const f of this.#friends.values()) f.peer?.voice(track);
  }
  close(reason?: string) {
    if (this.#closed) return;
    this.#closed = true;
    clearInterval(this.#clock);
    this.#post('*', { t: 'bye' });
    for (const f of this.#friends.values()) f.peer?.close();
    this.#friends.clear();
    // The last word needs a moment to leave
    setTimeout(() => this.#o.signal.close(), 300);
    if (reason) this.onGone(reason);
  }

  // ---- Lanes ------------------------------------------------------------------------------

  #post(to: string, body: Body) {
    this.#o.signal.send({ from: this.me, to, ...body });
  }
  #push(f: Friend, kind: Kind, p: Parcel) {
    const text = JSON.stringify(p);
    if (f.peer?.open) {
      try {
        f.peer.send(kind, text);
        return;
      } catch {
        // It closed in this moment. The meeting point still works.
      }
    }
    this.#post(f.id, { t: 'data', kind, text });
  }
  #friend(id: string): Friend {
    const old = this.#friends.get(id);
    if (old) return old;
    const f: Friend = {
      id,
      out: new OrderOut(),
      in: new OrderIn(),
      silent: 0,
      broken: false,
      direct: false,
      relayed: 0,
    };
    this.#friends.set(id, f);
    if (this.#o.direct !== false) this.#connect(f);
    return f;
  }
  #connect(f: Friend) {
    f.peer = new Peer({
      offers: this.me < f.id,
      ice: this.#o.ice ?? ICE,
      send: (h) => this.#post(f.id, { t: 'peer', h }),
      onData: (_, text) => this.#read(f, text),
      onTrack: (s) => this.onStream(f.id, s),
      onOpen: (open) => {
        f.broken = f.direct && !open;
        f.direct ||= open;
        this.onState(this.state);
      },
    });
    f.peer.voice(this.#track);
  }
  #drop(id: string) {
    const f = this.#friends.get(id);
    if (!f) return;
    f.peer?.close();
    this.#friends.delete(id);
    this.onStream(id, undefined);
    this.onLeft(id);
  }

  // ---- What comes in ----------------------------------------------------------------------

  #hear(e: Envelope) {
    if (this.#closed || e.from === this.me || (e.to !== this.me && e.to !== '*')) return;
    switch (e.t) {
      case 'hello':
        if (this.hosting) this.#welcome(e.from, e.seats, e.version);
        return;
      case 'welcome':
        if (this.hosting || (this.state.host && this.state.host !== e.from)) return;
        this.#friend(e.from);
        this.#take(e.state);
        this.#joined?.ok();
        return;
      case 'no':
        this.#joined?.no(new Error(e.reason));
        return;
      case 'bye':
        if (e.from === this.state.host) this.close('The host went home.');
        else this.#leave(e.from);
        return;
    }
    const known = this.#friends.get(e.from);
    // A guest may knock before the host has told us about it
    if (!known && (this.hosting || !this.state.host)) return;
    const f = known ?? this.#friend(e.from);
    if (e.t === 'peer') f.peer?.handle(e.h);
    else this.#read(f, e.text);
  }
  #welcome(id: string, seats: Seat[], version: number) {
    const came = !this.#friends.has(id);
    if (came) {
      const no = (reason: string) => this.#post(id, { t: 'no', reason });
      if (version !== VERSION) return no('Your page is from another version. Reload it.');
      if (this.state.crew.length >= MOST) return no('This hall is full.');
      this.state.crew.push(id);
      this.#friend(id);
      this.#sit(id, seats);
    }
    this.#post(id, { t: 'welcome', state: this.state });
    if (came) this.onCame(id);
  }
  #leave(id: string) {
    this.#drop(id);
    if (!this.hosting) return;
    this.state.crew = this.state.crew.filter((c) => c !== id);
    this.state.mics = this.state.mics.filter((c) => c !== id);
    this.state.seats = this.state.seats.filter((s) => s.who !== id);
    this.#shout();
  }
  #read(f: Friend, text: string) {
    let p: Parcel;
    try {
      p = JSON.parse(text) as Parcel;
    } catch {
      return;
    }
    f.silent = 0;
    if ('f' in p) this.onPacket(f.id, p.f);
    else if ('alive' in p) {
      const n = f.in.missing(p.alive);
      if (n) this.#push(f, 'sure', { again: n });
    } else if ('again' in p) for (const o of f.out.from(p.again)) this.#push(f, 'sure', o);
    else for (const m of f.in.take(p)) this.#sure(f, m as Sure);
  }
  #sure(f: Friend, m: Sure) {
    if (m.k === 'wave') {
      this.onWave(m.seat, m.n);
      if (this.hosting) for (const id of this.guests) if (id !== f.id) this.tell(id, m);
      return;
    }
    if (this.hosting) {
      if (m.k === 'seats') this.#sit(f.id, m.seats);
      else if (m.k === 'mic') this.#mic(f.id, m.on);
      else if (m.k === 'lost') this.onLost(f.id);
      return;
    }
    if (f.id !== this.state.host) return;
    if (m.k === 'state') this.#take(m.state);
    else if (m.k === 'start') this.onStart(m.start);
    else if (m.k === 'snap') this.onSnapshot(m.snap);
  }

  // ---- The state of the room --------------------------------------------------------------

  /** Friends push computer players off their seats, but not other people. */
  #sit(who: string, seats: Seat[]) {
    const bots = who === this.me ? seats.filter((s) => s.bot) : [];
    const mine = seats.filter((s) => !s.bot).map((s) => clean(s, who));
    const others = this.state.seats.filter((s) => s.who !== who || s.bot);
    const people = others.filter((s) => !s.bot);
    const order = this.state.crew;
    const all = [...people, ...mine.slice(0, MOST - people.length)].sort(
      (a, b) => order.indexOf(a.who) - order.indexOf(b.who),
    );
    const rest = who === this.me ? bots : others.filter((s) => s.bot);
    this.state.seats = [...all, ...rest.slice(0, MOST - all.length)];
    this.#shout();
  }
  #mic(who: string, on: boolean) {
    this.state.mics = this.state.mics.filter((m) => m !== who);
    if (on) this.state.mics.push(who);
    this.#shout();
  }
  #shout() {
    this.tellAll({ k: 'state', state: this.state });
    this.onState(this.state);
  }
  #take(state: RoomState) {
    this.state = state;
    // The guests also connect to each other, for their voices
    for (const id of state.crew) if (id !== this.me) this.#friend(id);
    for (const id of [...this.#friends.keys()]) if (!state.crew.includes(id)) this.#drop(id);
    this.onState(state);
  }
  #beat() {
    // While this page was frozen it could not hear anybody. That is not the fault of the friends.
    const now = performance.now();
    const awake = Math.min(now - this.#beaten, 1000);
    this.#beaten = now;
    for (const f of [...this.#friends.values()]) {
      this.#push(f, 'sure', { alive: f.out.last });
      f.silent += awake;
      if (f.silent < (f.broken ? BROKEN_MS : (this.#o.patience ?? 30_000))) continue;
      if (f.id === this.state.host) return this.close('The connection to the host is lost.');
      if (this.hosting) this.#leave(f.id);
    }
  }
}
