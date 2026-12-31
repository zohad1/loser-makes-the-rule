import { CATCH, DOWN, dirOf, FIRE, type Input, input, LEFT, RIGHT, SKILL, UP } from '@loser/sim';

/** Something to play with. Every player at this computer has one of its own. */
export type Pad = 'mouse' | 'left' | 'right' | 'touch' | `pad${number}`;
export const PAD_NAMES: Record<string, string> = {
  mouse: 'Keyboard and mouse',
  left: 'Left half of the keyboard',
  right: 'Right half of the keyboard',
  touch: 'Touch',
};
export const padName = (p: string) => PAD_NAMES[p] ?? `Gamepad ${Number(p.slice(3)) + 1}`;
/** What to press, for the hints. */
export const HINTS: Record<string, [what: string, keys: string][]> = {
  mouse: [
    ['Move', 'A D'],
    ['Jump', 'W or Space'],
    ['Throw', 'Hold and let go of the left mouse button'],
    ['Catch', 'Right mouse button or E'],
    ['Ability', 'Shift'],
  ],
  left: [
    ['Move, aim', 'W A S D'],
    ['Throw', 'Hold and let go of F'],
    ['Catch', 'G'],
    ['Ability', 'H'],
  ],
  right: [
    ['Move, aim', 'Arrow keys'],
    ['Throw', 'Hold and let go of the comma'],
    ['Catch', 'Full stop'],
    ['Ability', 'Slash'],
  ],
  pad: [
    ['Move, aim', 'Sticks'],
    ['Jump', 'A'],
    ['Throw', 'Hold and let go of X or RT'],
    ['Catch', 'B or LT'],
    ['Ability', 'Y or RB'],
  ],
  touch: [
    ['Move', 'Left thumb'],
    ['Throw', 'Hold the red button, pull to aim'],
  ],
};
export const hintsFor = (p: string) => HINTS[p] ?? HINTS.pad!;

const KEYS: Record<string, Record<string, number>> = {
  mouse: {
    KeyA: LEFT,
    ArrowLeft: LEFT,
    KeyD: RIGHT,
    ArrowRight: RIGHT,
    KeyW: UP,
    Space: UP,
    ArrowUp: UP,
    KeyS: DOWN,
    ArrowDown: DOWN,
    KeyE: CATCH,
    ShiftLeft: SKILL,
    ShiftRight: SKILL,
    KeyQ: SKILL,
  },
  left: { KeyA: LEFT, KeyD: RIGHT, KeyW: UP, KeyS: DOWN, KeyF: FIRE, KeyG: CATCH, KeyH: SKILL },
  right: {
    ArrowLeft: LEFT,
    ArrowRight: RIGHT,
    ArrowUp: UP,
    ArrowDown: DOWN,
    Comma: FIRE,
    Period: CATCH,
    Slash: SKILL,
  },
};
export type Nav = 'left' | 'right' | 'up' | 'down' | 'ok' | 'back';
const NAV: Record<string, Nav> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/** Reads keyboard, mouse, gamepads and the screen. */
export class Pads {
  readonly #down = new Set<string>();
  #mouse = { x: 0, y: 0, buttons: 0 };
  /** Set by the touch buttons. */
  readonly touch = { x: 0, y: 0, ax: 0, ay: 0, buttons: 0 };
  readonly #was = new Map<number, number>();
  readonly #face = new Map<string, number>();
  /** Menus: a direction or a button from any device. */
  onNav: (n: Nav, pad: Pad) => void = () => {};
  /** While the game is played, keys do not scroll or move the focus. */
  playing = false;
  /** Whether menus want the arrow keys now. */
  menu = true;

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', (e) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea');
      if (typing && e.code !== 'Escape' && e.code !== 'Enter') return;
      const game = this.playing && !this.menu;
      if (game && (KEYS.mouse![e.code] || KEYS.right![e.code])) e.preventDefault();
      if (!e.repeat) this.#down.add(e.code);
      if (e.code === 'Escape') this.onNav('back', 'mouse');
      else if (this.menu && NAV[e.code] && !typing) {
        e.preventDefault();
        this.onNav(NAV[e.code]!, 'mouse');
      }
    });
    addEventListener('keyup', (e) => this.#down.delete(e.code));
    addEventListener('blur', () => {
      this.#down.clear();
      this.#mouse.buttons = 0;
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.#mouse.x = e.clientX;
      this.#mouse.y = e.clientY;
      // A second button while the first is down arrives as a movement
      if (this.#mouse.buttons) this.#mouse.buttons = e.buttons;
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') this.#mouse.buttons = e.buttons;
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') this.#mouse.buttons = e.buttons;
    });
    addEventListener('contextmenu', (e) => {
      if (this.playing) e.preventDefault();
    });
  }

  /** All devices that are there now. */
  list(): Pad[] {
    const pads = (navigator.getGamepads?.() ?? []).flatMap((g): Pad[] =>
      g?.connected ? [`pad${g.index}`] : [],
    );
    return ['mouse', 'left', 'right', ...pads];
  }
  /** Menu buttons of the gamepads. Once per picture. */
  poll() {
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g) continue;
      const on = (i: number) => (g.buttons[i]?.pressed ? 1 : 0);
      const [x, y] = [g.axes[0] ?? 0, g.axes[1] ?? 0];
      const now =
        on(14) |
        +(x < -0.6) |
        ((on(15) | +(x > 0.6)) << 1) |
        ((on(12) | +(y < -0.6)) << 2) |
        ((on(13) | +(y > 0.6)) << 3) |
        (on(0) << 4) |
        ((on(1) | on(9)) << 5);
      const hit = now & ~(this.#was.get(g.index) ?? 0);
      this.#was.set(g.index, now);
      (['left', 'right', 'up', 'down', 'ok', 'back'] as const).forEach((n, i) => {
        if ((hit >> i) & 1) this.onNav(n, `pad${g.index}`);
      });
    }
  }

  /** The buttons for one tick. `aim` turns a point on the screen into a direction. */
  read(pad: Pad, aim: (x: number, y: number) => [number, number]): Input {
    let b = 0;
    if (pad.startsWith('pad')) return this.#gamepad(pad);
    if (pad === 'touch') {
      const t = this.touch;
      if (t.x < -0.3) b |= LEFT;
      if (t.x > 0.3) b |= RIGHT;
      if (t.y < -0.7) b |= DOWN;
      const [ax, ay] = Math.hypot(t.ax, t.ay) > 0.25 ? [t.ax, t.ay] : this.#ahead(pad, t.x, 0);
      return input(b | t.buttons, dirOf(ax, ay));
    }
    for (const [code, bit] of Object.entries(KEYS[pad]!)) if (this.#down.has(code)) b |= bit;
    if (pad === 'mouse') {
      if (this.#mouse.buttons & 1) b |= FIRE;
      if (this.#mouse.buttons & 2) b |= CATCH;
      const [x, y] = aim(this.#mouse.x, this.#mouse.y);
      return input(b, dirOf(x, y));
    }
    const x = +!!(b & RIGHT) - +!!(b & LEFT);
    const y = +!!(b & UP) - +!!(b & DOWN);
    const [ax, ay] = this.#ahead(pad, x, y);
    return input(b, dirOf(ax, ay));
  }
  /** Without a direction: straight ahead, a bit upwards. */
  #ahead(pad: string, x: number, y: number): [number, number] {
    if (Math.abs(x) > 0.3) this.#face.set(pad, Math.sign(x));
    const f = this.#face.get(pad) ?? 1;
    return x || y ? [x, x && !y ? 0.12 : y] : [f, 0.12];
  }
  #gamepad(pad: Pad): Input {
    const g = navigator.getGamepads?.()[Number(pad.slice(3))];
    if (!g) return 0;
    const on = (...n: number[]) => n.some((i) => g.buttons[i]?.pressed);
    const [x = 0, y = 0, rx = 0, ry = 0] = g.axes;
    let b = 0;
    if (x < -0.35 || on(14)) b |= LEFT;
    if (x > 0.35 || on(15)) b |= RIGHT;
    if (y > 0.65 || on(13)) b |= DOWN;
    if (on(0, 12)) b |= UP;
    if (on(2, 7)) b |= FIRE;
    if (on(1, 6)) b |= CATCH;
    if (on(3, 5, 4)) b |= SKILL;
    const right = Math.hypot(rx, ry) > 0.35;
    const left = Math.hypot(x, y) > 0.35;
    const [ax, ay] = right ? [rx, -ry] : this.#ahead(pad, left ? x : 0, left ? -y : 0);
    return input(b, dirOf(ax, ay));
  }
  /** A short shake for a hit. */
  rumble(pad: string, power: number) {
    if (!pad.startsWith('pad')) return;
    const g = navigator.getGamepads?.()[Number(pad.slice(3))];
    void g?.vibrationActuator
      ?.playEffect('dual-rumble', {
        duration: 90 + power * 160,
        strongMagnitude: power,
        weakMagnitude: power,
      })
      .catch(() => {});
  }
}

/** Moves the focus to the closest thing in this direction. */
export function moveFocus(root: ParentNode, dir: Nav) {
  const all = [
    ...root.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href], select'),
  ].filter((e) => e.offsetParent !== null);
  if (!all.length) return;
  const now = document.activeElement as HTMLElement | null;
  if (!now || !all.includes(now)) {
    (root.querySelector<HTMLElement>('[data-first]') ?? all[0]!).focus();
    return;
  }
  const mid = (e: HTMLElement) => {
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2] as const;
  };
  const [x, y] = mid(now);
  let best: HTMLElement | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (const e of all) {
    if (e === now) continue;
    const [ex, ey] = mid(e);
    const flat = dir === 'left' || dir === 'right';
    const ahead = flat ? (ex - x) * (dir === 'left' ? -1 : 1) : (ey - y) * (dir === 'up' ? -1 : 1);
    if (ahead < 4) continue;
    const cost = ahead + Math.abs(flat ? ey - y : ex - x) * 2.4;
    if (cost < least) [least, best] = [cost, e];
  }
  best?.focus();
}
