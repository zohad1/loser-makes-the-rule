import {
  cleanCode,
  newCode,
  Room,
  type RoomState,
  type Seat,
  Session,
  type Settings,
  type Signal,
  type Start,
  supabaseSignal,
  tabSignal,
} from '@loser/net';
import type { Quality } from '@loser/render';
import {
  ARENAS,
  BODIES,
  Bot,
  type Deeds,
  type Event,
  FIGHT,
  HATS,
  HIGH,
  type Input,
  levelOf,
  OVERTIME,
  type Rule,
  ruleOfTheDay,
  SKILL_INFO,
  type State,
  sentence,
  WIDE,
  WRITE,
  xpFor,
} from '@loser/sim';
import { Ink } from '../view/ink.ts';
import { Scene } from '../view/scene.ts';
import { type Nav, type Pad, Pads } from './pads.ts';
import { keep, save } from './save.ts';
import { Sound } from './sound.ts';

export type Screen = 'title' | 'help' | 'lobby' | 'match' | 'result';
/** What the interface shows. It gets a new object only when something in it has changed. */
export interface View {
  screen: Screen;
  settings: boolean;
  paused: boolean;
  busy: string;
  error: string;
  room?: RoomState;
  me: string;
  code: string;
  match?: MatchView;
  result?: ResultView;
  touch: boolean;
  lost: boolean;
  /** Changes when something in the save has changed. */
  saved: number;
  mic: 'off' | 'on' | 'mute';
}
export interface MatchView {
  phase: State['phase'];
  round: number;
  /** Seconds that are left to write. */
  left: number;
  writer: number;
  hand: State['hand'];
  pick: number;
  rules: Rule[];
  winner: number;
  points: number[];
  outs: number[];
  seats: Seat[];
  /** Seats that are played at this computer. */
  mine: number[];
  watching: boolean;
  late: boolean;
  slow: boolean;
}
export interface ResultView {
  winner: number;
  seats: Seat[];
  deeds: Deeds[];
  mine: number;
  gained: [label: string, points: number][];
  before: number;
  after: number;
  unlocked: string[];
}

const BOT_NAMES = ['Coach', 'Bibs', 'Shuttle', 'Skip', 'Medley', 'Racket'];
const { VITE_SUPABASE_URL: URL_, VITE_SUPABASE_KEY: KEY_ } = import.meta.env;
export const online = !!(URL_ && KEY_);

let warm = false;
/**
 * The first connection of a page needs half a second to start and stops everything meanwhile.
 * So it starts when somebody opens the door, and not when a friend comes in.
 */
function warmUp() {
  if (warm) return;
  warm = true;
  setTimeout(() => new RTCPeerConnection().close(), 50);
}

/** A meeting point that is opened only when somebody is invited. */
class LateSignal implements Signal {
  ready = Promise.resolve();
  onData: (d: unknown) => void = () => {};
  #real?: Signal;
  send(d: unknown) {
    this.#real?.send(d);
  }
  async connect(s: Signal) {
    this.#real = s;
    s.onData = (d) => this.onData(d);
    await s.ready;
  }
  close() {
    this.#real?.close();
  }
}

export class Game {
  readonly scene: Scene;
  readonly pads: Pads;
  readonly sound = new Sound();
  view: View;
  readonly #canvas: HTMLCanvasElement;
  readonly #listeners = new Set<() => void>();
  readonly #me = crypto.randomUUID().slice(0, 8);
  #room?: Room;
  #signal?: LateSignal;
  #session?: Session;
  #start?: Start;
  #show?: { session: Session; bots: Bot[]; seats: Seat[] };
  #bots = new Map<number, Bot>();
  #picks = new Map<number, number>();
  #wrote: number[] = [];
  #last = performance.now();
  #key = '';
  #frames: number[] = [];
  #quality: Quality = 'medium';
  /** Time runs faster in the automatic tests. */
  speed = 1;
  /** Smooth measurements in a row, and the best step that is not too much. */
  #calm = 0;
  #bad = 0;
  #top = 2;
  #mic?: MediaStream;
  readonly #voices = new Map<string, HTMLAudioElement>();
  #resultAt = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#quality = save.quality === 'auto' ? 'medium' : save.quality;
    this.scene = new Scene(canvas, this.#quality);
    this.scene.calm = save.calm;
    this.pads = new Pads(canvas);
    this.view = {
      screen: 'title',
      settings: false,
      paused: false,
      busy: '',
      error: '',
      me: this.#me,
      code: '',
      touch: matchMedia('(pointer: coarse)').matches,
      lost: false,
      saved: 0,
      mic: 'off',
    };
    this.scene.stage.onLost = () => this.#set({ lost: true });
    this.sound.volume(save.sound, save.music);
    this.size();
    addEventListener('resize', () => this.size());
    for (const t of ['pointerdown', 'keydown'] as const)
      addEventListener(t, () => this.sound.wake(), { capture: true });
    addEventListener('pagehide', () => this.#room?.close());
    this.#demo();
  }
  #run() {
    this.#last = performance.now();
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      this.#frame(now, true);
    };
    requestAnimationFrame(frame);
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    // A host in a hidden tab still runs the match for the others
    w.onmessage = () => {
      if (document.hidden && this.#session) this.#frame(performance.now(), false);
    };
  }
  static async create(canvas: HTMLCanvasElement) {
    await Ink.fonts();
    const game = new Game(canvas);
    await game.scene.stage.ready();
    // The driver finishes its work in the first picture. Behind the loading screen nobody minds.
    game.#frame(performance.now(), true);
    game.scene.stage.gl.finish();
    game.#run();
    return game;
  }

  // ---- For the interface ------------------------------------------------------------------

  subscribe = (f: () => void) => {
    this.#listeners.add(f);
    return () => this.#listeners.delete(f);
  };
  get = () => this.view;
  #set(part: Partial<View>) {
    this.view = { ...this.view, ...part };
    const { screen, paused, settings } = this.view;
    this.pads.playing = screen === 'match';
    this.pads.menu = screen !== 'match' || paused || settings || this.#writing() !== undefined;
    this.sound.tune = screen === 'match' ? 'match' : 'menu';
    for (const f of this.#listeners) f();
  }
  #writing() {
    const m = this.view.match;
    return m && m.writer >= 0 && !m.pick && m.mine.includes(m.writer) ? m.writer : undefined;
  }
  size() {
    const box = this.#canvas.getBoundingClientRect();
    const k = Math.min(devicePixelRatio, 2);
    const most = { low: 1280, medium: 1920, high: 2560 }[this.#quality];
    const s = Math.min(1, most / (box.width * k || 1));
    this.scene.stage.resize(
      Math.max(2, Math.round(box.width * k * s)),
      Math.max(2, Math.round(box.height * k * s)),
    );
  }
  go(screen: Screen) {
    if (screen === 'title') this.#leave();
    this.#set({ screen, error: '', settings: false, paused: false });
    if (screen === 'title' && !this.#show) this.#demo();
  }
  settings(on: boolean) {
    this.#set({ settings: on });
  }
  pause(on: boolean) {
    this.#set({ paused: on, settings: false });
  }
  /** Changes the save and everything that depends on it. */
  keep(part: Partial<typeof save>) {
    keep(part);
    this.sound.volume(save.sound, save.music);
    this.scene.calm = save.calm;
    for (const v of this.#voices.values()) v.volume = save.voice;
    if (part.quality) {
      this.#quality = part.quality === 'auto' ? 'medium' : part.quality;
      this.#top = 2;
      this.scene.stage.quality = this.#quality;
      this.size();
    }
    const room = this.#room;
    if (room && ['name', 'body', 'hat', 'skill'].some((k) => k in part)) {
      const mine = room.state.seats.filter((s) => s.who === this.#me && (!s.bot || room.hosting));
      room.sit(mine.map((s, i) => (i === 0 ? this.#self(s.pad) : s)));
    }
    if (room?.hosting) {
      const s: Partial<Settings> = {};
      for (const k of ['arena', 'goal', 'grade', 'daily'] as const)
        if (k in part) Object.assign(s, { [k]: part[k] });
      if (Object.keys(s).length) room.set(s);
    }
    this.#set({ saved: this.view.saved + 1 });
  }
  /** The match as it is now, for the tests. */
  get state(): State | undefined {
    return this.#session?.state;
  }
  get level() {
    return levelOf(save.xp);
  }

  // ---- The lobby --------------------------------------------------------------------------

  #self(pad = this.view.touch ? 'touch' : 'mouse'): Seat {
    const { name, body, hat, skill } = save;
    return { who: this.#me, pad, bot: false, name, body, hat, skill, level: this.level.level };
  }
  #bot(i: number, taken: readonly string[] = []): Seat {
    const n = Math.floor(Math.random() * 1e6);
    const names = BOT_NAMES.filter((x) => !taken.includes(x));
    return {
      who: this.#me,
      pad: `bot${n}`,
      bot: true,
      name: names[n % names.length]!,
      body: this.#freeBody(1 + i * 3, BODIES.length),
      hat: (n + i) % HATS.length,
      skill: (n + i) % SKILL_INFO.length,
      level: 1,
    };
  }
  /** A body that nobody else in the hall has. The first four belong to everybody. */
  #freeBody(from: number, most = 4) {
    const taken = this.#room?.state.seats.map((s) => s.body) ?? [save.body];
    for (let i = 0; i < most; i++) {
      const body = (save.body + from + i) % most;
      if (!taken.includes(body)) return body;
    }
    return from % most;
  }
  /** Opens the hall for one player and some computer players. Friends can come later. */
  host() {
    this.#leave();
    this.#signal = new LateSignal();
    const seats = [this.#self()];
    for (let i = 0; i < save.bots; i++)
      seats.push(
        this.#bot(
          i,
          seats.map((s) => s.name),
        ),
      );
    const { goal, grade, daily } = save;
    const arena = ARENAS[save.arena]!.level <= this.level.level ? save.arena : 0;
    this.#join(
      new Room({
        signal: this.#signal,
        me: this.#me,
        seats,
        settings: { arena, goal, grade, daily },
        hosting: true,
      }),
    );
    this.#set({ screen: 'lobby', code: '', error: '' });
  }
  #join(room: Room) {
    this.#room = room;
    room.onState = (state) => {
      const stopped = this.view.room?.playing && !state.playing;
      this.#set({ room: { ...state, seats: [...state.seats] } });
      // The host has stopped the match before its end
      if (stopped && !room.hosting && this.view.screen === 'match' && this.state?.phase !== 'end')
        this.backToLobby();
    };
    room.onStart = (s) => this.#begin(s);
    room.onPacket = (from, p) => this.#session?.receive(from, p);
    room.onSnapshot = (s) => this.#session?.load(s);
    room.onLost = (id) => this.#session?.join(id);
    room.onCame = (id) => {
      if (!room.state.playing || !this.#start || !this.#session) return;
      // Too late for this match: watch it, and play the next one
      room.tell(id, { k: 'start', start: this.#start });
      this.#session.join(id);
    };
    room.onLeft = (id) => {
      this.#session?.leave(id);
      this.#staff();
      this.#key = '';
    };
    room.onGone = (reason) => {
      this.go('title');
      this.#set({ error: reason });
    };
    room.onStream = (id, stream) => this.#voice(id, stream);
    this.#set({ room: room.state });
  }
  #leave() {
    this.#room?.close();
    this.#room = undefined;
    this.#session = undefined;
    this.#start = undefined;
    for (const id of [...this.#voices.keys()]) this.#voice(id, undefined);
    for (const t of this.#mic?.getTracks() ?? []) t.stop();
    this.#mic = undefined;
    this.view = {
      ...this.view,
      match: undefined,
      result: undefined,
      room: undefined,
      code: '',
      mic: 'off',
    };
  }
  #meet(code: string) {
    return online ? supabaseSignal(URL_!, KEY_!, code) : tabSignal(code);
  }
  /** Makes a code that friends can come in with. */
  async invite() {
    if (this.view.code || this.view.busy || !this.#signal) return;
    this.#set({ busy: 'Opening the door', error: '' });
    warmUp();
    try {
      const code = newCode();
      await this.#signal.connect(this.#meet(code));
      this.#set({ code, busy: '' });
    } catch (e) {
      this.#set({ busy: '', error: (e as Error).message });
    }
  }
  get link() {
    return `${location.origin}/?hall=${this.view.code}`;
  }
  async enter(text: string) {
    const code = cleanCode(text);
    if (code.length !== 5 || this.view.busy) {
      this.#set({ error: 'A code has five letters.' });
      return;
    }
    this.#leave();
    this.#set({ busy: 'Looking for the hall', error: '' });
    warmUp();
    const { arena, goal, grade, daily } = save;
    const settings = { arena, goal, grade, daily };
    const room = new Room({
      signal: this.#meet(code),
      me: this.#me,
      seats: [this.#self()],
      settings,
      hosting: false,
    });
    try {
      this.#join(room);
      await room.open();
      if (this.#room !== room) return;
      this.#set({ busy: '', code, ...(this.view.screen === 'match' ? {} : { screen: 'lobby' }) });
    } catch (e) {
      if (this.#room === room) this.#room = undefined;
      this.#set({ busy: '', error: (e as Error).message, room: undefined });
    }
  }
  #mySeats() {
    return this.#room?.state.seats.filter((s) => s.who === this.#me) ?? [];
  }
  addBot() {
    const room = this.#room;
    if (!room?.hosting || room.state.seats.length >= 4) return;
    const mine = this.#mySeats();
    room.sit([
      ...mine,
      this.#bot(
        mine.length,
        room.state.seats.map((s) => s.name),
      ),
    ]);
    keep({ bots: this.#mySeats().filter((s) => s.bot).length });
  }
  removeBot(seat: Seat) {
    if (!this.#room?.hosting) return;
    this.#room.sit(this.#mySeats().filter((s) => s.pad !== seat.pad));
    keep({ bots: this.#mySeats().filter((s) => s.bot).length });
  }
  /** One more person at this computer. */
  addPad(pad: Pad) {
    const room = this.#room;
    if (!room || this.view.screen !== 'lobby') return;
    let mine = this.#mySeats();
    const people = mine.filter((s) => !s.bot);
    if (people.some((s) => s.pad === pad)) return;
    const others = room.state.seats.filter((s) => s.who !== this.#me && !s.bot).length;
    if (people.length + others >= 4) return;
    // The mouse player gives the other half of the keyboard away
    if (pad === 'right' || pad === 'left')
      mine = mine.map((s) =>
        s.pad === 'mouse' && !s.bot ? { ...s, pad: pad === 'left' ? 'right' : 'left' } : s,
      );
    const n = people.length;
    const seat = {
      ...this.#self(pad),
      name: `${save.name} ${n + 1}`,
      body: this.#freeBody(n),
      hat: 0,
      skill: n % 2,
    };
    const bots = mine.filter((s) => s.bot);
    room.sit([...mine.filter((s) => !s.bot), seat, ...(room.hosting ? bots : [])]);
  }
  removePad(seat: Seat) {
    const room = this.#room;
    if (!room) return;
    let rest = this.#mySeats().filter((s) => s.pad !== seat.pad);
    if (!rest.some((s) => s.pad === 'left' && !s.bot) || !rest.some((s) => s.pad === 'right'))
      rest = rest.map((s) => (s.pad === 'left' || s.pad === 'right' ? { ...s, pad: 'mouse' } : s));
    if (rest.some((s) => !s.bot)) room.sit(rest);
  }
  /** Another body for a second player at this computer. */
  dress(seat: Seat, part: Partial<Seat>) {
    const mine = this.#mySeats();
    if (mine[0]?.pad === seat.pad) {
      this.keep(part);
      return;
    }
    this.#room?.sit(mine.map((s) => (s.pad === seat.pad ? { ...s, ...part } : s)));
  }
  play() {
    const room = this.#room;
    if (!room?.hosting) return;
    while (room.state.seats.length < 2) this.addBot();
    const { seats, arena, goal, grade, daily } = room.state;
    const seed = crypto.getRandomValues(new Int32Array(1))[0]!;
    const start: Start = { seed, seats: seats.map((s) => ({ ...s })), arena, goal, grade, daily };
    room.start(start);
    this.#begin(start);
  }
  backToLobby() {
    this.#session = undefined;
    this.#start = undefined;
    if (this.#room?.hosting) this.#room.set({ playing: false });
    this.view = { ...this.view, match: undefined, result: undefined };
    this.#set({ screen: 'lobby', paused: false });
  }

  // ---- Voices -----------------------------------------------------------------------------

  async mic() {
    if (!this.#room) return;
    try {
      this.#mic ??= await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      this.#set({ error: 'The browser does not give the microphone away.' });
      return;
    }
    const track = this.#mic.getAudioTracks()[0]!;
    const on = this.view.mic !== 'on';
    track.enabled = on;
    this.#room.voice(track);
    this.#room.mic(on);
    this.#set({ mic: on ? 'on' : 'mute' });
  }
  #voice(id: string, stream?: MediaStream) {
    this.#voices.get(id)?.pause();
    this.#voices.delete(id);
    if (!stream) return;
    const a = new Audio();
    a.srcObject = stream;
    a.volume = save.voice;
    void a.play().catch(() => {});
    this.#voices.set(id, a);
  }

  // ---- The match --------------------------------------------------------------------------

  /** Computers play in the background of the title. */
  #demo() {
    const seats = [0, 1, 2, 3].map((i) => ({
      ...this.#bot(i),
      hat: (i * 2 + 1) % 7,
      body: (i * 3 + Math.floor(Math.random() * 10)) % 10,
    }));
    const seed = Math.floor(Math.random() * 1e9);
    this.#show = {
      seats,
      bots: seats.map((_, i) => new Bot(seed + i, 1)),
      session: new Session({
        setup: { seed, arena: 0, skills: seats.map((s) => s.skill), goal: 3 },
        me: 'demo',
        host: 'demo',
        owners: seats.map(() => 'demo'),
      }),
    };
  }
  #begin(start: Start) {
    const room = this.#room!;
    this.#start = start;
    this.#picks.clear();
    this.#bots.clear();
    this.#wrote = start.seats.map(() => 0);
    this.#key = '';
    this.#session = new Session({
      setup: {
        seed: start.seed,
        arena: start.arena,
        goal: start.goal,
        skills: start.seats.map((s) => s.skill % SKILL_INFO.length),
        ...(start.daily ? { wall: [ruleOfTheDay(new Date())] } : {}),
      },
      me: this.#me,
      host: room.state.host,
      owners: start.seats.map((s) => s.who),
      guests: room.hosting ? room.guests : [],
      send: (to, p) => room.packet(to, p),
    });
    this.#session.onSnapshot = (to, snap) => room.tell(to, { k: 'snap', snap });
    this.#session.onApart = () => room.tell(room.state.host, { k: 'lost' });
    this.#staff();
    this.view = { ...this.view, result: undefined, match: undefined };
    this.#set({ screen: 'match', paused: false, settings: false, error: '' });
  }
  /** Gives a computer player to every seat of the host that has no person. */
  #staff() {
    const [s, start] = [this.#session, this.#start];
    if (!s?.hosting || !start) return;
    s.owners.forEach((o, i) => {
      const seat = start.seats[i]!;
      if (o === this.#me && (seat.bot || seat.who !== this.#me) && !this.#bots.has(i))
        this.#bots.set(i, new Bot(start.seed + i * 7919, start.grade));
    });
  }
  choose(pick: number) {
    const seat = this.#writing();
    if (seat !== undefined) this.#picks.set(seat, pick);
  }
  static sentence = sentence;

  #aim(i: number) {
    return (x: number, y: number): [number, number] => {
      const box = this.#canvas.getBoundingClientRect();
      const p = this.#session!.state.players[i]!;
      const wx = ((x - box.x) / box.width) * WIDE;
      const wy = (1 - (y - box.y) / box.height) * HIGH;
      return [wx - p.x, wy - p.y];
    };
  }
  #press = (i: number, s: State): Input => {
    const bot = this.#bots.get(i);
    if (bot) return bot.think(s, i);
    const seat = this.#start!.seats[i]!;
    if (s.writer !== i || s.pick || s.phase === 'ready') this.#picks.delete(i);
    const pick = this.#picks.get(i) ?? 0;
    const quiet = this.view.paused || this.view.settings || (s.players[i]?.outAt ?? 0) > 0;
    return (quiet ? 0 : this.pads.read(seat.pad as Pad, this.#aim(i))) | (pick << 14);
  };

  #frame(now: number, seen: boolean) {
    const ms = now - this.#last;
    this.#last = now;
    if (seen) this.pads.poll();
    this.sound.play();
    const dt = Math.min(0.1, ms / 1000);
    const { screen } = this.view;
    if (screen === 'lobby' && !this.#session) {
      if (seen && this.#room) this.scene.crew(this.#room.state.seats, dt, -1);
    } else {
      const s = this.#session ?? this.#show?.session;
      if (!s) return;
      const seats = this.#session ? this.#start!.seats : this.#show!.seats;
      // Alone, a pause is a pause
      const still = this.view.paused && s.alone;
      const events = still
        ? []
        : s.update(
            ms * this.speed,
            this.#session ? this.#press : (i, st) => this.#show!.bots[i]!.think(st, i),
          );
      if (events.length) this.#events(events, s);
      if (this.#session) this.#look(s);
      else if (s.state.phase === 'end' && s.state.clock > 240) this.#demo();
      if (seen && screen === 'result') this.scene.crew(seats, dt, this.view.result?.winner ?? -1);
      else if (seen) this.scene.draw(s.state, s.before, s.part, still ? 0 : dt, seats, s.slide);
    }
    if (seen) this.#measure(ms);
  }
  #events(events: Event[], s: Session) {
    this.scene.events(events, s.state);
    if (s !== this.#session) return;
    this.sound.events(events, (p) => s.state.players[p]?.x ?? 14);
    for (const e of events) {
      if (e.t === 'wrote') this.#wrote[e.p]!++;
      if ((e.t === 'hurt' || e.t === 'out') && s.mine(e.p))
        this.pads.rumble(this.#start!.seats[e.p]!.pad, e.t === 'out' ? 1 : 0.5);
      if (e.t === 'phase' && e.phase === 'end') this.#resultAt = performance.now() + 2600;
    }
  }
  /** Tells the interface what has changed. */
  #look(s: Session) {
    const { state } = s;
    this.sound.heat = state.rules.length;
    const writing = state.writer >= 0 && !state.pick;
    const left = state.phase === 'rule' ? Math.ceil((WRITE - state.clock) / 60) : 12;
    const late = state.phase === 'fight' && state.clock > FIGHT && state.clock < FIGHT + OVERTIME;
    const slow = !s.hosting && s.tick - s.sure > 40;
    const outs = state.players.map((p) => p.outAt);
    const key = [
      state.phase,
      state.round,
      writing && left,
      state.writer,
      state.pick,
      outs,
      late,
      slow,
      s.owners,
    ].join();
    if (key !== this.#key) {
      this.#key = key;
      const seats = this.#start!.seats;
      const mine = seats.flatMap((_, i) => (s.mine(i) && !this.#bots.has(i) ? [i] : []));
      this.#set({
        match: {
          phase: state.phase,
          round: state.round,
          left,
          writer: state.writer,
          hand: state.hand,
          pick: state.pick,
          rules: [...state.rules],
          winner: state.winner,
          points: state.players.map((p) => p.points),
          outs,
          seats,
          mine,
          watching: mine.length === 0,
          late,
          slow,
        },
      });
    }
    if (
      state.phase === 'end' &&
      this.view.screen === 'match' &&
      this.#resultAt &&
      performance.now() > this.#resultAt
    )
      this.#finish(s);
  }
  #finish(s: Session) {
    this.#resultAt = 0;
    const { players, winner } = s.state;
    const seats = this.#start!.seats;
    const deeds: Deeds[] = players.map((p, i) => ({
      won: i === winner,
      points: p.points,
      hits: p.hits,
      catches: p.catches,
      rules: this.#wrote[i]!,
    }));
    const mine = this.view.match?.mine[0] ?? -1;
    const before = save.xp;
    let gained: [string, number][] = [];
    if (mine >= 0) {
      const d = deeds[mine]!;
      gained = xpFor(d);
      if (this.#start!.daily) gained.push(['Rule of the day', 40]);
      keep({
        xp: before + gained.reduce((n, [, p]) => n + p, 0),
        matches: save.matches + 1,
        wins: save.wins + +d.won,
        rules: save.rules + d.rules,
        taught: save.taught + 1,
      });
    }
    const [a, b] = [levelOf(before).level, levelOf(save.xp).level];
    const news = (l: { level: number; name: string }[], kind: string) =>
      l.filter((x) => x.level > a && x.level <= b).map((x) => `${kind}: ${x.name}`);
    const unlocked = [
      ...news(ARENAS, 'Place'),
      ...news(SKILL_INFO, 'Ability'),
      ...news(BODIES, 'Body'),
      ...news(HATS, 'Hat'),
    ];
    if (b > a) this.sound.level();
    if (this.#room?.hosting) this.#room.set({ playing: false });
    this.#set({
      screen: 'result',
      paused: false,
      saved: this.view.saved + 1,
      result: { winner, seats, deeds, mine, gained, before, after: save.xp, unlocked },
    });
  }

  /**
   * "auto" goes down when pictures take too long. When everything runs smoothly for a while it
   * tries the next step once, and goes back if that is too much.
   */
  #measure(ms: number) {
    if (save.quality !== 'auto' || document.hidden || ms > 400) return;
    this.#frames.push(ms);
    if (this.#frames.length < 120) return;
    const sorted = this.#frames.sort((a, b) => a - b);
    this.#frames = [];
    const [mid, slow] = [sorted[60]!, sorted[110]!];
    const order: Quality[] = ['low', 'medium', 'high'];
    const at = order.indexOf(this.#quality);
    let to = at;
    const bad = mid > 19.5 || slow > 30;
    // One slow moment can be the fault of another program
    this.#bad = bad ? this.#bad + 1 : 0;
    if (this.#bad > 1) {
      this.#bad = 0;
      to = Math.max(0, at - 1);
      this.#top = Math.min(this.#top, to);
    } else if (!bad && ++this.#calm > 3 && at < this.#top) to = at + 1;
    if (to === at) return;
    this.#calm = 0;
    this.#quality = order[to]!;
    this.scene.stage.quality = this.#quality;
    this.size();
  }
  get quality() {
    return this.#quality;
  }
  nav(n: Nav, pad: Pad) {
    // The writer chooses. The others do not press for them.
    const w = this.#writing();
    const seat = w === undefined ? undefined : this.#start?.seats[w];
    if (seat && pad !== 'mouse' && seat.pad !== pad && !this.view.paused) return false;
    return !!n;
  }
}
