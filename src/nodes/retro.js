// Oldschool demo effects: copper raster bars, interference rings with their moiré, and the twister.
// (The scroller is in type.js; the Amiga plasma is Plasma with Cycle, Colours and Pixels.)
import { PALETTES, PALETTE_GLSL } from './generators.js';

export default [
  {
    type: 'raster-bars',
    title: 'Raster Bars',
    category: 'generator',
    description: 'Copper bars: shiny bars swinging on sines, the ones behind darker, over a copper gradient',
    tags: ['copper', 'raster', 'bars', 'amiga', 'c64', 'demoscene', 'retro', 'oldschool', 'sine', 'rasterbars'],
    params: [
      { name: 'count', label: 'Bars', min: 1, max: 16, default: 7, step: 1 },
      { name: 'speed', label: 'Speed', min: -3, max: 3, default: 0.5, integrate: true },
      { name: 'spread', label: 'Spread', min: 0, max: 1, default: 0.3 },
      { name: 'amp', label: 'Swing', min: 0, max: 0.5, default: 0.3 },
      { name: 'thick', label: 'Thickness', min: 0.01, max: 0.2, default: 0.05 },
      { name: 'y', label: 'Centre', min: -1, max: 1, default: 0 },
      { name: 'shine', label: 'Shine', min: 0, max: 1, default: 0.6 },
      { name: 'back', label: 'Copper back', min: 0, max: 1, default: 0.25 },
      { name: 'dir', label: 'Direction', type: 'select', options: ['Horizontal', 'Vertical'], default: 0 },
      { name: 'palette', label: 'Palette', type: 'select', options: PALETTES, default: 8 },
    ],
    glsl: PALETTE_GLSL + `
vec4 render(vec2 uv) {
  vec2 c = centered(uv);
  float v = p_dir == 1 ? c.x / u_aspect : c.y;     // across the bars, about -0.5..0.5
  float best = -2.0;
  vec3 col = vec3(0.0);
  float cover = 0.0;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= p_count) break;
    float ph = p_speed_t * TAU * 0.5 + float(i) * p_spread * 1.4;
    float pos = p_y * 0.5 + p_amp * sin(ph);
    float depth = cos(ph);                                  // the bars in front hide the ones behind
    float d = (v - pos) / p_thick;
    if (abs(d) >= 1.0 || depth <= best) continue;
    best = depth;
    float round_ = sqrt(1.0 - d * d);
    vec3 base = palette(0.15 + 0.85 * fract(float(i) / max(p_count, 1.0) + 0.05), p_palette);
    col = base * (0.25 + 0.75 * round_) * (0.55 + 0.45 * depth) + p_shine * pow(round_, 14.0) * vec3(1.0);
    cover = smoothstep(1.0, 0.85, abs(d));
  }
  // the copper list behind: a colour per raster line, in bands
  float line = floor((v + 0.5) * u_res.y / 4.0) * 4.0 / u_res.y;
  vec3 back = palette(fract(line * 1.5 - p_speed_t * 0.1), p_palette) * 0.35 * p_back;
  float bc = p_back > 0.0 ? 1.0 : 0.0;
  return vec4(col * cover + back * (1.0 - cover), max(cover, bc));
}`,
  },
  {
    type: 'kefrens',
    title: 'Kefrens Bars',
    category: 'generator',
    description: 'Kefrens bars: one bar a raster line, each line drawn over the last without clearing, so the swinging bar leaves a curtain of columns',
    tags: ['kefrens', 'alcatraz', 'bars', 'copper', 'amiga', 'demoscene', 'retro', 'oldschool', 'curtain', 'columns'],
    params: [
      { name: 'speed', label: 'Speed', min: -3, max: 3, default: 0.8, integrate: true },
      { name: 'width', label: 'Bar width', min: 0.01, max: 0.2, default: 0.07 },
      { name: 'amp', label: 'Swing', min: 0, max: 1, default: 0.8 },
      { name: 'freq', label: 'Wave', min: 0, max: 12, default: 7 },
      { name: 'freq2', label: 'Wave 2', min: 0, max: 12, default: 3.3 },
      { name: 'lines', label: 'Lines', min: 40, max: 360, default: 180, step: 1 },
      { name: 'top', label: 'Top', min: 0, max: 0.9, default: 0.2 },
      { name: 'palette', label: 'Palette', type: 'select', options: PALETTES, default: 8 },
      { name: 'colors', label: 'Colour spread', min: 0, max: 4, default: 1 },
      { name: 'cycle', label: 'Colour cycle', min: -2, max: 2, default: 0.2, integrate: true },
    ],
    glsl: PALETTE_GLSL + `
float barX(float k) {
  float y = k / p_lines, t = p_speed_t * TAU * 0.25;
  return 0.5 + p_amp * 0.42 * (0.6 * sin(y * p_freq * TAU * 0.5 + t * 1.7) + 0.4 * sin(y * p_freq2 * TAU * 0.5 - t * 1.1 + 1.3));
}
vec4 render(vec2 uv) {
  float yt = 1.0 - uv.y;
  if (yt < p_top) return vec4(0.0);
  int r = int(floor((yt - p_top) / (1.0 - p_top) * p_lines));
  float hw = p_width * 0.5 / u_aspect;                       // half a bar, in uv
  // the line that last drew over this x: walk back up from this line
  for (int j = 0; j < 360; j++) {
    int k = r - j;
    if (k < 0) break;
    float u = (uv.x - barX(float(k))) / hw;
    if (abs(u) < 1.0) {
      float round_ = sqrt(1.0 - u * u);
      vec3 c = palette(fract(float(k) / p_lines * p_colors + p_cycle_t), p_palette);
      return vec4(c * (0.2 + 0.8 * round_) + pow(round_, 12.0) * 0.5, 1.0);
    }
  }
  return vec4(0.0);
}`,
  },
  {
    type: 'interference',
    title: 'Interference',
    category: 'generator',
    description: 'Interference and moiré: rings, lines or spokes from moving centres laid over each other, hard (XOR) or soft',
    tags: ['moire', 'moiré', 'interference', 'rings', 'xor', 'circles', 'op art', 'demoscene', 'retro', 'amiga', 'pattern', 'concentric'],
    params: [
      { name: 'mode', label: 'Pattern', type: 'select', options: ['Rings', 'Lines', 'Spokes', 'Squares', 'Rings + lines'], default: 0 },
      { name: 'sources', label: 'Sources', type: 'select', options: ['2', '3'], default: 0 },
      { name: 'density', label: 'Density', min: 4, max: 160, default: 40 },
      { name: 'speed', label: 'Speed', min: -2, max: 2, default: 0.3, integrate: true },
      { name: 'travel', label: 'Travel', min: 0, max: 1, default: 0.35 },
      { name: 'sharp', label: 'Sharpness', min: 0, max: 1, default: 1 },
      { name: 'combine', label: 'Combine', type: 'select', options: ['XOR', 'Sum'], default: 0 },
      { name: 'zoom', label: 'Zoom', min: 0.3, max: 3, default: 1 },
      { name: 'color', label: 'Color', type: 'color', default: '#ffffff' },
      { name: 'color2', label: 'Color 2', type: 'color', default: '#000000' },
    ],
    glsl: `
// one source's wave at p: -1..1
float wave(vec2 p, vec2 c, float a, int kind) {
  vec2 d = p - c;
  float x;
  if (kind == 0) x = length(d) * p_density;
  else if (kind == 1) x = dot(d, vec2(cos(a), sin(a))) * p_density;
  else if (kind == 2) x = atan(d.y, d.x + 1e-20) / TAU * floor(p_density * 0.5);
  else x = max(abs(d.x), abs(d.y)) * p_density;
  return sin(x * PI);
}
vec4 render(vec2 uv) {
  vec2 p = centered(uv) / p_zoom;
  float t = p_speed_t;
  float r = 0.45 * p_travel;
  vec2 c1 = vec2(sin(t * 0.9), cos(t * 0.7)) * r * vec2(1.6, 1.0);
  vec2 c2 = vec2(sin(t * 0.6 + 2.0), cos(t * 1.1 + 1.0)) * r * vec2(1.6, 1.0);
  vec2 c3 = vec2(sin(t * 0.8 + 4.0), sin(t * 0.5 + 3.0)) * r * vec2(1.6, 1.0);
  int k1 = p_mode == 4 ? 0 : p_mode, k2 = p_mode == 4 ? 1 : p_mode;
  float w1 = wave(p, c1, t * 0.2, k1), w2 = wave(p, c2, t * 0.2 + 1.2, k2);
  float w3 = p_sources == 1 ? wave(p, c3, -t * 0.25 + 2.3, k1) : 1.0;
  float v;
  if (p_combine == 0) v = w1 * w2 * w3;                                   // XOR of the square waves, when sharp
  else v = (w1 + w2 + (p_sources == 1 ? w3 : 0.0)) / (p_sources == 1 ? 3.0 : 2.0);
  // sharp: as hard as a pixel allows (the moiré comes from there), soft: the sines themselves
  float edge = max(fwidth(v), 1e-4);
  float hard = clamp(0.5 + 0.5 * v / edge, 0.0, 1.0);
  float soft = 0.5 + 0.5 * v;
  return vec4(mix(p_color2, p_color, mix(soft, hard, p_sharp)), 1.0);
}`,
  },
  {
    type: 'twister',
    title: 'Twister',
    category: 'generator',
    description: 'The oldschool twister: a square column turning down the screen, its faces lit as they come round',
    tags: ['twister', 'twist', 'column', 'amiga', 'demoscene', 'retro', 'oldschool', 'bar', 'rotate'],
    params: [
      { name: 'twist', label: 'Twist', min: 0, max: 4, default: 1.2 },
      { name: 'speed', label: 'Speed', min: -3, max: 3, default: 0.8, integrate: true },
      { name: 'width', label: 'Width', min: 0.03, max: 0.5, default: 0.16 },
      { name: 'x', label: 'X', min: -1, max: 1, default: 0 },
      { name: 'wobble', label: 'Wobble', min: 0, max: 0.5, default: 0.12 },
      { name: 'wspeed', label: 'Wobble speed', min: -3, max: 3, default: 0.7, integrate: true },
      { name: 'stripes', label: 'Stripes', min: 0, max: 12, default: 4, step: 1 },
      { name: 'palette', label: 'Palette', type: 'select', options: PALETTES, default: 8 },
    ],
    glsl: PALETTE_GLSL + `
vec4 render(vec2 uv) {
  vec2 p = centered(uv);
  float a = p_speed_t * 2.0 + p.y * p_twist * TAU * 0.5 + p_wobble * 2.0 * sin(p.y * 4.0 + p_wspeed_t * 2.0);
  float xc = p_x * u_aspect * 0.5 + p_wobble * sin(p.y * 3.0 + p_wspeed_t * 3.0);
  float x = p.x - xc;
  vec3 col = vec3(0.0);
  float lo = 1e9, hi = -1e9;
  for (int k = 0; k < 4; k++) {
    float xk = p_width * sin(a + float(k) * PI * 0.5);
    lo = min(lo, xk); hi = max(hi, xk);
    float x0 = xk;
    float x1 = p_width * sin(a + float(k + 1) * PI * 0.5);
    if (x1 <= x0 || x < x0 || x > x1) continue;
    float u = (x - x0) / (x1 - x0);
    float lit = (x1 - x0) / (p_width * 1.4142);              // facing us: bright; edge on: dark
    vec3 base = palette(0.3 + 0.7 * float(k) / 3.0, p_palette);
    float stripe = p_stripes > 0.0 ? 0.75 + 0.25 * step(0.5, fract(u * p_stripes)) : 1.0;
    float rim = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.94, u);
    col = base * (0.15 + 0.85 * lit) * stripe * (0.6 + 0.4 * rim) + pow(lit, 8.0) * 0.4;
  }
  float aa = fwidth(x) * 1.5;                                 // only the outline is soft
  float cover = smoothstep(lo - aa * 0.5, lo + aa, x) * smoothstep(hi + aa * 0.5, hi - aa, x);
  return vec4(col * cover, cover);
}`,
  },
];
