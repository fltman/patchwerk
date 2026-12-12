// A glyph atlas for the text nodes that move letter by letter (Text FX, Scroller): every character
// they can show, drawn once per font into a grid of square cells, white on transparent. A shader
// picks a cell by its index (see GLYPH_GLSL), so a letter can go anywhere, turn, flip, or change
// into another letter without redrawing anything.
export const FONTS = ['Sans', 'Mono', 'Serif', 'Condensed'];
const FONT_CSS = ['800 {s}px Inter, Helvetica, Arial, sans-serif', '700 {s}px "SF Mono", Menlo, monospace',
  '700 {s}px Georgia, "Times New Roman", serif', '800 {s}px "Arial Narrow", "Helvetica Neue", sans-serif'];
export const CHARS = [...' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~ÅÄÖåäöÉéÜüÆØæø©•♥★→←'];
export const COLS = 16;
export const ROWS = Math.ceil(CHARS.length / COLS);
const INDEX = new Map(CHARS.map((c, i) => [c, i]));
const UNKNOWN = INDEX.get('?');
export const SPACE = 0;
// what Scramble flickers through
export const POOL = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&@*+=?'].map((c) => INDEX.get(c));
export const CELL = 1.5;     // a cell is this many font sizes on a side: room for the widest letters and the glow

export const glyphIndex = (ch) => INDEX.get(ch) ?? INDEX.get(ch.toUpperCase()) ?? UNKNOWN;
// the letters of a text, by line; "\n" typed as two characters breaks a line too
export const textLines = (text) => String(text ?? '').split(/\\n|\n/);

// font size in atlas pixels, from the output's height: sharp at the sizes the nodes are used at
const fontPx = (h) => Math.max(48, Math.min(160, Math.round(h * 0.15)));

export const atlasCanvas = {
  keys: ['font'],
  size: (w, h) => { const cell = Math.ceil(fontPx(h) * CELL); return [cell * COLS, cell * ROWS]; },
  // returns each glyph's advance, as a share of the font size
  draw(c, w, h, p) {
    const cell = w / COLS, size = cell / CELL;
    c.clearRect(0, 0, w, h);
    c.font = FONT_CSS[p.font | 0].replace('{s}', size);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const cap = c.measureText('H').actualBoundingBoxAscent || size * 0.7;
    const advance = new Float32Array(CHARS.length);
    CHARS.forEach((ch, i) => {
      const x = (i % COLS) * cell + cell / 2, y = Math.floor(i / COLS) * cell + cell / 2 + cap / 2;
      c.fillText(ch, x, y);
      advance[i] = c.measureText(ch).width / size;
    });
    return { advance };
  },
};

// GLSL: the alpha of glyph `g` at q (0..1 across its cell, y up), and its glow (a blurred alpha
// that fades out before the edge of the cell, so it never shows a neighbour). `chunky` > 0 draws
// it as a pixel font of that many pixels a font size. `glyphLod(side)` is the mip level for a cell
// `side` frame-heights tall: letters jump between cells, so the hardware can't work it out.
export const GLYPH_GLSL = `
const float G_COLS = ${COLS}.0, G_ROWS = ${ROWS}.0;
vec2 glyphUV(float g, vec2 q) {
  float col = mod(g, G_COLS), row = floor(g / G_COLS);
  return vec2((col + q.x) / G_COLS, 1.0 - (row + 1.0 - q.y) / G_ROWS);
}
float glyphLod(float side) {
  float atlasCell = float(textureSize(t_canvas, 0).x) / G_COLS;
  return max(0.0, log2(atlasCell / max(side * u_res.y, 1.0)));
}
float glyphA(float g, vec2 q, float chunky, float lod) {
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 0.0;
  if (chunky > 0.0) {
    float n = chunky * ${CELL.toFixed(1)};
    q = (floor(q * n) + 0.5) / n;
    float block = max(0.0, log2(float(textureSize(t_canvas, 0).x) / G_COLS / n) - 0.5); // a texel ≈ a block
    return step(0.4, textureLod(t_canvas, glyphUV(g, q), block).a);
  }
  return textureLod(t_canvas, glyphUV(g, q), lod).a;
}
float glyphGlow(float g, vec2 q, float lod) {
  vec2 e = min(q, 1.0 - q);
  float edge = smoothstep(0.0, 0.18, min(e.x, e.y));
  if (edge <= 0.0) return 0.0;
  vec2 uv = glyphUV(g, clamp(q, 0.0, 1.0));
  return (textureLod(t_canvas, uv, lod + 2.5).a * 0.6 + textureLod(t_canvas, uv, lod + 4.0).a) * edge;
}
`;
