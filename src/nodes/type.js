// Text that moves letter by letter: Text FX (titles that wave, bounce, type, scramble, fly in)
// and Scroller (the demoscene scroller: sine, DYCP, DYSP, a mirror underneath). Both draw from the
// glyph atlas in glyphs.js and get their letters through `data` (t_data, see CONTRACT.md).
import { FONTS, POOL, SPACE, CELL, atlasCanvas, glyphIndex, textLines, GLYPH_GLSL } from './glyphs.js';

const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const rnd = (i, salt) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x); };
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
function easeOutBounce(t) {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}

const LOOKS = ['Smooth', 'Chunky 8', 'Chunky 16'];
const CHUNKY = 'float chunky = p_look == 1 ? 8.0 : p_look == 2 ? 16.0 : 0.0;';
const MAX_LETTERS = 64;
export const TEXT_FX = ['Wave', 'Bounce', 'Pop', 'Typewriter', 'Scramble', 'Shake', 'Drop in', 'Assemble', 'Burst', 'Rock', 'Spread', 'Flip', 'Zoom in'];

// where each letter of the text sits, in font sizes, lines centred on 0
function layout(text, advance) {
  const lines = textLines(text).slice(0, 8);
  const letters = [];
  let widest = 0;
  lines.forEach((line, li) => {
    const row = [];
    let x = 0;
    for (const ch of line) {
      const g = glyphIndex(ch), w = advance[g] || 0.5;
      row.push({ g, x: x + w / 2 });
      x += w;
    }
    widest = Math.max(widest, x);
    const y = ((lines.length - 1) / 2 - li) * 1.1;
    for (const l of row) if (l.g !== SPACE && letters.length < MAX_LETTERS - 1) letters.push({ g: l.g, x: l.x - x / 2, y });
  });
  return { letters, widest: Math.max(widest, 0.5), lines: lines.length };
}

export default [
  {
    type: 'text-fx',
    title: 'Text FX',
    category: 'generator',
    description: 'A title that moves letter by letter: wave, bounce, pop, typewriter, scramble, shake, drop in, assemble, burst, rock, spread, flip, zoom in',
    tags: ['text', 'type', 'title', 'kinetic', 'typography', 'letters', 'typewriter', 'scramble', 'decode', 'bounce', 'wave', 'animated text', 'font'],
    samplers: ['canvas'],
    canvas: atlasCanvas,
    params: [
      { name: 'text', label: 'Text', type: 'text', default: 'PATCHWERK' },
      { name: 'font', label: 'Font', type: 'select', options: FONTS, default: 0, fixed: true },
      { name: 'effect', label: 'Effect', type: 'select', options: TEXT_FX, default: 0 },
      { name: 'amount', label: 'Amount', min: 0, max: 1, default: 0.5 },
      { name: 'speed', label: 'Speed', min: -4, max: 4, default: 1, integrate: true },
      { name: 'stagger', label: 'Stagger', min: 0, max: 1, default: 0.5 },
      { name: 'progress', label: 'Progress', min: 0, max: 1, default: 1 },
      { name: 'hit', label: 'Hit', min: 0, max: 1, default: 0, trigger: true, raw: true },
      { name: 'size', label: 'Size', min: 0.1, max: 3, default: 1 },
      { name: 'x', label: 'X', min: -1, max: 1, default: 0 },
      { name: 'y', label: 'Y', min: -1, max: 1, default: 0 },
      { name: 'look', label: 'Look', type: 'select', options: LOOKS, default: 0 },
      { name: 'color', label: 'Color', type: 'color', default: '#ffffff' },
      { name: 'color2', label: 'Color 2', type: 'color', default: '#ff2bd6' },
      { name: 'glow', label: 'Glow', min: 0, max: 3, default: 0.6 },
    ],
    // Each letter as three texels: its box (for skipping it), its middle and size (a negative
    // width is a mirrored letter), and its glyph, opacity, colour (0 = Color, 1 = Color 2) and turn.
    data(p, st, f, info) {
      if (!info) return null;
      const key = `${p.text}\u0000${p.font}`;
      if (st.fxKey !== key) { st.fxKey = key; st.fxLayout = layout(p.text, info.advance); }
      const { letters, widest } = st.fxLayout;
      const n = letters.length;
      const out = (st.fxArray ??= new Float32Array(MAX_LETTERS * 12));
      const F = Math.min(0.22, (0.9 * f.aspect) / widest) * p.size;   // a font size, in frame heights
      const ox = p.x * f.aspect * 0.5, oy = p.y * 0.5;
      const A = p.amount, Sg = p.stagger, P = p.progress, T = st.phases?.speed ?? 0;
      const trig = st.triggers?.hit, hits = !!trig && trig.count > 0;
      const period = 60 / (f.bpm || 120);
      // how long ago the last hit reached letter i: hits if they come, else the beat
      const ageOf = (i) => (hits ? trig.since - i * Sg * 0.04 : ((((f.beat - i * Sg * 0.12) % 1) + 1) % 1) * period);
      const reveal = (i) => clamp01(P * (1 + Sg) - (n > 1 ? i / (n - 1) : 0) * Sg);
      let count = 0;
      const put = (g, x, y, sx, sy, rot, alpha, ct) => {
        if (alpha <= 0.002 || Math.abs(sx) < 1e-3 || Math.abs(sy) < 1e-3) return;
        const side = F * CELL, cx = ox + x * F, cy = oy + y * F;
        const r = 0.75 * side * Math.max(Math.abs(sx), Math.abs(sy)) * 1.42;
        out.set([cx - r, cy - r, cx + r, cy + r, cx, cy, side * sx, side * sy, g, alpha, ct, rot], count++ * 12);
      };
      letters.forEach((l, i) => {
        const k = n > 1 ? i / (n - 1) : 0;
        let dx = 0, dy = 0, sx = 1, sy = 1, rot = 0, alpha = 1, g = l.g;
        switch (p.effect | 0) {
          case 0: dy = A * 0.5 * Math.sin(TAU * (T * 0.5 - i * Sg * 0.15)); break;
          case 1: { const x = ageOf(i) / 0.4; if (x >= 0 && x <= 1) dy = A * 1.2 * 4 * x * (1 - x); break; }
          case 2: { const a = ageOf(i); if (a >= 0) sx = sy = 1 + A * 0.9 * Math.exp(-a / 0.12); break; }
          case 3: {
            const r = P * n - i;
            alpha = r > 0 ? 1 : 0;
            if (r > 0 && r < 0.5) sx = sy = 1 + A * 0.8 * (1 - r * 2);
            break;
          }
          case 4: {
            const decoding = hits && trig.since < 0.25 + k * Sg * 0.5;
            if (reveal(i) < 1 || decoding) g = POOL[Math.floor(rnd(i, Math.floor(T * 15 + i * 0.37)) * POOL.length)];
            break;
          }
          case 5: {
            const burst = hits ? A * 0.6 * Math.exp(-Math.max(0, ageOf(i)) / 0.15) : 0;
            dx = A * 0.12 * Math.sin(T * 37 + i * 13.1) + burst * (rnd(i, Math.floor(trig?.count ?? 0)) * 2 - 1);
            dy = A * 0.12 * Math.sin(T * 41 + i * 7.7) + burst * (rnd(i + 50, Math.floor(trig?.count ?? 0)) * 2 - 1);
            break;
          }
          case 6: { const r = reveal(i); dy = (1 - easeOutBounce(r)) * 4; alpha = r > 0 ? 1 : 0; break; }
          case 7: {
            const e = easeOutCubic(reveal(i));
            dx = (rnd(i, 1) * 2 - 1) * 6 * (1 - e);
            dy = (rnd(i, 2) * 2 - 1) * 3 * (1 - e);
            rot = (rnd(i, 3) - 0.5) * 8 * (1 - e);
            sx = sy = 1 + 2 * (1 - e);
            alpha = e;
            break;
          }
          case 8: {
            const a = ageOf(i), e = a >= 0 ? Math.exp(-a / 0.35) * A : 0;
            const vx = l.x + (rnd(i, 5) - 0.5), vy = l.y + (rnd(i, 6) - 0.5) + 0.3, len = Math.hypot(vx, vy) || 1;
            dx = (vx / len) * e * 3;
            dy = (vy / len) * e * 3;
            rot = (rnd(i, 4) - 0.5) * e * 4;
            break;
          }
          case 9: rot = A * 0.7 * Math.sin(TAU * (T * 0.5 - i * Sg * 0.15)); break;
          case 10: {
            const a = ageOf(i), kick = hits && a >= 0 ? Math.exp(-a / 0.2) : 0;
            dx = l.x * A * (0.8 * (0.5 + 0.5 * Math.sin(TAU * T * 0.25)) + 0.5 * kick);
            break;
          }
          case 11: { const x = clamp01(ageOf(i) / 0.5); sx = Math.cos(TAU * easeInOut(x)); break; }
          case 12: { const e = easeOutCubic(reveal(i)); sx = sy = 1 + (1 - e) * 8; alpha = e; break; }
          default: break;
        }
        put(g, l.x + dx, l.y + dy, sx, sy, rot, alpha, k);
      });
      // the typewriter's cursor, just after the last letter typed, blinking
      if ((p.effect | 0) === 3 && P < 1 && n && Math.floor(f.time * 2.5) % 2 === 0) {
        const typed = Math.floor(P * n), l = letters[Math.max(0, typed - 1)];
        put(glyphIndex('_'), l.x + (typed ? 0.6 : -0.6), l.y, 1, 1, 0, 1, 1);
      }
      return { array: out, count };
    },
    glsl: GLYPH_GLSL + `
vec4 render(vec2 uv) {
  vec2 pc = centered(uv);
  ${CHUNKY}
  float best = 0.0, glow = 0.0, ct = 0.0, gt = 0.0;
  for (int i = 0; i < ${MAX_LETTERS}; i++) {
    if (i >= u_count) break;
    vec4 box = texelFetch(t_data, ivec2(i * 3, 0), 0);
    if (pc.x < box.x || pc.y < box.y || pc.x > box.z || pc.y > box.w) continue;
    vec4 m = texelFetch(t_data, ivec2(i * 3 + 1, 0), 0);
    vec4 e = texelFetch(t_data, ivec2(i * 3 + 2, 0), 0);
    vec2 q = (rot2(-e.w) * (pc - m.xy)) / m.zw + 0.5;
    float lod = glyphLod(abs(m.w));
    float a = glyphA(e.x, q, chunky, lod) * e.y;
    if (a > best) { best = a; ct = e.z; }
    if (p_glow > 0.0) {
      float g = glyphGlow(e.x, q, lod) * e.y;
      if (g > glow) { glow = g; gt = e.z; }
    }
  }
  vec3 col = mix(p_color, p_color2, ct);
  float g = glow * p_glow * 0.6 * (1.0 - best);
  vec3 rgb = col * best + mix(p_color, p_color2, gt) * g;
  return vec4(rgb, clamp(best + g, 0.0, 1.0));
}`,
  },
  {
    type: 'scroller',
    title: 'Scroller',
    category: 'generator',
    description: 'The demoscene scroller: straight, sine, DYCP (each letter on its own sine), DYSP (bent along the screen), bounce or stretch, with copper, rainbow or chrome letters, a drop shadow and a mirror',
    tags: ['scroller', 'scrolltext', 'marquee', 'demoscene', 'amiga', 'c64', 'retro', 'dycp', 'dysp', 'sine scroller', 'text', 'greetings', 'oldschool'],
    samplers: ['canvas'],
    canvas: atlasCanvas,
    params: [
      { name: 'text', label: 'Text', type: 'text', default: 'PATCHWERK PRESENTS ... A SINE SCROLLER LIKE IT IS 1991 ... GREETINGS TO EVERYONE ON THE DANCEFLOOR ... ' },
      { name: 'font', label: 'Font', type: 'select', options: FONTS, default: 0, fixed: true },
      { name: 'mode', label: 'Mode', type: 'select', options: ['Straight', 'Sine', 'DYCP', 'DYSP', 'Bounce', 'Stretch'], default: 2 },
      { name: 'speed', label: 'Speed', min: -20, max: 20, default: 5, integrate: true, unit: '/s' },
      { name: 'size', label: 'Size', min: 0.04, max: 0.6, default: 0.16 },
      { name: 'spacing', label: 'Spacing', min: 0.4, max: 1.6, default: 0.82 },
      { name: 'y', label: 'Y', min: -1, max: 1, default: 0.1 },
      { name: 'amp', label: 'Sine height', min: 0, max: 0.5, default: 0.14 },
      { name: 'freq', label: 'Sine length', min: 0, max: 2, default: 0.5 },
      { name: 'wspeed', label: 'Sine speed', min: -4, max: 4, default: 0.6, integrate: true },
      { name: 'look', label: 'Look', type: 'select', options: LOOKS, default: 0 },
      { name: 'colors', label: 'Colours', type: 'select', options: ['Color', 'Copper', 'Rainbow', 'Chrome'], default: 3 },
      { name: 'color', label: 'Color', type: 'color', default: '#ffd166' },
      { name: 'color2', label: 'Color 2', type: 'color', default: '#3a86ff' },
      { name: 'glow', label: 'Glow', min: 0, max: 2, default: 0.3 },
      { name: 'shadow', label: 'Shadow', min: 0, max: 1, default: 0.6 },
      { name: 'mirror', label: 'Mirror', min: 0, max: 1, default: 0 },
    ],
    // one texel per character: its glyph (0 is a space)
    data(p, st) {
      const text = String(p.text ?? '').replace(/\\n|\n/g, ' ').slice(0, 4000);
      if (st.scrollText !== text) {
        st.scrollText = text;
        const chars = [...text];
        st.scrollData = new Float32Array(Math.max(1, chars.length) * 4);
        chars.forEach((ch, i) => { st.scrollData[i * 4] = glyphIndex(ch); });
        st.scrollCount = chars.length;
      }
      return { array: st.scrollData, count: st.scrollCount, keep: true };
    },
    glsl: GLYPH_GLSL + `
float lift(float k, float x) {
  float T = p_wspeed_t * TAU;
  if (p_mode == 1) return p_amp * sin(T);
  if (p_mode == 2) return p_amp * sin(TAU * k * p_freq * 0.25 + T);
  if (p_mode == 3) return p_amp * sin(TAU * x * p_freq + T);
  if (p_mode == 4) return p_amp * (2.0 * abs(sin(PI * k * p_freq * 0.25 + T * 0.5)) - 1.0);
  return 0.0;
}
// the scroll at pc: (alpha, glow, height within the letter 0..1, which character)
vec4 scrollAt(vec2 pc, float lod, float chunky, bool glowToo) {
  float S = p_size * ${CELL.toFixed(1)}, cw = p_size * p_spacing;
  float n = float(u_count), screen = u_aspect / cw, L = n + screen + 1.0;
  float wx = mod((pc.x + u_aspect * 0.5) / cw + p_speed_t - screen, L);
  float base = floor(wx);
  vec4 best = vec4(0.0, 0.0, 0.5, 0.0);
  for (int j = -1; j <= 1; j++) {
    float k = base + float(j), kk = mod(k, L);
    if (kk >= n) continue;
    float g = texelFetch(t_data, ivec2(int(kk), 0), 0).r;
    if (g < 0.5) continue;
    float sy = p_mode == 5 ? max(0.25, 1.0 + p_amp * 3.0 * sin(TAU * kk * p_freq * 0.25 + p_wspeed_t * TAU)) : 1.0;
    float cy = p_y * 0.5 + lift(kk, pc.x);
    vec2 q = vec2((wx - k - 0.5) * cw / S + 0.5, (pc.y - cy) / (S * sy) + 0.5);
    float a = glyphA(g, q, chunky, lod);
    if (a > best.x) best = vec4(a, best.y, q.y, kk);
    if (glowToo) best.y = max(best.y, glyphGlow(g, q, lod));
  }
  return best;
}
vec3 tint(float ly, vec2 pc) {
  if (p_colors == 1) return mix(p_color, p_color2, 0.5 + 0.5 * sin((ly * 2.5 + u_time * 0.6) * TAU));
  if (p_colors == 2) return hsv2rgb(vec3(fract(pc.x * 0.3 - u_time * 0.15), 0.85, 1.0));
  if (p_colors == 3) {
    float t = clamp((ly - 0.5) * 2.2 + 0.5, 0.0, 1.0);
    return t > 0.5 ? mix(vec3(1.0), p_color2, pow((t - 0.5) * 2.0, 0.7)) : mix(p_color * 0.3, p_color, pow(t * 2.0, 1.5));
  }
  return p_color;
}
vec4 render(vec2 uv) {
  vec2 pc = centered(uv);
  ${CHUNKY}
  float lod = glyphLod(p_size * ${CELL.toFixed(1)});
  vec4 s = scrollAt(pc, lod, chunky, p_glow > 0.0);
  vec3 col = tint(s.z, pc);
  float g = s.y * p_glow * (1.0 - s.x);
  vec3 rgb = col * (s.x + g);
  float cover = clamp(s.x + g, 0.0, 1.0);
  if (p_shadow > 0.0) {
    float sh = scrollAt(pc + vec2(-0.07, 0.07) * p_size, lod, chunky, false).x * p_shadow;
    cover += sh * (1.0 - cover);
  }
  if (p_mirror > 0.0) {
    float water = p_y * 0.5 - p_size * 0.85 - p_amp;
    if (pc.y < water) {
      vec2 pr = vec2(pc.x + 0.006 * sin(pc.y * 90.0 + u_time * 3.0), 2.0 * water - pc.y);
      vec4 r = scrollAt(pr, lod, chunky, false);
      float a = r.x * p_mirror * 0.75 * exp(-(water - pc.y) * 5.0) * (1.0 - cover);
      rgb += mix(tint(r.z, pr), p_color2, 0.45) * a;
      cover += a;
    }
  }
  return vec4(rgb, cover);
}`,
  },
];
