/** The few helpers that a deferred 2D pipeline needs around WebGL 2. */
export type GL = WebGL2RenderingContext;

export class Program {
  readonly gl: GL;
  readonly handle: WebGLProgram;
  readonly #at = new Map<string, WebGLUniformLocation | null>();
  constructor(gl: GL, vert: string, frag: string) {
    this.gl = gl;
    const p = gl.createProgram()!;
    for (const [kind, text] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, `#version 300 es\nprecision highp float;\nprecision highp int;\n${text}`);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    this.handle = p;
  }
  /** Is the driver done? Without the extension only `check` knows, and that waits. */
  get compiled() {
    const { gl, handle } = this;
    const side = gl.getExtension('KHR_parallel_shader_compile');
    return !side || !!gl.getProgramParameter(handle, side.COMPLETION_STATUS_KHR);
  }
  /** Asks only at the end, so that the driver can compile everything side by side. */
  check() {
    const { gl, handle } = this;
    if (gl.getProgramParameter(handle, gl.LINK_STATUS)) return;
    const logs = gl.getAttachedShaders(handle)?.map((s) => gl.getShaderInfoLog(s)) ?? [];
    throw new Error([gl.getProgramInfoLog(handle), ...logs].filter(Boolean).join('\n'));
  }
  #loc(name: string) {
    let l = this.#at.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.handle, name);
      this.#at.set(name, l);
    }
    return l;
  }
  use(values: Record<string, number | readonly number[] | Texture> = {}) {
    const { gl } = this;
    gl.useProgram(this.handle);
    let unit = 0;
    for (const k in values) {
      const v = values[k]!;
      const l = this.#loc(k);
      if (v instanceof Texture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v.handle);
        gl.uniform1i(l, unit++);
      } else if (typeof v === 'number') gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2f(l, v[0]!, v[1]!);
      else if (v.length === 3) gl.uniform3f(l, v[0]!, v[1]!, v[2]!);
      else gl.uniform4f(l, v[0]!, v[1]!, v[2]!, v[3]!);
    }
  }
}

export type Format = 'rgba8' | 'rgba16f' | 'rg16f';
export class Texture {
  readonly gl: GL;
  readonly handle: WebGLTexture;
  readonly format: Format;
  readonly mips: boolean;
  w = 0;
  h = 0;
  constructor(gl: GL, format: Format, o: { mips?: boolean; near?: boolean } = {}) {
    this.gl = gl;
    this.format = format;
    this.mips = !!o.mips;
    this.handle = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    const f = o.near ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  size(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    const { gl } = this;
    this.w = w;
    this.h = h;
    const [i, f, t] = {
      rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
      rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
      rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT],
    }[this.format] as [number, number, number];
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, null);
    if (this.mips) gl.generateMipmap(gl.TEXTURE_2D);
  }
  fill(canvas: HTMLCanvasElement | OffscreenCanvas) {
    const { gl } = this;
    this.w = canvas.width;
    this.h = canvas.height;
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  /** Random numbers that repeat without a seam, the same on every computer. */
  dice(size: number) {
    const { gl } = this;
    const data = new Uint8Array(size * size * 4);
    let s = 7;
    for (let i = 0; i < data.length; i++) {
      s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
      s ^= s >>> 12;
      data[i] = s >>> 24;
    }
    this.w = size;
    this.h = size;
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }
  shrink() {
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.handle);
    this.gl.generateMipmap(this.gl.TEXTURE_2D);
  }
}

/** One or more textures that are drawn into together. */
export class Target {
  readonly gl: GL;
  readonly maps: Texture[];
  readonly #frame: WebGLFramebuffer;
  constructor(gl: GL, maps: Texture[]) {
    this.gl = gl;
    this.maps = maps;
    this.#frame = gl.createFramebuffer()!;
  }
  size(w: number, h: number) {
    if (this.maps[0]!.w === w && this.maps[0]!.h === h) return;
    const { gl } = this;
    for (const m of this.maps) m.size(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#frame);
    this.maps.forEach((m, i) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, m.handle, 0);
    });
    gl.drawBuffers(this.maps.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  }
  bind(clear = false) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#frame);
    gl.viewport(0, 0, this.maps[0]!.w, this.maps[0]!.h);
    if (!clear) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
}
