import { type GL, Program, Target, Texture } from './gl.ts';
import {
  BLOCK_FRAG,
  CASCADE_FRAG,
  DISTANCE_FRAG,
  DOWN_FRAG,
  FINAL_FRAG,
  FLOOD_FRAG,
  LIGHT_FRAG,
  SCREEN,
  SEED_FRAG,
  SHAPE_FRAG,
  SHAPE_VERT,
  UP_FRAG,
} from './shaders.ts';
import { type Color, ShapeBuffer, type Shapes } from './shapes.ts';

/** What the arena does to the light, and what the moment does to the camera. */
export interface Air {
  /** Light from everywhere, and light from above left. */
  fill: Color;
  key: Color;
  /** What a ray sees that leaves the arena above and below. */
  sky: Color;
  ground: Color;
  /** Windows and signs on the wall behind: 1 on, 0 power cut. */
  power: number;
  /** How much the air itself glows. */
  haze: number;
  warm: Color;
  /** Offset of the camera in metres, and how much closer it is. */
  x: number;
  y: number;
  zoom: number;
  /** Color fringes after a hit, darkness between two scenes. */
  hit: number;
  fade: number;
  gray: number;
}
export const DAY: Air = {
  fill: [0.3, 0.3, 0.33],
  key: [0.5, 0.44, 0.36],
  sky: [0.12, 0.13, 0.16],
  ground: [0.06, 0.05, 0.05],
  power: 1,
  haze: 0.05,
  warm: [1.02, 1, 1.04],
  x: 0,
  y: 0,
  zoom: 1,
  hit: 0,
  fade: 1,
  gray: 0,
};

export type Quality = 'low' | 'medium' | 'high';
const TIERS = {
  low: { grid: [256, 144], levels: 4, reach: 2.6, scale: 0.67, most: 1280 },
  medium: { grid: [512, 288], levels: 5, reach: 1.7, scale: 0.85, most: 1600 },
  high: { grid: [768, 432], levels: 5, reach: 2.4, scale: 1, most: 2560 },
} as const;

/** The deferred pipeline: parts, light field, light, bloom, lens. */
export class Stage {
  readonly gl: GL;
  readonly room: readonly [number, number];
  quality: Quality;
  /** The driver took the context away. The page has to start again. */
  onLost: () => void = () => {};
  readonly #p: Record<
    | 'shape'
    | 'block'
    | 'seed'
    | 'flood'
    | 'distance'
    | 'cascade'
    | 'light'
    | 'down'
    | 'up'
    | 'final',
    Program
  >;
  readonly #parts: ShapeBuffer;
  readonly #back: Target;
  readonly #front: Target;
  readonly #block: Target;
  readonly #flood: [Target, Target];
  readonly #gap: Target;
  readonly #far: [Target, Target];
  readonly #glow: Target;
  readonly #lit: Target;
  readonly #bloom: Target[];
  readonly #ink: Texture;
  readonly #empty: WebGLVertexArrayObject;
  readonly #grain: Texture;
  #wall?: Shapes;
  #stale = true;

  constructor(canvas: HTMLCanvasElement, room: readonly [number, number], quality: Quality) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: 'high-performance',
    });
    if (!gl?.getExtension('EXT_color_buffer_float')) throw new Error('WebGL 2 is missing.');
    this.gl = gl;
    this.room = room;
    this.quality = quality;
    canvas.addEventListener('webglcontextlost', () => this.onLost());
    const screen = (f: string) => new Program(gl, SCREEN, f);
    this.#p = {
      shape: new Program(gl, SHAPE_VERT, SHAPE_FRAG),
      block: new Program(gl, SHAPE_VERT, BLOCK_FRAG),
      seed: screen(SEED_FRAG),
      flood: screen(FLOOD_FRAG),
      distance: screen(DISTANCE_FRAG),
      cascade: screen(CASCADE_FRAG),
      light: screen(LIGHT_FRAG),
      down: screen(DOWN_FRAG),
      up: screen(UP_FRAG),
      final: screen(FINAL_FRAG),
    };
    const t = (f: 'rgba8' | 'rgba16f' | 'rg16f', o = {}) => new Texture(gl, f, o);
    this.#parts = new ShapeBuffer(gl);
    this.#back = new Target(gl, [
      t('rgba8', { mips: true }),
      t('rgba8', { mips: true }),
      t('rgba8', { mips: true }),
    ]);
    this.#front = new Target(gl, [t('rgba8'), t('rgba8'), t('rgba8')]);
    this.#block = new Target(gl, [t('rgba16f', { mips: true })]);
    const flood = () => new Target(gl, [t('rg16f', { near: true })]);
    this.#flood = [flood(), flood()];
    this.#gap = new Target(gl, [t('rg16f')]);
    const far = () => new Target(gl, [t('rgba16f'), t('rgba16f')]);
    this.#far = [far(), far()];
    this.#glow = new Target(gl, [t('rgba16f', { mips: true }), t('rgba16f', { mips: true })]);
    this.#lit = new Target(gl, [t('rgba16f')]);
    this.#bloom = Array.from({ length: 5 }, () => new Target(gl, [t('rgba16f')]));
    this.#ink = t('rgba8', { mips: true });
    this.#ink.size(4, 4);
    this.#grain = t('rgba8');
    this.#grain.dice(256);
    this.#empty = gl.createVertexArray()!;
  }

  /** Waits for the driver while the page goes on. Throws what the driver does not like. */
  async ready() {
    const all = Object.values(this.#p);
    while (!all.every((p) => p.compiled)) await new Promise((ok) => setTimeout(ok, 30));
    for (const p of all) p.check();
  }

  /** Writing and pictures for the "sheet" parts. */
  ink(canvas: HTMLCanvasElement | OffscreenCanvas) {
    this.#ink.fill(canvas);
    this.#stale = true;
  }

  /** The wall behind the arena. It is drawn once, so it may be as expensive as it wants. */
  wall(parts: Shapes) {
    this.#wall = parts;
    this.#stale = true;
  }

  /** The size of the canvas in real pixels. */
  resize(w: number, h: number) {
    const { canvas } = this.gl;
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    this.#stale = true;
  }

  #full() {
    this.gl.bindVertexArray(this.#empty);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  #draw(program: Program, to: Target, view: readonly number[], time: number, more = {}) {
    program.use({
      ink: this.#ink,
      grain: this.#grain,
      inkSize: [this.#ink.w, this.#ink.h],
      px: view[2]! / to.maps[0]!.w,
      time,
      ...more,
      view: rect(view),
    });
    this.#parts.draw();
  }

  draw(parts: Shapes, air: Air, time: number) {
    const { gl, room } = this;
    const p = this.#p;
    const tier = TIERS[this.quality];
    const [gw, gh] = tier.grid;
    const { width, height } = gl.canvas;
    const k = Math.min(tier.scale, tier.most / width);
    const w = Math.max(2, Math.round(width * k));
    const h = Math.max(2, Math.round(height * k));
    const all = [0, 0, ...room];

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.#stale && this.#wall) {
      this.#stale = false;
      this.#back.size(w, h);
      this.#back.bind(true);
      this.#parts.load(this.#wall);
      this.#draw(p.shape, this.#back, all, 0);
      for (const m of this.#back.maps) m.shrink();
    }

    // 1. The parts: color, normal and roughness, own light
    this.#parts.load(parts);
    const sw = room[0] / air.zoom;
    const sh = room[1] / air.zoom;
    const shown = [air.x + (room[0] - sw) / 2, air.y + (room[1] - sh) / 2, sw, sh];
    this.#front.size(w, h);
    this.#front.bind(true);
    this.#draw(p.shape, this.#front, shown, time);

    // 2. What blocks light and what gives light, in the grid of the light field
    const fresh = this.#glow.maps[0]!.w !== gw;
    this.#glow.size(gw, gh);
    if (fresh) this.#glow.bind(true);
    this.#block.size(gw, gh);
    this.#block.bind(true);
    this.#draw(p.block, this.#block, all, time, {
      before: this.#glow.maps[0]!,
      room,
      bounce: 0.55,
    });
    this.#block.maps[0]!.shrink();
    gl.disable(gl.BLEND);

    // 3. How far it is to the next part, by jump flooding
    let [a, b] = this.#flood;
    a.size(gw, gh);
    b.size(gw, gh);
    a.bind();
    p.seed.use({ map: this.#block.maps[0]! });
    this.#full();
    for (let jump = gw / 2; jump >= 1; jump = Math.floor(jump / 2)) {
      b.bind();
      p.flood.use({ map: a.maps[0]!, jump, size: [gw, gh] });
      this.#full();
      [a, b] = [b, a];
    }
    this.#gap.size(gw, gh);
    this.#gap.bind();
    p.distance.use({ map: a.maps[0]! });
    this.#full();

    // 4. Radiance cascades, from the longest rays to the shortest
    let [near, far] = this.#far;
    near.size(gw, gh);
    far.size(gw, gh);
    for (let level = tier.levels - 1; level >= 0; level--) {
      const to = level === 0 ? this.#glow : near;
      to.bind();
      p.cascade.use({
        far: far.maps[0]!,
        gap: this.#gap.maps[0]!,
        block: this.#block.maps[0]!,
        size: [gw, gh],
        level,
        last: tier.levels - 1,
        reach: tier.reach,
        sky: air.sky,
        ground: air.ground,
      });
      this.#full();
      [near, far] = [far, near];
    }
    for (const m of this.#glow.maps) m.shrink();

    // 5. Light on everything
    this.#lit.size(w, h);
    this.#lit.bind();
    p.light.use({
      backColor: this.#back.maps[0]!,
      backNormal: this.#back.maps[1]!,
      backLight: this.#back.maps[2]!,
      color: this.#front.maps[0]!,
      normal: this.#front.maps[1]!,
      light: this.#front.maps[2]!,
      glow: this.#glow.maps[0]!,
      lean: this.#glow.maps[1]!,
      block: this.#block.maps[0]!,
      room,
      shown,
      fill: air.fill,
      key: air.key,
      power: air.power,
      air: air.haze,
      blur: Math.log2(w / 1000) + 0.5,
    });
    this.#full();

    // 6. Bloom, down and up again
    let from = this.#lit.maps[0]!;
    this.#bloom.forEach((t, i) => {
      t.size(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)));
      t.bind();
      p.down.use({ map: from, texel: [1 / from.w, 1 / from.h], first: +(i === 0) });
      this.#full();
      from = t.maps[0]!;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.#bloom.length - 1; i > 0; i--) {
      const m = this.#bloom[i]!.maps[0]!;
      this.#bloom[i - 1]!.bind();
      p.up.use({ map: m, texel: [1 / m.w, 1 / m.h], gain: 0.8 });
      this.#full();
    }
    gl.disable(gl.BLEND);

    // 7. Lens and color
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    p.final.use({
      map: this.#lit.maps[0]!,
      bloom: this.#bloom[0]!.maps[0]!,
      time,
      hit: air.hit,
      fade: air.fade,
      bloomGain: 0.5,
      warm: air.warm,
      gray: air.gray,
    });
    this.#full();
  }
}
const rect = (v: readonly number[]) => [v[0]!, v[1]!, 2 / v[2]!, 2 / v[3]!];
