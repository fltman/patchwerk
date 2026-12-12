// Particle generators: tens of thousands of points simulated on the GPU, drawn
// as glowing sprites, lit beads or flat dots. See "Particle nodes" in CONTRACT.md.
import { DENSITY_OPTIONS } from '../engine/particles.js';

// The view every particle node has (Sprites and Plotter use it too): how many, how they look, and the camera.
export const viewParams = ({ density = 2, style = 0, size = 1, bright = 1, trail = 0, spin = 0, tilt = 0, zoom = 1 } = {}) => [
  { name: 'density', label: 'Particles', type: 'select', options: DENSITY_OPTIONS, default: density, fixed: true },
  { name: 'style', label: 'Look', type: 'select', options: ['Glow', 'Bead', 'Dot'], default: style },
  { name: 'size', label: 'Size', min: 0.1, max: 4, default: size },
  { name: 'bright', label: 'Brightness', min: 0, max: 3, default: bright },
  { name: 'trail', label: 'Trails', min: 0, max: 0.97, default: trail },
  { name: 'spin', label: 'Spin', min: -1, max: 1, default: spin, integrate: true },
  { name: 'tilt', label: 'Tilt', min: -1.57, max: 1.57, default: tilt },
  { name: 'zoom', label: 'Zoom', min: 0.3, max: 3, default: zoom },
];

export default [
  {
    type: 'swarm',
    title: 'Swarm',
    category: 'generator',
    description: 'Particles thrown into orbit round wandering attractors',
    tags: ['particles', 'orbit', 'gravity', 'attractor', 'galaxy', 'stars', 'gpu'],
    params: [
      { name: 'attractors', label: 'Attractors', min: 1, max: 8, default: 4, step: 1 },
      { name: 'pull', label: 'Pull', min: 0, max: 3, default: 1 },
      { name: 'swirl', label: 'Swirl', min: 0, max: 3, default: 0.8 },
      { name: 'speed', label: 'Wander', min: -2, max: 2, default: 0.35, integrate: true },
      { name: 'colorA', label: 'Slow', type: 'color', default: '#ff2a6d' },
      { name: 'colorB', label: 'Fast', type: 'color', default: '#7df9ff' },
      ...viewParams({ trail: 0.6, bright: 0.8 }),
    ],
    particles: {
      sim: `
vec3 attractor(int k) {
  float t = p_speed_t, f = float(k);
  return vec3(sin(t * 0.73 + f * 2.1) * 0.45, sin(t * 0.91 + f * 1.3 + 1.0) * 0.28, sin(t * 0.57 + f * 3.7 + 2.0) * 0.3);
}

void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) {
  int k = int(floor(rnd.x * p_attractors));
  vec3 dir = randDir(rnd.yz);
  pos.xyz = attractor(k) + dir * (0.04 + 0.2 * rnd.x);
  vel.xyz = normalize(cross(dir, vec3(0.3, 1.0, 0.1))) * (0.4 + 0.5 * rnd.z);
  pos.w = 2.0 + 6.0 * rnd.z;
  if (u_init == 1) pos.w *= rnd.y;
  vel.w = 0.0; // age
}

void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) {
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    if (k >= int(p_attractors)) break;
    vec3 d = attractor(k) - pos.xyz;
    float r2 = dot(d, d) + 0.004;
    acc += d * (p_pull * 0.06 / (r2 * sqrt(r2)));
    vec3 axis = normalize(vec3(sin(float(k) * 1.7), 1.0, cos(float(k) * 2.3)));
    acc += cross(d, axis) * (p_swirl * 0.12 / r2);
  }
  vel.xyz += acc * dt;
  float sp = length(vel.xyz);
  if (sp > 3.0) vel.xyz *= 3.0 / sp;
  vel.xyz *= pow(0.8, dt);
  pos.xyz += vel.xyz * dt;
  pos.w -= dt;
  vel.w += dt;
}`,
      look: `
vec4 look(vec4 pos, vec4 vel, float id) {
  float sp = length(vel.xyz);
  vec3 c = mix(p_colorA, p_colorB, smoothstep(0.1, 1.0, sp));
  float fade = smoothstep(0.0, 0.4, vel.w) * smoothstep(0.0, 0.8, pos.w);
  return vec4(c * fade * 0.9, 2.4 + 1.5 * rand(id, 31.7));
}`,
    },
  },

  {
    type: 'flow-field',
    title: 'Flow Field',
    category: 'generator',
    description: 'Particles drifting along curling 3D noise currents',
    tags: ['particles', 'curl', 'noise', 'smoke', 'stream', 'fluid', 'hair', 'gpu'],
    params: [
      { name: 'scale', label: 'Scale', min: 0.3, max: 6, default: 1.3 },
      { name: 'flow', label: 'Flow', min: 0, max: 3, default: 0.8 },
      { name: 'evolve', label: 'Evolve', min: 0, max: 2, default: 0.15, integrate: true },
      { name: 'emitter', label: 'Emitter', type: 'select', options: ['Ball', 'Ring', 'Screen', 'Point'], default: 0 },
      { name: 'spread', label: 'Spread', min: 0.05, max: 1, default: 0.5 },
      { name: 'life', label: 'Life', min: 0.5, max: 10, default: 4 },
      { name: 'colorA', label: 'Born', type: 'color', default: '#ffe066' },
      { name: 'colorB', label: 'Dying', type: 'color', default: '#ff2a6d' },
      ...viewParams({ trail: 0.75, bright: 0.7, size: 0.8 }),
    ],
    particles: {
      sim: `
vec3 emit(vec3 r) {
  if (p_emitter == 0) return randDir(r.xy) * pow(r.z, 0.33) * p_spread * 0.6;
  if (p_emitter == 1) { float a = r.x * TAU; return vec3(cos(a), (r.y - 0.5) * 0.04, sin(a)) * p_spread * 0.6; }
  if (p_emitter == 2) return vec3((r.x - 0.5) * u_aspect, r.y - 0.5, (r.z - 0.5) * 0.3) * (0.4 + p_spread * 1.2);
  return randDir(r.xy) * 0.01;
}

void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) {
  pos.xyz = emit(rnd);
  pos.w = p_life * (0.4 + 0.6 * rnd.x);
  if (u_init == 1) pos.w *= rnd.y;
  vel = vec4(0.0);
}

void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) {
  vec3 v = curl(pos.xyz * p_scale + vec3(0.0, 0.0, p_evolve_t)) * p_flow * 0.25;
  vel.xyz = mix(vel.xyz, v, 1.0 - pow(0.02, dt));
  pos.xyz += vel.xyz * dt;
  pos.w -= dt;
  vel.w += dt;
}`,
      look: `
vec4 look(vec4 pos, vec4 vel, float id) {
  float t = vel.w / max(vel.w + pos.w, 1e-3); // 0 newborn → 1 dying
  vec3 c = mix(p_colorA, p_colorB, t);
  float fade = smoothstep(0.0, 0.3, vel.w) * smoothstep(0.0, 0.6, pos.w);
  return vec4(c * fade * 1.8, 2.4 + rand(id, 13.1));
}`,
    },
  },

  {
    type: 'dissolve',
    title: 'Dissolve',
    category: 'generator',
    description: 'Rebuilds an image out of particles, then blows it away as smoke, shrapnel, a vortex or dust',
    tags: ['particles', 'disintegrate', 'explode', 'shatter', 'dust', 'smoke', 'image', 'morph', 'gpu'],
    inputs: [{ name: 'src', label: 'Image' }],
    params: [
      { name: 'scatter', label: 'Scatter', min: 0, max: 1, default: 0 },
      { name: 'mode', label: 'Mode', type: 'select', options: ['Smoke', 'Explode', 'Vortex', 'Wind', 'Crumble'], default: 0 },
      { name: 'order', label: 'Order', type: 'select', options: ['Noise', 'Sweep', 'From centre', 'Random', 'Dark first'], default: 0 },
      { name: 'force', label: 'Force', min: 0, max: 3, default: 1 },
      { name: 'snap', label: 'Rebuild', min: 1, max: 20, default: 7 },
      { name: 'relief', label: 'Relief', min: 0, max: 1, default: 0.3 },
      ...viewParams({ style: 2, size: 1 }),
    ],
    particles: {
      sim: `
// each particle has a home cell on a grid over the picture
vec2 homeUV(float id) {
  float cols = floor(sqrt(u_count * u_aspect));
  float rows = floor(u_count / cols);
  float i = floor(id * u_count);
  return vec2((mod(i, cols) + 0.5) / cols, (floor(i / cols) + 0.5) / rows);
}
vec3 home(vec2 uv) {
  float l = luma(textureLod(t_src, uv, 0.0).rgb);
  return vec3((uv - 0.5) * vec2(u_aspect, 1.0), l * p_relief * 0.2);
}
// when this particle lets go as Scatter rises
float threshold(vec2 uv, float id) {
  if (p_order == 0) return clamp(snoise(vec3(uv * 3.0, 1.7)) * 0.5 + 0.5 + (rand(id, 41.0) - 0.5) * 0.08, 0.0, 1.0);
  if (p_order == 1) return clamp(uv.x * 0.94 + rand(id, 41.0) * 0.06, 0.0, 1.0);
  if (p_order == 2) return clamp(length((uv - 0.5) * vec2(u_aspect, 1.0)) * 1.1 + rand(id, 41.0) * 0.05, 0.0, 1.0);
  if (p_order == 3) return rand(id, 41.0);
  return clamp(luma(textureLod(t_src, uv, 0.0).rgb) + rand(id, 41.0) * 0.05, 0.0, 1.0);
}

void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) {
  pos = vec4(home(homeUV(id)), 1.0);
  vel = vec4(0.0);
}

void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) {
  vec2 uv = homeUV(id);
  pos.w = 1.0;
  if (p_scatter > threshold(uv, id) * 0.999 + 0.0005) {
    vec3 p = pos.xyz;
    float age = vel.w;
    vec3 acc;
    if (p_mode == 0) acc = vec3(0.0, 0.3, 0.0) + curl(p * 2.5 + vec3(0.0, 0.0, u_time * 0.15)) * 0.6 - vel.xyz * 0.7;
    else if (p_mode == 1) {
      vec3 d = p - vec3(0.0, 0.0, -0.25);
      acc = normalize(d + 1e-4) * (age < 0.12 ? 9.0 : 0.0) + curl(p * 3.0) * 0.15 - vel.xyz * 0.5;
    }
    else if (p_mode == 2) acc = vec3(-p.y, p.x, 0.0) * 3.0 - vec3(p.xy, 0.0) * 0.9 + vec3(0.0, 0.0, 0.25) + curl(p * 3.0) * 0.2 - vel.xyz * 0.6;
    else if (p_mode == 3) acc = vec3(1.4, 0.1, 0.0) + curl(p * 2.0 + vec3(u_time * 0.2, 0.0, 0.0)) * 0.7 - vel.xyz * 0.5;
    else acc = vec3((rnd.xy - 0.5) * 0.4, 0.0) + vec3(0.0, -1.6, 0.0) - vel.xyz * 0.15;
    vel.xyz += acc * p_force * dt;
    pos.xyz += vel.xyz * dt;
    if (p_mode == 4 && pos.y < -0.5) { pos.y = -0.5; vel.y = abs(vel.y) * 0.25; vel.xz *= 0.6; }
    vel.w += dt;
  } else {
    // spring back home: the picture rebuilds itself
    float k = min(p_snap * p_snap * mix(0.5, 1.0, rand(id, 7.7)), 0.4 / (dt * dt + 1e-6));
    vel.xyz += ((home(uv) - pos.xyz) * k - vel.xyz * 2.0 * sqrt(k)) * dt;
    pos.xyz += vel.xyz * dt;
    vel.w = 0.0;
  }
}`,
      look: `
vec2 homeUV(float id) {
  float cols = floor(sqrt(u_count * u_aspect));
  float rows = floor(u_count / cols);
  float i = floor(id * u_count);
  return vec2((mod(i, cols) + 0.5) / cols, (floor(i / cols) + 0.5) / rows);
}

vec4 look(vec4 pos, vec4 vel, float id) {
  vec2 uv = homeUV(id);
  if (uv.y > 1.0) return vec4(0.0);
  vec4 s = textureLod(t_src, uv, 0.0);
  if (s.a < 0.02) return vec4(0.0);
  vec3 c = s.rgb / s.a;
  if (p_mode == 0 || p_mode == 3) c *= exp(-vel.w * 0.35); // smoke and wind thin out as they go
  float rows = floor(u_count / floor(sqrt(u_count * u_aspect)));
  return vec4(c, 1080.0 / rows * 1.25 * sqrt(s.a));
}`,
    },
  },

  {
    type: 'morph',
    title: 'Morph',
    category: 'generator',
    description: 'Beads that pull together into a sphere, cube, torus, knot, spiral or sheet and ripple with the music',
    tags: ['particles', 'shape', 'sphere', 'torus', 'knot', 'beads', 'metamorph', 'transform', 'gpu'],
    params: [
      { name: 'shape', label: 'Shape', type: 'select', options: ['Sphere', 'Cube', 'Torus', 'Knot', 'Spiral', 'Sheet'], default: 0 },
      { name: 'radius', label: 'Radius', min: 0.1, max: 0.6, default: 0.3 },
      { name: 'snap', label: 'Snap', min: 0.5, max: 20, default: 4 },
      { name: 'scatter', label: 'Scatter', min: 0, max: 1, default: 0 },
      { name: 'ripple', label: 'Ripple', min: 0, max: 1, default: 0.35 },
      { name: 'twist', label: 'Twist', min: -3, max: 3, default: 0 },
      { name: 'wobble', label: 'Wobble', min: 0, max: 2, default: 0.3, integrate: true },
      { name: 'colorA', label: 'Rest', type: 'color', default: '#e8e8f0' },
      { name: 'colorB', label: 'Moved', type: 'color', default: '#ff1f3d' },
      ...viewParams({ style: 1, spin: 0.15, tilt: 0.35 }),
    ],
    particles: {
      sim: `
// a point on the chosen surface, spread evenly by particle index
vec3 surface(int s, float id, out vec3 n) {
  float N = u_count, i = floor(id * N);
  if (s == 0) {
    float y = 1.0 - 2.0 * id, r = sqrt(max(0.0, 1.0 - y * y)), a = i * 2.39996323;
    n = vec3(cos(a) * r, y, sin(a) * r);
    return n;
  }
  if (s == 1) {
    float per = floor(N / 6.0), f = floor(i / per), j = i - f * per, g = floor(sqrt(per));
    vec2 q = (vec2(mod(j, g), floor(j / g)) + 0.5) / g * 2.0 - 1.0;
    if (f > 5.0) q = vec2(3.0);
    vec3 p;
    if (f < 1.0) { p = vec3(1.0, q); n = vec3(1.0, 0.0, 0.0); }
    else if (f < 2.0) { p = vec3(-1.0, q); n = vec3(-1.0, 0.0, 0.0); }
    else if (f < 3.0) { p = vec3(q.x, 1.0, q.y); n = vec3(0.0, 1.0, 0.0); }
    else if (f < 4.0) { p = vec3(q.x, -1.0, q.y); n = vec3(0.0, -1.0, 0.0); }
    else if (f < 5.0) { p = vec3(q, 1.0); n = vec3(0.0, 0.0, 1.0); }
    else { p = vec3(q, -1.0); n = vec3(0.0, 0.0, -1.0); }
    return p * 0.72;
  }
  if (s == 2) {
    float major = floor(sqrt(N * 3.75)), minor = floor(N / major);
    float a = floor(i / minor) / major * TAU, b = mod(i, minor) / minor * TAU;
    vec3 c = vec3(cos(a), 0.0, sin(a));
    n = c * cos(b) + vec3(0.0, sin(b), 0.0);
    return c * 0.75 + n * 0.2;
  }
  if (s == 3) {
    float rings = floor(sqrt(N * 10.0)), m = floor(N / rings);
    float t = floor(i / m) / rings * TAU, b = mod(i, m) / m * TAU;
    vec3 k = vec3(sin(t) + 2.0 * sin(2.0 * t), cos(t) - 2.0 * cos(2.0 * t), -sin(3.0 * t)) * 0.27;
    vec3 T = normalize(vec3(cos(t) + 4.0 * cos(2.0 * t), -sin(t) + 4.0 * sin(2.0 * t), -3.0 * cos(3.0 * t)));
    vec3 Nn = normalize(cross(T, vec3(0.0, 0.0, 1.0)) + 1e-4);
    vec3 B = cross(T, Nn);
    n = Nn * cos(b) + B * sin(b);
    return k + n * 0.13;
  }
  if (s == 4) {
    float arm = mod(i, 3.0), along = floor(i / 3.0) / (N / 3.0);
    float a = arm * TAU / 3.0 + along * TAU * 1.3;
    float h = (rand(id, 97.0) - 0.5) * 0.12 * (1.0 - along);
    float w = (rand(id, 31.0) - 0.5) * 0.18 * along;
    n = vec3(0.0, 1.0, 0.0);
    return vec3(cos(a + w) * along, h, sin(a + w) * along) * 1.1;
  }
  float g = floor(sqrt(N * u_aspect)), rows = floor(N / g);
  vec2 q = vec2(mod(i, g) / g - 0.5, floor(i / g) / rows - 0.5);
  n = vec3(0.0, 0.0, 1.0);
  return vec3(q.x * u_aspect, q.y, 0.0) * 1.6;
}

vec3 target(float id, out float moved) {
  vec3 n;
  vec3 p = surface(p_shape, id, n) * p_radius / 0.3 * 0.3;
  float c = cos(p.y * p_twist * 3.0), s = sin(p.y * p_twist * 3.0);
  p.xz = mat2(c, s, -s, c) * p.xz;
  n.xz = mat2(c, s, -s, c) * n.xz;
  float band = fract(0.5 + 0.5 * n.y + 0.13 * snoise(p * 4.0 + p_wobble_t));
  float amp = spectrum(band * 0.7) * p_ripple;
  float sc = p_scatter * (0.4 + 0.6 * rand(id, 3.3));
  vec3 drift = vec3(snoise(p * 3.0 + p_wobble_t), snoise(p * 3.0 + 19.1 + p_wobble_t), snoise(p * 3.0 + 41.7 + p_wobble_t));
  moved = amp + sc;
  return p + n * amp * 0.18 * p_radius / 0.3 + (drift * 0.7 + n * 0.5) * sc;
}

void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) {
  float m;
  pos = vec4(target(id, m) + randDir(rnd.xy) * (0.6 + rnd.z), 1.0);
  vel = vec4(0.0);
}

void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) {
  float moved;
  vec3 t = target(id, moved);
  float k = min(p_snap * p_snap * mix(0.35, 1.0, rand(id, 13.1)), 0.4 / (dt * dt + 1e-6));
  vel.xyz += ((t - pos.xyz) * k - vel.xyz * 1.6 * sqrt(k)) * dt;
  pos.xyz += vel.xyz * dt;
  pos.w = 1.0;
  vel.w = mix(vel.w, moved + length(t - pos.xyz) * 2.0, 1.0 - pow(0.001, dt));
}`,
      look: `
vec4 look(vec4 pos, vec4 vel, float id) {
  vec3 c = mix(p_colorA, p_colorB, smoothstep(0.08, 0.45, vel.w));
  float spacing = p_shape == 5 ? 1.6 * sqrt(u_aspect / u_count) : p_radius * sqrt(12.0 / u_count);
  return vec4(c, 1080.0 * spacing * 1.2);
}`,
    },
  },

  {
    type: 'galaxy',
    title: 'Galaxy',
    category: 'generator',
    description: 'A spiral galaxy of stars with a hot core, breathing with the bass',
    tags: ['particles', 'spiral', 'stars', 'nebula', 'space', 'cosmos', 'gpu'],
    params: [
      { name: 'arms', label: 'Arms', min: 1, max: 6, default: 3, step: 1 },
      { name: 'twist', label: 'Twist', min: 0, max: 4, default: 1.6 },
      { name: 'speed', label: 'Rotation', min: -1, max: 1, default: 0.12, integrate: true },
      { name: 'spread', label: 'Arm width', min: 0, max: 1, default: 0.35 },
      { name: 'thickness', label: 'Thickness', min: 0, max: 0.3, default: 0.05 },
      { name: 'pulse', label: 'Pulse', min: 0, max: 1, default: 0.3 },
      { name: 'core', label: 'Core', min: 0, max: 1, default: 0.6 },
      { name: 'colorA', label: 'Core', type: 'color', default: '#ffd9a0' },
      { name: 'colorB', label: 'Arms', type: 'color', default: '#5a7dff' },
      ...viewParams({ tilt: 1.0, bright: 0.8 }),
    ],
    particles: {
      sim: `
void place(inout vec4 pos, inout vec4 vel, float id) {
  float h1 = rand(id, 12.9898), h2 = rand(id, 78.233), h3 = rand(id, 37.719), h4 = rand(id, 4.581);
  float r = pow(h1, 1.7) * 0.62 + 0.01;
  float arm = floor(h2 * p_arms);
  float off = (h3 + rand(id, 3.17) - 1.0) * p_spread * 1.6;
  float ang = arm * TAU / p_arms + r * p_twist * 4.0 + off - p_speed_t * TAU * 0.25;
  float y = (h4 - 0.5) * p_thickness * (1.0 - r);
  // the bulge: a ball of old stars round the core, not a stick through it
  vec3 ball = randDir(vec2(rand(id, 5.1), rand(id, 6.2))) * exp(-r * 9.0) * 0.1 * rand(id, 7.3);
  float breathe = 1.0 + p_pulse * spectrum(0.04) * 0.25;
  pos = vec4((vec3(cos(ang) * r, y, sin(ang) * r) + ball) * breathe, 1.0);
  vel = vec4(0.0, 0.0, 0.0, r);
}
void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) { place(pos, vel, id); }
void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) { place(pos, vel, id); }`,
      look: `
vec4 look(vec4 pos, vec4 vel, float id) {
  float r = vel.w;
  vec3 c = mix(p_colorA, p_colorB, smoothstep(0.02, 0.35, r));
  c *= 0.4 + p_core * 2.5 * exp(-r * 9.0);
  c *= 0.75 + 0.25 * sin(u_time * 3.0 + id * 977.0);
  float big = step(0.996, rand(id, 5.31));
  return vec4(c * (1.0 + big * 2.0), 1.6 + 1.6 * rand(id, 61.3) + big * 4.0);
}`,
    },
  },

  {
    type: 'bursts',
    title: 'Bursts',
    category: 'generator',
    description: 'Firework bursts of sparks, fired on every hit or at a steady rate',
    tags: ['particles', 'fireworks', 'explosion', 'kick', 'beat', 'sparks', 'flower', 'gpu'],
    params: [
      { name: 'hit', label: 'Fire', min: 0, max: 1, default: 0, trigger: true, raw: true },
      { name: 'auto', label: 'Auto rate', min: 0, max: 4, default: 0.8, integrate: true },
      { name: 'power', label: 'Power', min: 0.2, max: 2, default: 1 },
      { name: 'gravity', label: 'Gravity', min: 0, max: 2, default: 0.5 },
      { name: 'petals', label: 'Petals', min: 0, max: 12, default: 0, step: 1 },
      { name: 'spread', label: 'Spread', min: 0, max: 1, default: 0.6 },
      { name: 'life', label: 'Life', min: 0.5, max: 4, default: 1.8 },
      { name: 'colorA', label: 'Hot', type: 'color', default: '#fff3b0' },
      { name: 'colorB', label: 'Cool', type: 'color', default: '#ff2a6d' },
      ...viewParams({ trail: 0.55, density: 1, bright: 1.2 }),
    ],
    particles: {
      sim: `
const float GROUPS = 12.0; // bursts in the air at once; burst n uses group n mod 12

float fired() { return p_hit_count + floor(p_auto_t); }
float latest(float g) { float t = fired(); return t - 1.0 - mod(t - 1.0 - g, GROUPS); }

void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd) {
  // asleep until the next burst of its group (old bursts don't all go off at load)
  pos = vec4(0.0, -9.0, 0.0, 1e6);
  vel = vec4(0.0, 0.0, 0.0, latest(floor(id * GROUPS)));
}

void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt) {
  float n = latest(floor(id * GROUPS));
  if (n >= 0.0 && vel.w != n) {
    vec3 centre = (rand3(uint(n) + 77u, 3u) - 0.5) * vec3(u_aspect * 0.8, 0.6, 0.5) * p_spread;
    vec3 d = randDir(vec2(rand(id, n * 4.0 + 1.0), rand(id, n * 4.0 + 2.0)));
    float sp = p_power * (0.4 + 0.6 * sqrt(rand(id, n * 4.0 + 3.0)));
    if (p_petals > 0.5) sp *= 0.3 + 0.7 * pow(abs(cos(atan(d.y, d.x) * p_petals * 0.5)), 2.0);
    pos = vec4(centre, p_life * (0.6 + 0.4 * rand(id, n * 4.0 + 4.0)));
    vel = vec4(d * sp * 0.65, n);
    return;
  }
  if (pos.w > 1e5) return;
  vel.xyz += vec3(0.0, -p_gravity * 0.5, 0.0) * dt;
  vel.xyz *= pow(0.3, dt);
  pos.xyz += vel.xyz * dt;
  pos.w -= dt;
  if (pos.w <= 0.0) pos = vec4(0.0, -9.0, 0.0, 1e6); // burnt out: asleep, but remembers its burst
}`,
      look: `
vec4 look(vec4 pos, vec4 vel, float id) {
  if (pos.w > 1e5 || vel.w < 0.0) return vec4(0.0);
  float t = clamp(pos.w / p_life, 0.0, 1.0);
  vec3 c = mix(p_colorB, p_colorA, t * t);
  float flicker = t < 0.3 ? step(0.4, rand(id, 91.0 + floor(u_time * 24.0))) : 1.0;
  return vec4(c * smoothstep(0.0, 0.25, t) * flicker * 2.0, 3.0 + 3.0 * t);
}`,
    },
  },
];
