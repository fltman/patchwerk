# Node contract

Patchwerk is a modular visual synth. Every box in the graph is a **node
definition**: a plain object in one of the files in `src/nodes/`. This file is
the contract between the node library and the engine. Change it before
you change the code.

## Two kinds of signal

| Signal | Cable colour | Carried by | Typical range |
|---|---|---|---|
| **control** (float) | orange | CPU, once per frame | 0..1 (audio features, LFOs) |
| **image** | green | GPU texture (RGBA16F, output resolution) | colour 0..1 |

Image nodes (`generator`, `effect`, `mix`) are one fullscreen fragment pass
each, rendering to their own framebuffer. Control nodes (`audio`, `control`)
are JavaScript. Image nodes have exactly one image output; their float
**params** are the control inputs.

## Image node definition

```js
{
  type: 'kaleidoscope',            // unique id, lowercase-kebab
  title: 'Kaleidoscope',           // shown in the node header
  category: 'effect',              // 'generator' | 'effect' | 'mix'
  description: 'Mirrored slices around the centre',   // one line, shown in the add menu
  tags: ['mirror', 'symmetry'],    // optional extra search words
  inputs: [{ name: 'src', label: 'Image' }],          // image inputs → uniform sampler2D t_<name>
  params: [
    { name: 'segments', label: 'Segments', min: 1, max: 16, default: 6, step: 1 },
    { name: 'speed', label: 'Spin', min: -2, max: 2, default: 0.1, integrate: true },
    { name: 'mode', label: 'Mode', type: 'select', options: ['Fold', 'Wrap'], default: 0 },
    { name: 'tint', label: 'Tint', type: 'color', default: '#ff2a6d' },
  ],
  feedback: false,                 // true → uniform sampler2D t_prev = this node's own output, previous frame
  lod: false,                      // true → inputs get mipmaps, so textureLod(t_src, uv, lod) is valid (cheap big blurs)
  routes: (p) => ['src'],          // optional: the inputs this frame's picture uses, from the resolved params;
                                   // the renderer skips drawing whatever only feeds the others (Switch, in Cut mode)
  glsl: `
vec4 render(vec2 uv) {
  ...
}`,
}
```

### Params → uniforms

| Param | GLSL | Patchable by a cable? |
|---|---|---|
| float (default, has `min`/`max`/`default`, optional `step`) | `uniform float p_<name>` | yes |
| float with `integrate: true` | also `uniform float p_<name>_t` = ∫ value dt over track time | yes |
| `type: 'select'` with `options` | `uniform int p_<name>` (option index) | yes — the cable (0..1) picks the option |
| `type: 'color'` with hex default | `uniform vec3 p_<name>` (0..1 sRGB) | no |

A float param marked `trigger: true` also gets `uniform float p_<name>_count` (how many
times the value has risen through 0.4 — re-armed below 0.2) and `p_<name>_since` (seconds
since the last time). Use it for things that happen *once per hit*: a new bolt, a new burst.
Give it `raw: true` too, so a kick cable arrives as it is instead of through depth.

A select marked `fixed: true` gets no jack: use it when changing the value is expensive
(the particle count reallocates the particles).

When a cable is plugged into a float param, the engine computes
`base + cable × depth × (max − min)` clamped to `[min, max]`, where *base* is the
slider and *depth* a second slider that appears when patched. So params are
always within their declared range. Choose ranges where the whole range looks good.
Params with a `step` are rounded to it by the engine after modulation. A cable
into a select picks option `floor(cable × count)`, so a Sequencer can switch modes.

**Animation speed:** never write `u_time * p_speed`. When the speed is
modulated by the music that expression jumps back and forth. Mark rate params
`integrate: true` and use `p_speed_t` — it is the accumulated phase and
always moves smoothly forward (faster when the cable pushes the speed up).
`u_time` (track time) is fine for things that should not be speed-controlled.

### The body

* Define `vec4 render(vec2 uv)`. `uv` is 0..1 with (0,0) bottom-left.
* Colour is **premultiplied**: rgb is the visible colour, alpha is coverage. Full
  images have alpha 1. Shape layers (bars, scope lines, polygons) are black with
  alpha 0 outside the shape; a soft edge or glow fades rgb and alpha together.
  Mix nodes un-premultiply the top layer before blending. The output ignores
  alpha (black underneath). Blurs average rgb and alpha alike.
* Per-frame amounts (decay in a feedback loop) must be frame-rate independent:
  `pow(decay, u_dt * 60.0)` = decay per 1/60 s. `u_dt` is wall-clock frame time,
  so feedback keeps evolving while the track is paused; `u_time` and the
  integrated `p_<name>_t` phases stop.
* `smoothstep(e0, e1, x)` with e0 ≥ e1 and `pow(0.0, 0.0)` are undefined — in a
  feedback loop one NaN pixel stays forever. Guard them.
* Unconnected image inputs read as transparent black.
* Everything is deterministic: no state except through `feedback`.
* Prelude helpers (see `src/engine/prelude.js`): `centered(uv)` (aspect-correct,
  origin centre, y −0.5..0.5), `uncenter(p)`, `rot2(a)`, `mirrorUV`,
  `texBorder / texMirror / texRepeat`, `spectrum(x)`, `spectrogram(x, age)`,
  `wave(x)`, `luma`, `hsv2rgb`, `rgb2hsv`, `cosPalette`, `hash11/12/22/32`,
  `snoise(vec3)`, `snoise(vec2)`, `fbm(vec3, octaves)`, `sdCircle`, `sdBox`,
  `smin`, `fillSd(d)` (anti-aliased fill), `sphereDir(uv)` (the direction a pixel
  is seen in when a 2:1 output is worn as 360° video: y up, −z ahead), `PI`, `TAU`.
* Globals: `u_time`, `u_dt` (wall-clock seconds this frame), `u_frame`, `u_res`, `u_aspect`, `u_spectrum`
  (128×1 log spectrum), `u_spectrogram` (128×128, y = age), `u_wave` (512×1, −1..1).
* GLSL ES 3.00 (`texture()`, not `texture2D()`). Loops need constant bounds —
  use `for (int i = 0; i < 64; i++) { if (i >= n) break; ... }`.
* Keep it fast: it runs every frame at up to 1920×1080 next to 20 other nodes.
  ~64 raymarch steps or ~32 texture taps per pixel is the ceiling.

### What gets drawn

Each frame the renderer draws the image nodes that reach the Output (through
the inputs `routes` names, when a node has it), and the nodes on screen whose
previews are on. Nodes that are only there for a preview share a budget of a
few per frame and take turns, so a rack full of folded scenes stays fast; when
a node skips frames, its integrated phases and trails catch up when it is next
drawn. Unused inputs keep their last picture, so `glsl` may still sample them.

Previews are off until a node's ◉ (or *All previews*) asks for one. Shaders
compile in the background (`KHR_parallel_shader_compile`) from the moment a
node is in the patch; until its program is ready a node is skipped, so a big
shader never freezes the picture.

## Drawing on a canvas, and numbers of your own

Text and the moving-letter nodes (`text.js` in special.js, `type.js`) draw with the 2D canvas API:

* `samplers: ['canvas']` and `canvas: { keys, draw(ctx2d, w, h, p), size?(w, h, p) }`. `draw` runs
  again whenever a param named in `keys` changes (or the output's size), and becomes `t_canvas`
  (mipmapped). The canvas is the output's size unless `size` says otherwise: a glyph atlas has its
  own. Whatever `draw` returns (where it put the glyphs) is kept and handed to `data`.
* `data(p, st, f, canvasInfo)` runs every frame and returns `{ array, count, keep }`: RGBA floats
  that become `t_data`, one row of RGBA32F texels (read them with `texelFetch`), and `u_count`.
  `f` has the frame's `time`, `dt`, `wallDt`, `aspect`, `beat` and `bpm`; `st.phases` and
  `st.triggers` hold the integrated and trigger params. Return `keep: true` with the same array
  when nothing changed, and nothing is uploaded. Text FX puts three texels per letter there (a box
  to skip it by, where it is, what it shows) and loops over them; Scroller puts one per character.
* `glyphs.js` has the shared atlas (`atlasCanvas`) and its GLSL (`glyphA`, `glyphGlow`, `glyphLod`).

## Particle nodes (`src/nodes/particles.js`, engine in `src/engine/particles.js`)

A generator with `particles: { sim, look }` instead of `glsl`. Each particle is one
texel of two RGBA32F textures: **pos** (xyz, and w = life left) and **vel** (xyz, and a w
that is yours). Every frame:

1. **`sim`** runs once per particle. Define both:
   ```glsl
   void spawn(inout vec4 pos, inout vec4 vel, float id, vec3 rnd);    // set pos.w > 0
   void simulate(inout vec4 pos, inout vec4 vel, float id, vec3 rnd, float dt);
   ```
   `spawn` runs on the first frame (`u_init == 1`, so it can stagger lifetimes) and
   whenever `pos.w` has fallen to 0 or below; otherwise `simulate` runs. A particle that
   comes out NaN is spawned again. `id` is 0..1 and stable, `rnd` is fresh every frame,
   `dt` is wall-clock seconds (≤ 0.05), so like Feedback it keeps moving while paused.
2. **`look`** runs once per particle in the vertex stage:
   `vec4 look(vec4 pos, vec4 vel, float id)` → rgb colour, a = size in pixels at 1080p.
   Size 0 hides it.

Both stages get the prelude, the node's params and inputs (`textureLod(t_src, uv, 0.0)` in
`look`), `u_count`, `u_side`, plus `rand(id, salt)` (a stable 0..1 per particle — use it,
not the prelude hashes, which give correlated values for neighbouring ids), `rand3`,
`randDir(vec2)` (a uniform direction) and `curl(vec3)` (swirling divergence-free noise).

World space: y up, the camera looks down −z from z = 2.5, and at zoom 1 the plane z = 0
spans y −0.5..0.5 like `centered()`. Every particle node ends its params with the shared
view (`view()` in particles.js): `density` (the count), `style` (Glow is additive, Bead a
lit depth-tested sphere, Dot a flat disc), `size`, `bright`, `trail`, `spin`, `tilt`, `zoom`.
The picture is premultiplied and transparent where there are no particles.

A node may leave `density` out of its view (Sprites and Plotter in `plots.js` do): it then gets
4k particles and hides the ones past its own count by returning size 0 from `look`. Nothing has to
be simulated, either: `simulate` can put every particle where a path says it is this frame.

## Groups and plugins

Groups are an editor matter: `node.group` names the group, `graph.groups` holds its title,
whether it is open, and the params pinned to the folded box. The renderer ignores them,
so a node needs nothing to be groupable. A plugin is `graph.snapshotGroup()` — the
members and the cables between them — and `graph.insertPlugin()` places a copy.

## Lights (`src/nodes/dmx.js`)

A node with a `process` may write to `ctx.dmx`, the frame's 512-byte universe, which the engine
clears before the control nodes run. Where two nodes claim a channel the higher value wins. An image node
with `cells: (p) => [columns, rows]` is always rendered, cable or no cable, and gets
that grid of its own picture in `state.picture` (a `tap.js` frame, a frame or two late), each pixel
the mean of the part of the picture under it. Its `process` runs as well.

## Control node definition (JavaScript, `src/nodes/control.js`)

```js
{
  type: 'lfo', title: 'LFO', category: 'control',
  description: 'Low-frequency oscillator',
  params: [...],                  // same param shapes; float params are patchable inputs
  outputs: [{ name: 'out', label: 'Out' }],
  process(ctx, p, state) {        // once per frame, in topological order
    return { out: ... };          // ctx: { time, dt, playing, audio, spectrum }
  },
}
```

A float param marked `raw: true` takes the cable value as-is (math nodes),
instead of base + cable × depth × range.

`ctx.midi` (src/midi/midi.js) is what the MIDI controllers have sent: `cc`, `vel`, `onAt`, `onVel`
(16 channels × 128, indexed `channel * 128 + number`), `ccAny`, `bend`, `pressure` and `now()`. It
is null when there is no MIDI. A node with `learn(message)` takes its source from MIDI learn: a
right-click on one of its sliders waits for a control, and `learn` returns the params to set
(see `src/nodes/midi.js`).

## Checking your work

`npm run check:shaders` compiles every image node in headless Chromium and
renders one frame of each; it prints compiler errors with line numbers
relative to the node body.
