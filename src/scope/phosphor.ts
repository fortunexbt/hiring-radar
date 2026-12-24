import type { Fan } from '../engine/plot.ts';

// The scope face, drawn the way a long-persistence radar tube behaved. P7
// phosphor flashed blue-white under the beam and went on glowing yellow for
// seconds. Two channels of a float texture hold those two layers; each decays
// at its own rate and is only ever lit again by the beam passing over it.
export interface Echo {
  x: number; // radius, px
  angle: number; // radians
  span: number; // arc length, px
  depth: number; // range thickness, px
  power: number; // 0..1
}

const FAST = 0.42; // seconds to 1/e
const SLOW = 5.2;
const PERIOD = 6.5; // seconds for one pass, edge to edge

const QUAD = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const POLAR = `
uniform vec2 res; uniform vec2 origin; uniform vec2 range; uniform float halfAngle; uniform float px;
vec2 polar(vec2 frag){ vec2 d = vec2(frag.x, res.y - frag.y) / px - origin; return vec2(length(d), atan(d.x, -d.y)); }
// Share of this pixel's bearing that the beam crossed this frame. Summed over a
// sweep it is exactly one at any frame rate.
float swept(float a, vec2 beam, float r){ float w = 1.5 / r; return clamp((beam.y - a) / w + .5, 0., 1.) - clamp((beam.x - a) / w + .5, 0., 1.); }
float seedAge(float a, float now, float dir, float speed){
  float t = (now - a) * dir; float edge = halfAngle + dir * now;
  return (t >= 0. ? t : 2. * edge - t) / speed; }
`;

const DECAY = `#version 300 es
precision highp float; uniform sampler2D prev; uniform vec2 keep; uniform vec2 beam; uniform float rings[16]; uniform int ringCount;
uniform float radials[16]; uniform int radialCount; uniform float seed; uniform vec4 fill; out vec4 o;
${POLAR}
float hash(vec2 v){ vec3 q = fract(vec3(v.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 q = polar(gl_FragCoord.xy); float r = q.x, a = q.y;
  vec2 old = texelFetch(prev, ivec2(gl_FragCoord.xy), 0).rg * keep;
  float inside = smoothstep(-1., 1., r - range.x) * smoothstep(-1., 1., range.y - r) * step(abs(a), halfAngle + 1. / r);
  float map = 0.;
  for (int i = 0; i < ringCount; i++) map += exp(-pow((r - rings[i]) / .8, 2.));
  for (int i = 0; i < radialCount; i++) map += .6 * exp(-pow((a - radials[i]) * r / .7, 2.));
  // Clutter: thermal noise in range bins, new on every pass, stronger close in.
  vec2 cell = vec2(floor(r / 3.), floor(a * range.y / 7.));
  float n = hash(cell + seed); float clutter = pow(n, 26.) * mix(.6, .2, (r - range.x) / (range.y - range.x));
  float lit = inside * (.045 + .17 * min(map, 1.) + clutter * .5);
  if (fill.w > 0.) { float age = fill.z > 0. ? seedAge(a, fill.x, fill.y, fill.z) : 1.6; o = vec4(lit * exp(-age / ${FAST.toFixed(2)}), lit * exp(-age / ${SLOW.toFixed(2)}), 0, 1); return; }
  o = vec4(old + lit * swept(a, beam, r), 0, 1);
}`;

const ECHO_V = `#version 300 es
in vec2 p; in vec4 echo; in float power; uniform vec2 res; uniform vec2 origin; uniform float px;
out vec2 local; out float vPower; out float vAngle; out float vR; out vec2 size;
void main(){
  size = echo.zw;
  float r = echo.x + p.y * (echo.w * 2.2 + 3.); float a = echo.y + p.x * (echo.z * .5 + 5.) / echo.x;
  local = vec2(p.x * (echo.z * .5 + 5.), p.y * (echo.w * 2.2 + 3.)); vPower = power; vAngle = a; vR = r;
  vec2 at = (origin + r * vec2(sin(a), -cos(a))) * px; gl_Position = vec4(at / res * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;

const ECHO_F = `#version 300 es
precision highp float; in vec2 local; in float vPower; in float vAngle; in float vR; in vec2 size; uniform vec2 beam; uniform vec4 fill; out vec4 o;
${POLAR}
void main(){
  // A return is as wide as the beam and as thin as the pulse, with soft ends.
  float ends = smoothstep(size.x * .5 + 4., size.x * .5 - 5., abs(local.x));
  float body = exp(-pow(abs(local.y) / size.y, 2.4)); float e = vPower * ends * body;
  if (fill.w > 0.) { float age = fill.z > 0. ? seedAge(vAngle, fill.x, fill.y, fill.z) : .9; o = vec4(e * exp(-age / ${FAST.toFixed(2)}), e * exp(-age / ${SLOW.toFixed(2)}), 0, 1); return; }
  o = vec4(vec2(e * swept(vAngle, beam, vR)), 0, 1);
}`;

const SHOW = `#version 300 es
precision highp float; uniform sampler2D tube; uniform vec3 beamNow; uniform vec4 focus; out vec4 o;
${POLAR}
float dither(vec2 v){ return fract(52.9829189 * fract(dot(v, vec2(.06711056, .00583715)))) - .5; }
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy); vec2 g = texelFetch(tube, at, 0).rg;
  // Light spreads inside the glass: a cheap wide tap of the same texture.
  vec2 halo = vec2(0.); vec2 inv = 1. / res;
  for (int i = 0; i < 12; i++) { float t = float(i) * 2.399963; float d = 2.2 + float(i) * .95; halo += texture(tube, (gl_FragCoord.xy + vec2(cos(t), sin(t)) * d * px) * inv).rg; }
  g += halo / 12. * .55;
  vec2 q = polar(gl_FragCoord.xy); float r = q.x, a = q.y;
  float inside = smoothstep(-1.5, 1.5, r - range.x) * smoothstep(-1.5, 1.5, range.y - r) * step(abs(a), halfAngle + 1. / r);
  vec3 glass = mix(vec3(.050, .068, .150), vec3(.066, .090, .190), inside);
  glass *= 1. - .22 * smoothstep(.2, 1., abs(a) / halfAngle) * inside;
  vec3 col = glass + vec3(.62, .80, 1.) * 1.25 * g.x + mix(vec3(.62, .42, .10), vec3(1., .86, .38), clamp(g.y * 1.4, 0., 1.)) * g.y * 1.15;
  // The beam itself, with the excited wedge it drags behind.
  float t = (beamNow.x - a) * beamNow.y; float wedge = t > 0. ? exp(-t * 9.) : 0.;
  col += inside * beamNow.z * (vec3(.10, .15, .30) * wedge * .5 + vec3(.55, .72, 1.) * exp(-pow((beamNow.x - a) * r / 1.1, 2.)) * .55);
  // A lamp over the selected return.
  vec2 d = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / px - focus.xy; col += focus.z * vec3(.10, .12, .2) * exp(-dot(d, d) / 5200.);
  col = 1. - exp(-col * 1.12); col += dither(gl_FragCoord.xy) / 255.;
  o = vec4(col, 1.);
}`;

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'p');
  gl.bindAttribLocation(p, 1, 'echo');
  gl.bindAttribLocation(p, 2, 'power');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
  return { p, u };
}

export class Phosphor {
  private gl: WebGL2RenderingContext;
  private decay;
  private echo;
  private show;
  private tubes: Array<{ tex: WebGLTexture; fbo: WebGLFramebuffer }> = [];
  private echoes: WebGLBuffer;
  private count = 0;
  private fan: Fan = { cx: 0, cy: 0, near: 1, far: 2, half: 0.5 };
  private rings: number[] = [];
  private radials: number[] = [];
  private px = 1;
  private at = -0.35; // beam bearing as a share of the half angle
  private dir = 1;
  private pass = 1;
  private dirty = true;
  private focus: [number, number] | null = null;
  private lamp = 0;
  private raf = 0;
  private last = 0;
  private lost = false;
  frames: number[] = []; // main-thread ms per frame, for measurement

  private canvas: HTMLCanvasElement;
  private still: boolean;

  constructor(canvas: HTMLCanvasElement, still: boolean) {
    this.canvas = canvas;
    this.still = still;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('No float render targets');
    this.gl = gl;
    this.decay = program(gl, QUAD, DECAY);
    this.echo = program(gl, ECHO_V, ECHO_F);
    this.show = program(gl, QUAD, SHOW);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.echoes = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.echoes);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.vertexAttribDivisor(2, 1);
    canvas.addEventListener('webglcontextlost', this.onLost);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private onLost = () => {
    this.lost = true;
    cancelAnimationFrame(this.raf);
    this.canvas.style.visibility = 'hidden'; // the drawn chart underneath stays
  };
  private onVisible = () => {
    cancelAnimationFrame(this.raf);
    this.last = 0;
    if (!document.hidden) this.start();
  };

  resize(width: number, height: number, fan: Fan, rings: number[], radials: number[]) {
    const { gl } = this;
    this.px = Math.min(window.devicePixelRatio || 1, width < 700 ? 2 : 1.5);
    const w = Math.max(1, Math.round(width * this.px));
    const h = Math.max(1, Math.round(height * this.px));
    if (this.canvas.width !== w || this.canvas.height !== h || !this.tubes.length) {
      this.canvas.width = w;
      this.canvas.height = h;
      for (const { tex, fbo } of this.tubes) {
        gl.deleteTexture(tex);
        gl.deleteFramebuffer(fbo);
      }
      this.tubes = [0, 1].map(() => {
        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const fbo = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fbo };
      });
    }
    this.fan = fan;
    this.rings = rings.slice(0, 16);
    this.radials = radials.slice(0, 16);
    this.dirty = true;
  }

  // New returns repaint the whole tube at once, as if the beam had just been
  // round, so a filter shows its result on the next frame.
  setEchoes(list: Echo[]) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.echoes);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flatMap((e) => [e.x, e.angle, e.span, e.depth, e.power])), gl.DYNAMIC_DRAW);
    this.count = list.length;
    this.dirty = true;
  }

  setFocus(at: [number, number] | null) {
    this.focus = at ?? this.focus;
    this.lamp = at ? 1 : 0;
    if (this.still) this.dirty = true;
  }

  // Seconds until the beam next crosses a bearing, given as a share of the half
  // angle. The live check reads each board as the beam reaches it.
  // Sends the beam back to the left edge for one clean pass.
  restart() {
    this.at = -1;
    this.dir = 1;
  }

  get moving() {
    return !this.still && !this.lost && !document.hidden;
  }

  eta(a: number): number {
    const ahead = (a - this.at) * this.dir;
    return ((ahead >= 0 ? ahead : 2 * (1 - this.at * this.dir) - ahead) * PERIOD) / 2;
  }

  start() {
    if (this.lost) return;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  private common(prog: { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }) {
    const { gl, fan } = this;
    gl.useProgram(prog.p);
    gl.uniform2f(prog.u('res'), this.canvas.width, this.canvas.height);
    gl.uniform2f(prog.u('origin'), fan.cx, fan.cy);
    gl.uniform2f(prog.u('range'), fan.near, fan.far);
    gl.uniform1f(prog.u('halfAngle'), fan.half);
    gl.uniform1f(prog.u('px'), this.px);
  }

  private frame = (now: number) => {
    const began = performance.now();
    this.raf = 0;
    const { gl, fan } = this;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    if (this.tubes.length && !(this.still && !this.dirty)) {
      const speed = (2 * fan.half) / PERIOD;
      const from = this.at * fan.half;
      if (!this.still) this.at += (this.dir * dt * 2) / PERIOD;
      const to = Math.max(-1, Math.min(1, this.at)) * fan.half;
      const beam = [Math.min(from, to), Math.max(from, to)];
      const fill = [to, this.dir, this.still ? 0 : speed, this.dirty ? 1 : 0] as const;
      const [target, source] = this.tubes;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(1);
      gl.disableVertexAttribArray(2);
      this.common(this.decay);
      gl.bindTexture(gl.TEXTURE_2D, source.tex);
      gl.uniform2f(this.decay.u('keep'), Math.exp(-dt / FAST), Math.exp(-dt / SLOW));
      gl.uniform2f(this.decay.u('beam'), beam[0], beam[1]);
      gl.uniform4f(this.decay.u('fill'), ...fill);
      gl.uniform1f(this.decay.u('seed'), this.pass);
      if (this.rings.length) gl.uniform1fv(this.decay.u('rings[0]'), this.rings);
      gl.uniform1i(this.decay.u('ringCount'), this.rings.length);
      if (this.radials.length) gl.uniform1fv(this.decay.u('radials[0]'), this.radials);
      gl.uniform1i(this.decay.u('radialCount'), this.radials.length);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (this.count) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.enableVertexAttribArray(1);
        gl.enableVertexAttribArray(2);
        this.common(this.echo);
        gl.uniform2f(this.echo.u('beam'), beam[0], beam[1]);
        gl.uniform4f(this.echo.u('fill'), ...fill);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
        gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(1);
        gl.disableVertexAttribArray(2);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.common(this.show);
      gl.bindTexture(gl.TEXTURE_2D, target.tex);
      gl.uniform3f(this.show.u('beamNow'), to, this.dir, this.still ? 0 : 1);
      gl.uniform4f(this.show.u('focus'), this.focus?.[0] ?? -999, this.focus?.[1] ?? -999, this.lamp, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.tubes.reverse();
      this.dirty = false;
      if (Math.abs(this.at) >= 1) {
        this.at = Math.sign(this.at);
        this.dir = -this.dir;
        this.pass = (this.pass % 97) + 1;
      }
    }
    this.frames.push(performance.now() - began);
    if (this.frames.length > 600) this.frames.shift();
    if (!document.hidden) this.raf = requestAnimationFrame(this.frame);
  };

  destroy() {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
