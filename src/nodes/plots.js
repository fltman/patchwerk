// Oldschool sprites and dots, drawn as particles (see "Particle nodes" in CONTRACT.md): nothing is
// simulated, every sprite and dot is placed where its path puts it this frame. Sprites runs a chain
// of balls along sine paths (DYSP, Lissajous, a wave...; with Trails, shadebobs), Plotter turns a
// cloud of dots in 3D and morphs it from one shape to another (lit beads make vector balls).
import { PALETTES, PALETTE_GLSL } from './generators.js';
import { viewParams } from './particles.js';

// the shared view, without the particle count: these draw as many as their own Sprites/Dots say
const view = (o) => viewParams(o).filter((p) => p.name !== 'density');

export default [
  {
    type: 'sprites',
    title: 'Sprites',
    category: 'generator',
    description: 'Demo sprites: a chain of balls on sine paths, each a step behind the last (DYSP, Lissajous, circle, wave, bounce, spiral); with Trails, shadebobs',
    tags: ['sprites', 'dysp', 'bobs', 'shadebobs', 'balls', 'lissajous', 'sine', 'demoscene', 'c64', 'amiga', 'retro', 'oldschool', 'vector balls'],
    params: [
      { name: 'count', label: 'Sprites', min: 1, max: 256, default: 40, step: 1 },
      { name: 'path', label: 'Path', type: 'select', options: ['DYSP', 'Lissajous', 'Circle', 'Wave', 'Bounce', 'Spiral'], default: 0 },
      { name: 'speed', label: 'Speed', min: -3, max: 3, default: 0.6, integrate: true },
      { name: 'fx', label: 'X freq', min: 0, max: 6, default: 2 },
      { name: 'fy', label: 'Y freq', min: 0, max: 6, default: 3 },
      { name: 'spread', label: 'Spread', min: 0, max: 1, default: 0.2 },
      { name: 'width', label: 'Width', min: 0, max: 1, default: 0.85 },
      { name: 'height', label: 'Height', min: 0, max: 1, default: 0.75 },
      { name: 'depth', label: 'Depth', min: 0, max: 1, default: 0.3 },
      { name: 'palette', label: 'Palette', type: 'select', options: PALETTES, default: 5 },
      { name: 'cycle', label: 'Colour cycle', min: -2, max: 2, default: 0.15, integrate: true },
      ...view({ style: 1 }),
    ],
    particles: {
      sim: `
vec3 place(float id) {
  float N = max(p_count, 1.0), i = floor(id * u_count);
  float t = p_speed_t * TAU * 0.25, s = i * p_spread;
  float W = p_width * u_aspect * 0.45, H = p_height * 0.45, Z = p_depth * 0.8;
  vec3 p;
  if (p_path == 0) {
    // DYSP: x and y each the sum of two sines, every sprite a little further along each
    p.x = sin(t * p_fx * 0.5 + s * 1.3) * 0.6 + sin(t * 0.7 + s * 2.1) * 0.4;
    p.y = sin(t * p_fy * 0.5 + s * 1.7) * 0.6 + sin(t * 1.1 + s * 0.9) * 0.4;
    p.z = cos(t * 0.9 + s * 1.1);
  } else if (p_path == 1) {
    float u = t - s;                                        // a chain along one Lissajous figure
    p = vec3(sin(p_fx * u), sin(p_fy * u + 0.5), cos(p_fx * u));
  } else if (p_path == 2) {
    float a = t * max(p_fx, 0.2) * 0.5 + i / N * TAU;
    float r = 0.75 + 0.25 * sin(p_fy * a + t * 2.0);
    p = vec3(cos(a) * r, sin(a) * r, sin(a * 2.0 + t));
  } else if (p_path == 3) {
    float u = fract(i / N - t * 0.04);                      // balls on a wave, scrolling left
    p = vec3(u * 2.0 - 1.0, sin(u * TAU * p_fx * 0.5 + t * p_fy), cos(u * TAU * p_fx * 0.5 + t * p_fy));
  } else if (p_path == 4) {
    float u = t - s;
    p = vec3(sin(p_fx * u * 0.5), 2.0 * abs(sin(p_fy * u * 0.5 + i * 0.3)) - 1.0, cos(p_fx * u * 0.5));
  } else {
    float u = fract(i / N + t * 0.03 * max(p_fy, 0.2));    // a spiral flying at you
    float a = u * TAU * max(p_fx, 0.5) * 2.0 + t;
    float r = 0.15 + 0.85 * u;
    return vec3(cos(a) * r * W, sin(a) * r * H, (u * 2.0 - 1.0) * (0.3 + Z * 1.5));
  }
  return vec3(p.x * W, p.y * H, p.z * Z);
}
void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) { pos = vec4(place(id), 1.0); vel = vec4(0.0); }
void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) { pos = vec4(place(id), 1.0); }`,
      look: PALETTE_GLSL + `
vec4 look(vec4 pos, vec4 vel, float id) {
  float i = floor(id * u_count);
  if (i >= p_count) return vec4(0.0);
  return vec4(palette(fract(i / max(p_count, 1.0) + p_cycle_t), p_palette), 72.0);
}`,
    },
  },

  {
    type: 'plotter',
    title: 'Plotter',
    category: 'generator',
    description: 'Dot plotter: a cloud of dots in a sphere, torus, cube, lattice, spiral, flag, tunnel or knot, turning in 3D and morphing from one to another; as beads, vector balls',
    tags: ['plotter', 'dots', 'dot', 'cloud', '3d', 'vector', 'vector balls', 'morph', 'sphere', 'torus', 'tunnel', 'flag', 'demoscene', 'amiga', 'retro', 'oldschool', 'starball'],
    params: [
      { name: 'shape', label: 'Shape', type: 'select', options: ['Sphere', 'Torus', 'Cube', 'Lattice', 'Spiral', 'Flag', 'Tunnel', 'Knot'], default: 0 },
      { name: 'shape2', label: 'Morph to', type: 'select', options: ['Sphere', 'Torus', 'Cube', 'Lattice', 'Spiral', 'Flag', 'Tunnel', 'Knot'], default: 1 },
      { name: 'morph', label: 'Morph', min: 0, max: 1, default: 0 },
      { name: 'dots', label: 'Dots', min: 8, max: 4096, default: 1200, step: 1 },
      { name: 'radius', label: 'Radius', min: 0.1, max: 1, default: 0.38 },
      { name: 'rx', label: 'Turn X', min: -2, max: 2, default: 0.23, integrate: true },
      { name: 'ry', label: 'Turn Y', min: -2, max: 2, default: 0.37, integrate: true },
      { name: 'rz', label: 'Turn Z', min: -2, max: 2, default: 0.11, integrate: true },
      { name: 'flow', label: 'Flow', min: -3, max: 3, default: 0.6, integrate: true },
      { name: 'pulse', label: 'Pulse', min: 0, max: 1, default: 0 },
      { name: 'colorby', label: 'Colour by', type: 'select', options: ['Depth', 'Height', 'Index'], default: 0 },
      { name: 'palette', label: 'Palette', type: 'select', options: PALETTES, default: 6 },
      { name: 'shade', label: 'Depth shade', min: 0, max: 1, default: 0.75 },
      ...view({ style: 2, size: 1 }),
    ],
    particles: {
      sim: `
vec3 knot(float t) { return vec3((2.0 + cos(3.0 * t)) * cos(2.0 * t), (2.0 + cos(3.0 * t)) * sin(2.0 * t), sin(3.0 * t)) * 0.33; }
// dot i of N on shape s, in about -1..1
vec3 shapeAt(int s, float i, float N) {
  float t = (i + 0.5) / N, f = p_flow_t;
  if (s == 0) {
    float y = 1.0 - 2.0 * t, r = sqrt(max(0.0, 1.0 - y * y)), a = i * 2.39996323;
    return vec3(cos(a) * r, y, sin(a) * r);
  }
  if (s == 1) {
    float M = max(floor(sqrt(N * 2.5)), 3.0), m = max(floor(N / M), 3.0);
    float a = floor(i / m) / M * TAU, b = mod(i, m) / m * TAU;
    vec3 c = vec3(cos(a), 0.0, sin(a));
    return c * 0.72 + (c * cos(b) + vec3(0.0, sin(b), 0.0)) * 0.3;
  }
  if (s == 2) {
    float per = max(floor(N / 6.0), 1.0), face = floor(i / per), j = i - face * per, g = max(floor(sqrt(per)), 2.0);
    vec2 q = vec2(mod(j, g), floor(j / g)) / (g - 1.0) * 2.0 - 1.0;
    q = clamp(q, -1.0, 1.0);
    vec3 p = face < 1.0 ? vec3(1.0, q) : face < 2.0 ? vec3(-1.0, q) : face < 3.0 ? vec3(q.x, 1.0, q.y)
           : face < 4.0 ? vec3(q.x, -1.0, q.y) : face < 5.0 ? vec3(q, 1.0) : vec3(q, -1.0);
    return p * 0.65;
  }
  if (s == 3) {
    float g = max(floor(pow(N, 1.0 / 3.0) + 1e-3), 2.0);
    vec3 q = vec3(mod(i, g), mod(floor(i / g), g), floor(i / (g * g)));
    if (q.z >= g) return vec3(0.0);
    return (q / (g - 1.0) * 2.0 - 1.0) * 0.6;
  }
  if (s == 4) {
    float arm = mod(i, 2.0), u = floor(i / 2.0) / (N * 0.5);
    float a = u * TAU * 4.0 + arm * PI + f;
    return vec3(cos(a) * 0.55, u * 2.0 - 1.0, sin(a) * 0.55);
  }
  if (s == 5) {
    float g = max(floor(sqrt(N * 1.6)), 2.0), rows = max(floor(N / g), 2.0);
    vec2 q = vec2(mod(i, g) / (g - 1.0), floor(i / g) / (rows - 1.0)) * 2.0 - 1.0;
    // a flag facing you, waving from the pole on the left
    float h = 0.22 * sin(q.x * 3.0 - f * 2.0) * cos(q.y * 2.0 - f * 1.3) * (0.4 + 0.6 * (q.x * 0.5 + 0.5));
    return vec3(q.x * 1.25, q.y * 0.8 + h * 0.3, h);
  }
  if (s == 6) {
    // rings flying at you out of the distance, the tunnel bending as they come
    float R = 32.0, m = max(floor(N / R), 3.0), ring = floor(i / m);
    float z = fract(ring / R + f * 0.1);
    float a = mod(i, m) / m * TAU + ring * 0.2;
    vec2 c = vec2(sin(z * 5.0 + f), cos(z * 4.0 + f * 0.8)) * 0.35 * (1.0 - z);
    return vec3(cos(a) + c.x, sin(a) + c.y, z * 14.0 - 9.0);
  }
  // a trefoil knot: a tube of six dots round the curve
  float k = 6.0, tt = floor(i / k) / max(floor(N / k), 1.0) * TAU, b = mod(i, k) / k * TAU;
  vec3 c = knot(tt), T = normalize(knot(tt + 0.01) - c);
  vec3 Nn = normalize(cross(T, vec3(0.0, 0.0, 1.0))), B = cross(T, Nn);
  return c + (Nn * cos(b) + B * sin(b)) * 0.12;
}
mat3 turn(vec3 a) {
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y), cz = cos(a.z), sz = sin(a.z);
  mat3 X = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
  mat3 Y = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  mat3 Z = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
  return Z * Y * X;
}
void place(float id, out vec4 pos, out vec4 vel) {
  float N = max(p_dots, 1.0), i = floor(id * u_count);
  float m = smoothstep(0.0, 1.0, p_morph);
  vec3 p = mix(shapeAt(p_shape, i, N), shapeAt(p_shape2, i, N), m);
  p *= 1.0 + p_pulse * spectrum(0.04) * 0.6;
  // the tunnel and the flag keep facing you: of the turns they take only a little, and Z
  float facing = (p_shape == 5 || p_shape == 6 ? 1.0 - m : 0.0) + (p_shape2 == 5 || p_shape2 == 6 ? m : 0.0);
  vec3 a = vec3(p_rx_t, p_ry_t, p_rz_t) * TAU * 0.25;
  float tun = (p_shape == 6 ? 1.0 - m : 0.0) + (p_shape2 == 6 ? m : 0.0);
  a.xy = mix(a.xy, sin(a.xy) * mix(0.35, 0.06, tun), facing);
  vec3 q = turn(a) * p * p_radius;
  pos = vec4(q, 1.0);
  // what look colours by: height, nearness (the tunnel is far deeper than it is wide), index
  float tunnel = (p_shape == 6 ? 1.0 - m : 0.0) + (p_shape2 == 6 ? m : 0.0);
  float near = mix(q.z / max(p_radius, 1e-3), (q.z / max(p_radius, 1e-3) + 3.0) / 6.0, tunnel);
  vel = vec4(p.y * 0.5 + 0.5, near, i / N, 0.0);
}
void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) { place(id, pos, vel); }
void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) { place(id, pos, vel); }`,
      look: PALETTE_GLSL + `
vec4 look(vec4 pos, vec4 vel, float id) {
  if (floor(id * u_count) >= p_dots) return vec4(0.0);
  float near = clamp(vel.y * 0.5 + 0.5, 0.0, 1.0);           // 1 at the front
  float k = p_colorby == 0 ? near : p_colorby == 1 ? vel.x : vel.z;
  vec3 c = palette(clamp(k, 0.0, 1.0), p_palette) * mix(1.0, 0.15 + 0.85 * near, p_shade);
  return vec4(c, 6.0);
}`,
    },
  },
];
