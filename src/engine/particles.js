// GPU particles. A particle node keeps its particles in two float textures,
// one texel each: pos (xyz + life left in w) and vel (xyz + a free w). Every
// frame a simulation pass writes the next state into the other pair, then the
// particles are drawn as point sprites into the node's picture: one vertex per
// texel, no geometry. See "Particle nodes" in src/nodes/CONTRACT.md.
import { PRELUDE, FRAGMENT_IO } from './prelude.js';
import { uniformDecls } from './compose.js';
import { createProgram, startProgram, programReady, finishProgram } from './gl.js';

// The prelude minus the fragment-stage lines, plus helpers for moving things in 3D.
const LIB = `${PRELUDE.replace(FRAGMENT_IO, '')}
// ── particles ────────────────────────────────────────────────
// a uniformly random direction from two 0..1 numbers
vec3 randDir(vec2 r) {
  float z = r.x * 2.0 - 1.0, a = r.y * TAU, s = sqrt(max(0.0, 1.0 - z * z));
  return vec3(s * cos(a), s * sin(a), z);
}
// divergence-free noise flow (curl of three simplex fields): swirls without sinks
vec3 curl(vec3 p) {
  const float e = 0.02;
  vec3 dx = vec3(e, 0.0, 0.0), dy = vec3(0.0, e, 0.0), dz = vec3(0.0, 0.0, e);
  vec3 o1 = vec3(31.4, 7.1, 13.9), o2 = vec3(-17.3, 41.2, 5.5);
  float a_y = snoise(p + o2 + dy) - snoise(p + o2 - dy), a_z = snoise(p + o1 + dz) - snoise(p + o1 - dz);
  float b_z = snoise(p + dz) - snoise(p - dz), b_x = snoise(p + o2 + dx) - snoise(p + o2 - dx);
  float c_x = snoise(p + o1 + dx) - snoise(p + o1 - dx), c_y = snoise(p + dy) - snoise(p - dy);
  return vec3(a_y - a_z, b_z - b_x, c_x - c_y) / (2.0 * e);
}
`;
export const SIDES = [64, 128, 256, 512]; // the Particles dropdown: 4k, 16k, 65k, 262k
export const DENSITY_OPTIONS = ['4k', '16k', '65k', '262k'];

// The camera every particle node shares: y up, looking down −z from z = 2.5.
// At zoom 1 the plane z = 0 spans y −0.5..0.5 like centered(), so a particle at
// (centered(uv), 0) lands on uv.
const CAMERA = /* glsl */ `
const float CAM_Z = 2.5;
vec3 viewSpace(vec3 p) {
  p.yz = rot2(p_tilt) * p.yz;
  p.xz = rot2(p_spin_t * TAU * 0.25) * p.xz;
  return p;
}`;

const SIM_MAIN = /* glsl */ `
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float id = (float(c.y) * u_side + float(c.x) + 0.5) / u_count;
  vec3 rnd = rand3(uint(c.y) * uint(u_side) + uint(c.x), uint(u_frame) * 7919u + uint(fract(u_time) * 65536.0));
  vec4 pos = texelFetch(s_pos, c, 0), vel = texelFetch(s_vel, c, 0);
  float dt = clamp(u_dt, 0.0, 0.05);
  if (u_init == 1) { pos = vec4(0.0); vel = vec4(0.0); spawn(pos, vel, id, rnd); }
  else {
    simulate(pos, vel, id, rnd, dt);
    if (pos.w <= 0.0) spawn(pos, vel, id, rnd);
  }
  // one NaN particle would stay forever: start it over
  bool bad = any(isnan(pos)) || any(isnan(vel)) || any(isinf(pos)) || any(isinf(vel)) || pos != pos || vel != vel;
  if (bad) { pos = vec4(0.0); vel = vec4(0.0); spawn(pos, vel, id, rnd); }
  o_pos = pos;
  o_vel = vel;
}`;

const VERT_MAIN = /* glsl */ `
void main() {
  int side = int(u_side);
  ivec2 c = ivec2(gl_VertexID % side, gl_VertexID / side);
  vec4 pos = texelFetch(s_pos, c, 0), vel = texelFetch(s_vel, c, 0);
  float id = (float(gl_VertexID) + 0.5) / u_count;
  vec4 lk = look(pos, vel, id);
  vec3 p = viewSpace(pos.xyz);
  float z = CAM_Z - p.z;
  if (z < 0.05 || lk.a <= 0.0 || pos.w <= 0.0) { gl_Position = vec4(3.0, 3.0, 3.0, 1.0); gl_PointSize = 0.0; v_col = vec3(0.0); return; }
  float f = 2.0 * CAM_Z * p_zoom;
  gl_Position = vec4(p.x / u_aspect * f / z, p.y * f / z, clamp(z / 12.0, 0.0, 1.0) * 2.0 - 1.0, 1.0);
  float px = lk.a * p_size * (u_res.y / 1080.0) * (CAM_Z / z);
  gl_PointSize = clamp(px, 1.0, 128.0);
  // below a pixel, dim instead of shrinking so tiny particles don't shimmer
  v_col = max(lk.rgb, 0.0) * p_bright * clamp(px, 0.0, 1.0);
}`;

// Glow is added up (no depth); Bead is a lit sphere and Dot a flat disc, both depth-tested.
const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 v_col;
out vec4 fragColor;
uniform int u_style;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  if (u_style == 0) {
    float a = exp(-r2 * 4.5) * (1.0 - r2);
    fragColor = vec4(v_col * a, a);
  } else if (u_style == 1) {
    vec3 n = vec3(q.x, -q.y, sqrt(1.0 - r2));
    vec3 L = normalize(vec3(-0.45, 0.6, 0.65));
    float d = max(dot(n, L), 0.0);
    float s = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
    fragColor = vec4(min(v_col, vec3(4.0)) * (0.16 + 0.84 * d) + s * 0.55, 1.0);
  } else {
    fragColor = vec4(v_col, 1.0);
  }
}`;

const FADE = /* glsl */ `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D t;
uniform float u_k;
void main() { o = texture(t, v_uv) * u_k; }`;

function stateHead(def, body) {
  return [
    LIB,
    `// ── particles: ${def.title} ──`,
    'uniform sampler2D s_pos;',
    'uniform sampler2D s_vel;',
    'uniform float u_side;',
    'uniform float u_count;',
    'uniform int u_init;',
    // Per-particle randomness from integer hashes (PCG): the prelude's float hashes give
    // visibly correlated values for neighbouring particles. rand(id, salt) is stable per
    // particle and salt; different salts are independent.
    'uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }',
    'float rand(float id, float salt) { return float(pcg(uint(floor(id * u_count)) ^ pcg(uint(abs(salt) * 1000.0)))) / 4294967295.0; }',
    'vec3 rand3(uint a, uint b) { uint h = pcg(a ^ pcg(b)); return vec3(float(h), float(pcg(h)), float(pcg(h + 1u))) / 4294967295.0; }',
    ...uniformDecls(def, body),
  ];
}

export function composeParticles(def) {
  const { sim, look } = def.particles;
  return {
    sim: [...stateHead(def, sim), 'layout(location = 0) out vec4 o_pos;', 'layout(location = 1) out vec4 o_vel;', '#line 1', sim.replace(/\s+$/, ''), SIM_MAIN].join('\n'),
    vert: [...stateHead(def, look), 'out vec3 v_col;', CAMERA, '#line 1', look.replace(/\s+$/, ''), VERT_MAIN].join('\n'),
    frag: FRAG,
  };
}

// What the GLSL tab shows for a particle node.
export function particleSource(def) {
  return `// ── simulation: spawn() and simulate() run once per particle per frame ──\n${def.particles.sim.trim()}\n\n// ── look: colour and size of each particle ──\n${def.particles.look.trim()}\n`;
}

const VERTEX_PASS = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() { v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

function stateTex(gl, side) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, side, side);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export class Particles {
  constructor(gl, quad, parallel = null) {
    this.gl = gl;
    this.quad = quad;
    this.parallel = parallel;
    this.points = gl.createVertexArray(); // no attributes: the vertex shader reads gl_VertexID
    this.fade = createProgram(gl, VERTEX_PASS, FADE);
    this.programs = new Map();
  }

  // { sim, draw }, { error, errors }, or { pending: true } while the driver compiles (see Renderer.programFor)
  program(def) {
    let p = this.programs.get(def.type);
    if (!p) {
      const src = composeParticles(def);
      p = { jobs: [startProgram(this.gl, VERTEX_PASS, src.sim), startProgram(this.gl, src.vert, src.frag)] };
      this.programs.set(def.type, p);
    }
    if (!p.jobs) return p;
    if (!p.jobs.every((j) => programReady(this.gl, this.parallel, j))) return { pending: true };
    const [sim, draw] = p.jobs.map((j) => finishProgram(this.gl, j));
    const errors = [
      ...(sim.errors ?? []).map((e) => ({ ...e, message: `simulation: ${e.message}` })),
      ...(draw.errors ?? []).map((e) => ({ ...e, message: `look: ${e.message}` })),
    ];
    p = errors.length ? { error: true, errors } : { sim, draw };
    this.programs.set(def.type, p);
    return p;
  }

  // (Re)allocates the particle state when the count changes. Returns false without float targets.
  ensure(st, side) {
    if (st.ps?.side === side) return true;
    this.free(st);
    const gl = this.gl;
    const pairs = [0, 1].map(() => {
      const pos = stateTex(gl, side), vel = stateTex(gl, side);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pos, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, vel, 0);
      return { pos, vel, fbo };
    });
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    st.ps = { side, pairs, ping: 0, init: true, ok };
    return ok;
  }

  free(st) {
    if (!st.ps) return;
    const gl = this.gl;
    for (const pr of st.ps.pairs) { gl.deleteTexture(pr.pos); gl.deleteTexture(pr.vel); gl.deleteFramebuffer(pr.fbo); }
    st.ps = null;
  }

  // Binds the state, then `uniforms(program, firstFreeUnit)` sets the node's own uniforms.
  bindState(prog, ps, src, unit) {
    const gl = this.gl, U = prog.uniforms;
    const set = (name, tex) => {
      const u = U.get(name);
      if (!u) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u, unit++);
    };
    set('s_pos', src.pos);
    set('s_vel', src.vel);
    let l;
    if ((l = U.get('u_side'))) gl.uniform1f(l, ps.side);
    if ((l = U.get('u_count'))) gl.uniform1f(l, ps.side * ps.side);
    if ((l = U.get('u_init'))) gl.uniform1i(l, ps.init ? 1 : 0);
    return unit;
  }

  // One simulation step: state[ping] → state[ping ^ 1].
  step(st, prog, uniforms) {
    const gl = this.gl, ps = st.ps;
    const src = ps.pairs[ps.ping], dst = ps.pairs[ps.ping ^ 1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, ps.side, ps.side);
    gl.disable(gl.BLEND);
    gl.useProgram(prog.sim.program);
    uniforms(prog.sim, this.bindState(prog.sim, ps, src, 0));
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    ps.ping ^= 1;
    ps.init = false;
  }

  // Draws the particles into `dst` (a target with depth). `prev` and `keep` fade the
  // last picture underneath for trails; keep = 0 starts from transparent black.
  draw(st, prog, dst, prev, keep, style, uniforms) {
    const gl = this.gl, ps = st.ps;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (prev && keep > 0) {
      gl.useProgram(this.fade.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, prev.tex);
      gl.uniform1i(this.fade.uniforms.get('t'), 0);
      gl.uniform1f(this.fade.uniforms.get('u_k'), keep);
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.useProgram(prog.draw.program);
    uniforms(prog.draw, this.bindState(prog.draw, ps, ps.pairs[ps.ping], 0));
    const u = prog.draw.uniforms.get('u_style');
    if (u) gl.uniform1i(u, style);
    if (style === 0) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
    }
    gl.bindVertexArray(this.points);
    gl.drawArrays(gl.POINTS, 0, ps.side * ps.side);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.quad);
  }
}
