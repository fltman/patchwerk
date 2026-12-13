// Runs the patch every frame: control nodes on the CPU, then one fullscreen
// pass per image node into its own framebuffer, then the Output to the canvas.
import { composeFragment } from './compose.js';
import { VERTEX } from './prelude.js';
import { createContext, createProgram, createTarget, deleteTarget, createDataTexture, createQuad, hexToRgb, startProgram, programReady, finishProgram } from './gl.js';
import { CELL_MEAN, FrameTap } from './tap.js';
import { Particles, SIDES } from './particles.js';
import { isImage, isFloatParam, isPatchable } from '../nodes/index.js';

export const DEFAULT_DEPTH = 0.5;
const READ_MS = 20; // a little faster than DMX can send
const PENDING = Object.freeze({ pending: true });
const PREVIEW_BUDGET = 4; // previews (off the Output's path) drawn per frame; more take turns

const BLIT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D t;
void main() { o = vec4(clamp(texture(t, v_uv).rgb, 0.0, 1.0), 1.0); }`;

export class Renderer {
  constructor(canvas, graph) {
    this.canvas = canvas;
    this.graph = graph;
    const { gl, floatOk } = createContext(canvas);
    this.gl = gl;
    this.floatOk = floatOk;
    this.quad = createQuad(gl);
    this.blit = createProgram(gl, VERTEX, BLIT);
    this.parallel = gl.getExtension('KHR_parallel_shader_compile'); // compile shaders off the main thread
    this.particles = new Particles(gl, this.quad, this.parallel);
    this.programs = new Map();
    this.nodeState = new Map();
    this.cpuState = new Map();
    this.dmx = new Uint8Array(512); // this frame's lights, see nodes/dmx.js
    this.values = new Map();
    this.effective = new Map();
    this.errors = new Map();
    this.inbound = new Map();
    this.mipSources = new Set();
    this.frameCount = 0;

    this.black = createDataTexture(gl, 1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.specTex = createDataTexture(gl, 128, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(128));
    this.sgTex = createDataTexture(gl, 128, 128, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(128 * 128));
    this.waveTex = createDataTexture(gl, 512, 1, gl.R16F, gl.RED, gl.FLOAT, new Float32Array(512));
    this.sgBuf = new Uint8Array(128 * 128);
    this.waveBuf = new Float32Array(512);

    this.snapWaiters = [];
    this.tap = null;
    this.meter = null;
    this.midi = null; // src/midi/midi.js, for the MIDI modules
    this.dirty = true;
    graph.addEventListener('change', (e) => {
      if (e.detail.kind === 'structure' || e.detail.kind === 'load') this.dirty = true;
    });
    this.setResolution(1280, 720);
  }

  setResolution(w, h) {
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    for (const st of this.nodeState.values()) this.freeTargets(st);
    this.dirty = true;
  }

  freeTargets(st) {
    for (const t of st.targets ?? []) deleteTarget(this.gl, t);
    st.targets = null;
  }

  // Bring GPU state in line with the patch after nodes/cables changed.
  reconcile() {
    const g = this.graph;
    for (const [id, st] of this.nodeState) {
      if (!g.nodes.has(id)) { this.freeTargets(st); this.particles.free(st); st.tap?.dispose(); for (const t of [st.canvasTex, st.dataTex]) if (t) this.gl.deleteTexture(t); this.nodeState.delete(id); }
    }
    for (const map of [this.cpuState, this.values, this.effective, this.errors]) {
      for (const id of [...map.keys()]) if (!g.nodes.has(id)) map.delete(id);
    }
    this.inbound.clear();
    this.mipSources.clear();
    for (const l of g.links.values()) {
      this.inbound.set(`${l.to}:${l.toPort}`, l);
      const def = g.def(g.nodes.get(l.to));
      if (def?.lod && (def.inputs ?? []).some((i) => i.name === l.toPort)) this.mipSources.add(l.from);
    }
    for (const [id, st] of this.nodeState) {
      if (st.targets && st.mips !== this.mipSources.has(id)) this.freeTargets(st);
      const def = g.def(g.nodes.get(id));
      if (st.targets && !!(def?.feedback || def?.particles) !== st.targets.length > 1) this.freeTargets(st);
    }
    this.dirty = false;
    this.prewarm();
  }

  link(id, port) { return this.inbound.get(`${id}:${port}`); }

  // A small copy of a node's picture for its own process() to read, a frame or two late.
  readCells(id, st, tex, [w, h]) {
    st.tap ??= new FrameTap(this.gl, {
      fragment: CELL_MEAN,
      wants: () => {
        const now = performance.now();
        if (now - (st.readAt ?? 0) < READ_MS) return false;
        st.readAt = now;
        return true;
      },
      onFrame: (buf) => { const cpu = this.cpuState.get(id); if (cpu) cpu.picture = buf; },
    });
    st.tap.frame(tex, w, h);
  }

  stateFor(id) {
    let st = this.nodeState.get(id);
    if (!st) { st = { targets: null, ping: 0, phases: {}, triggers: {} }; this.nodeState.set(id, st); }
    return st;
  }

  // The nodes `roots` need drawn: walks up the cables, but into a node's image
  // inputs only those its `routes` names for the current params.
  live(roots) {
    const g = this.graph;
    const seen = new Set();
    const stack = [...roots];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      const node = g.nodes.get(id);
      if (!node) continue;
      seen.add(id);
      const def = g.def(node);
      let skip = null;
      if (def?.routes) {
        const used = new Set(def.routes(this.resolveParams(node, def)));
        skip = new Set((def.inputs ?? []).map((i) => i.name).filter((n) => !used.has(n)));
      }
      for (const l of g.linksOf(id)) if (l.to === id && !skip?.has(l.toPort)) stack.push(l.from);
    }
    return seen;
  }

  outputTex(id) {
    const st = this.nodeState.get(id);
    return st?.targets ? st.targets[st.ping].tex : this.black;
  }

  // The node's program, or { pending: true } while the driver is still compiling it
  // (only with KHR_parallel_shader_compile; without it this waits, as it always did).
  programFor(node, def) {
    const key = def.custom ? `glsl:${node.code}` : def.type;
    let p = this.programs.get(key);
    if (!p) this.programs.set(key, (p = { job: startProgram(this.gl, VERTEX, composeFragment(def)) }));
    if (p.job) {
      if (!programReady(this.gl, this.parallel, p.job)) return PENDING;
      this.programs.set(key, (p = finishProgram(this.gl, p.job)));
    }
    return p;
  }

  // Start compiling every image node's program as soon as it is in the patch, so a
  // scene switched in later, or a node just added, doesn't freeze the picture.
  prewarm() {
    for (const node of this.graph.nodes.values()) {
      const def = this.graph.def(node);
      if (!isImage(def)) continue;
      if (def.particles) this.particles.program(def);
      else this.programFor(node, def);
    }
  }

  // Slider value, or slider + cable × depth × range when patched (raw params take the cable as-is).
  resolveParams(node, def) {
    const out = {};
    for (const p of def.params ?? []) {
      let v = node.params[p.name] ?? p.default;
      const l = isPatchable(p) && this.link(node.id, p.name);
      if (l) {
        const cv = this.values.get(l.from)?.[l.fromPort] ?? 0;
        if (p.type === 'select') v = Math.max(0, Math.min(p.options.length - 1, Math.floor(cv * p.options.length)));
        else if (p.raw) v = cv;
        else {
          const depth = node.depth[p.name] ?? DEFAULT_DEPTH;
          v = Math.min(p.max, Math.max(p.min, v + cv * depth * (p.max - p.min)));
          if (p.step) v = Math.round(v / p.step) * p.step;
        }
      }
      out[p.name] = v;
    }
    this.effective.set(node.id, out);
    return out;
  }

  updateAudioTextures(reader, mono, sampleRate, time) {
    const gl = this.gl;
    if (!reader) return null;
    const a = reader.analysis;
    const B = a.specBins;
    const f = reader.frameAt(time);
    const spectrum = a.spectrum.subarray(f * B, f * B + B);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.specTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 1, gl.RED, gl.UNSIGNED_BYTE, spectrum);
    for (let r = 0; r < 128; r++) {
      const fr = Math.max(0, f - r * 2);
      this.sgBuf.set(a.spectrum.subarray(fr * B, fr * B + B), r * 128);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.sgTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 128, gl.RED, gl.UNSIGNED_BYTE, this.sgBuf);
    if (mono) {
      // scope-style trigger: start the window on a rising zero crossing
      const end = reader.sampleEnd?.() ?? Math.floor(time * sampleRate);
      let s0 = end - 2048;
      for (let i = s0; i < end - 1024; i++) {
        if ((mono[i - 1] ?? 0) <= 0 && (mono[i] ?? 0) > 0) { s0 = i; break; }
      }
      for (let k = 0; k < 512; k++) this.waveBuf[k] = mono[s0 + k * 2] ?? 0;
      gl.bindTexture(gl.TEXTURE_2D, this.waveTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 1, gl.RED, gl.FLOAT, this.waveBuf);
    }
    return spectrum;
  }

  // Text-style nodes draw onto a 2D canvas whenever their non-patchable params change. The canvas is
  // the output's size unless `canvas.size(w, h, p)` says otherwise (a glyph atlas), and whatever
  // `draw` returns (where it put the glyphs) is kept in st.canvasInfo for `data`.
  canvasTex(def, st, p) {
    const gl = this.gl;
    const [cw, ch] = def.canvas.size?.(this.w, this.h, p) ?? [this.w, this.h];
    const key = JSON.stringify([this.w, this.h, cw, ch, ...def.canvas.keys.map((k) => p[k])]);
    if (st.canvasKey !== key) {
      st.canvas ??= document.createElement('canvas');
      st.canvas.width = cw;
      st.canvas.height = ch;
      st.canvasInfo = def.canvas.draw(st.canvas.getContext('2d'), cw, ch, p) ?? null;
      st.canvasTex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, st.canvasTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, st.canvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      st.canvasKey = key;
    }
    return st.canvasTex;
  }

  /**
   * f: { time, dt (track seconds advanced, 0 when paused), wallDt, playing,
   *      reader, mono, sampleRate, visible: Set<nodeId>, thumbs: [{id, canvas}] | null, thumbSize (px, 256) }
   */
  frame(f) {
    const frame = f;
    if (this.dirty) this.reconcile();
    const g = this.graph;
    const gl = this.gl;
    const order = g.order();
    const spectrum = this.updateAudioTextures(f.reader, f.mono, f.sampleRate, f.time);
    const ctx = {
      time: f.time, dt: f.dt, wallDt: f.wallDt, playing: f.playing, reader: f.reader, spectrum, dmx: this.dmx, midi: this.midi,
      beatPos: f.reader ? f.reader.beatPosition(f.time) : f.time * 2,
    };

    // ── control nodes ──
    this.dmx.fill(0);
    for (const id of order) {
      const node = g.nodes.get(id);
      const def = g.def(node);
      if (!def?.process) continue;
      const p = this.resolveParams(node, def);
      let st = this.cpuState.get(id);
      if (!st) this.cpuState.set(id, (st = {}));
      let out;
      try { out = def.process(ctx, p, st, node) || {}; } catch (e) { console.error(e); out = {}; }
      for (const k in out) if (!Number.isFinite(out[k])) out[k] = 0;
      this.values.set(id, out);
    }

    // ── image nodes: what reaches the Output, plus a few previews per frame ──
    const outNode = g.outputNode();
    const must = [];
    if (outNode) must.push(outNode.id);
    for (const n of g.nodes.values()) if (g.def(n)?.cells) must.push(n.id); // lights watch their picture, cable or no cable
    const live = this.live(must);
    const previews = [...(f.visible ?? [])].filter((id) => !live.has(id) && g.nodes.has(id) && isImage(g.def(g.nodes.get(id))));
    if (previews.length) {
      // take turns: the least recently drawn first
      const last = (id) => this.nodeState.get(id)?.drawn ?? -1;
      previews.sort((a, b) => last(a) - last(b));
      for (const id of this.live(previews.slice(0, PREVIEW_BUDGET))) live.add(id);
    }

    gl.bindVertexArray(this.quad);
    gl.disable(gl.BLEND);
    for (const id of order) {
      const node = g.nodes.get(id);
      const def = g.def(node);
      if (!isImage(def)) continue;
      if (!live.has(id)) {
        // not drawn this frame: remember the time it missed, so it catches up when it is. Always this
        // frame's own time (`frame`), never `f`, which may carry the last node's catching up: added
        // up over every hidden node and every frame, that grew a hidden scene's phases by millions.
        const st = this.nodeState.get(id);
        if (st) { st.owedDt = (st.owedDt ?? 0) + frame.dt; st.owedWall = (st.owedWall ?? 0) + frame.wallDt; }
        continue;
      }
      const p = this.resolveParams(node, def);
      const parts = !!def.particles;
      const prog = parts ? this.particles.program(def) : this.programFor(node, def);
      if (prog.error) { this.errors.set(id, prog.errors); continue; }
      const st = this.stateFor(id);
      if (prog.pending) { // still compiling: this node waits, the rest of the picture goes on
        st.owedDt = (st.owedDt ?? 0) + frame.dt; st.owedWall = (st.owedWall ?? 0) + frame.wallDt;
        continue;
      }
      if (parts && !(this.floatOk && this.particles.ensure(st, SIDES[p.density | 0] ?? 256))) {
        this.errors.set(id, [{ line: 0, message: 'particles need float render targets, which this GPU/browser lacks' }]);
        continue;
      }
      this.errors.delete(id);
      st.drawn = this.frameCount;
      if (st.owedDt || st.owedWall) {
        f = { ...frame, dt: frame.dt + (st.owedDt ?? 0), wallDt: Math.min(1, frame.wallDt + (st.owedWall ?? 0)) };
        st.owedDt = st.owedWall = 0;
      } else f = frame;
      const twin = def.feedback || parts; // two pictures: last frame and this one
      if (!st.targets) {
        const mips = this.mipSources.has(id);
        const make = () => createTarget(gl, this.w, this.h, this.floatOk, mips, parts);
        st.targets = twin ? [make(), make()] : [make()];
        st.mips = mips;
        st.ping = 0;
      }
      for (const q of def.params ?? []) {
        if (q.integrate) st.phases[q.name] = (st.phases[q.name] ?? 0) + p[q.name] * f.dt;
        if (q.trigger) this.trigger(st, q.name, p[q.name], f.wallDt);
      }
      const dst = twin ? st.targets[st.ping ^ 1] : st.targets[0];
      const mipped = [];
      const uniforms = (pr, unit) => this.setUniforms(pr, id, def, p, st, f, unit, mipped);

      if (parts) {
        this.particles.step(st, prog, uniforms);
        const keep = p.trail > 0 ? Math.pow(p.trail, f.wallDt * 60) : 0;
        this.particles.draw(st, prog, dst, st.targets[st.ping], keep, p.style | 0, uniforms);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, this.w, this.h);
        gl.useProgram(prog.program);
        const unit = uniforms(prog, 0);
        if (def.feedback) this.bindTex(prog, 't_prev', st.targets[st.ping].tex, unit);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (def.cells) this.readCells(id, st, dst.tex, def.cells(p));
      if (twin) st.ping ^= 1;
      for (const tex of mipped) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
    }

    f = frame;
    if (f.thumbs?.length) this.drawThumbnails(f.thumbs, f.thumbSize);

    // ── output ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const outTex = outNode ? this.outputTex(outNode.id) : this.black;
    this.drawTexture(outTex);
    this.tap?.frame(outTex, this.w, this.h); // Syphon / Spout / NDI, when one is on
    this.meter?.frame(outTex); // what the live DJ sees
    this.frameCount++;
    if (this.snapWaiters.length) this.takeSnapshots();
  }

  // A trigger param counts its rising edges through 0.4 (re-armed below 0.2):
  // p_<name>_count hits so far, p_<name>_since seconds since the last one.
  trigger(st, name, v, dt) {
    const t = (st.triggers[name] ??= { count: 0, since: 1000, armed: true });
    t.since += dt;
    if (t.armed && v > 0.4) { t.count++; t.since = 0; t.armed = false; }
    else if (v < 0.2) t.armed = true;
  }

  // A node's own numbers for its shader, from `data(p, st, f, canvasInfo)`: { array (RGBA floats), count,
  // keep }. It becomes t_data, one row of RGBA32F texels for texelFetch, and u_count. It is uploaded
  // every frame, unless it is the same array as last time and `keep` says it hasn't changed.
  bindData(prog, def, p, st, f, unit) {
    const gl = this.gl;
    let d = null;
    try { d = def.data(p, st, { ...f, aspect: this.w / this.h, beat: f.reader ? f.reader.beatPosition(f.time) : f.time * 2, bpm: f.reader?.analysis.bpm ?? 120 }, st.canvasInfo); } catch (e) { console.error(e); }
    const array = d?.array?.length ? d.array : (st.emptyData ??= new Float32Array(4));
    gl.activeTexture(gl.TEXTURE0 + unit); // its own unit: binding it on the last one would knock that texture off
    if (!st.dataTex) {
      st.dataTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, st.dataTex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    if (st.dataArray !== array || !d?.keep) {
      gl.bindTexture(gl.TEXTURE_2D, st.dataTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, array.length / 4, 1, 0, gl.RGBA, gl.FLOAT, array);
      st.dataArray = array;
    }
    const u = prog.uniforms.get('u_count');
    if (u) gl.uniform1i(u, d?.count ?? 0);
    return this.bindTex(prog, 't_data', st.dataTex, unit);
  }

  bindTex(prog, name, tex, unit) {
    const gl = this.gl;
    const u = prog.uniforms.get(name);
    if (!u) return unit;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u, unit);
    return unit + 1;
  }

  // Globals, audio textures, image inputs and params of one image node, from texture unit `unit` on.
  // Inputs feeding a `lod` node get their mips built once a frame (listed in `mipped`).
  setUniforms(prog, id, def, p, st, f, unit, mipped) {
    const gl = this.gl;
    const U = prog.uniforms;
    let l;
    if ((l = U.get('u_time'))) gl.uniform1f(l, f.time);
    if ((l = U.get('u_dt'))) gl.uniform1f(l, f.wallDt);
    if ((l = U.get('u_frame'))) gl.uniform1i(l, this.frameCount);
    if ((l = U.get('u_res'))) gl.uniform2f(l, this.w, this.h);
    if ((l = U.get('u_aspect'))) gl.uniform1f(l, this.w / this.h);
    unit = this.bindTex(prog, 'u_spectrum', this.specTex, unit);
    unit = this.bindTex(prog, 'u_spectrogram', this.sgTex, unit);
    unit = this.bindTex(prog, 'u_wave', this.waveTex, unit);
    for (const input of def.inputs ?? []) {
      const lk = this.link(id, input.name);
      const tex = lk ? this.outputTex(lk.from) : this.black;
      if (def.lod && tex !== this.black && this.mipSources.has(lk.from) && !mipped.includes(tex)) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        mipped.push(tex);
      }
      unit = this.bindTex(prog, `t_${input.name}`, tex, unit);
    }
    for (const s of def.samplers ?? []) unit = this.bindTex(prog, `t_${s}`, this.canvasTex(def, st, p), unit);
    if (def.data) unit = this.bindData(prog, def, p, st, f, unit);
    for (const q of def.params ?? []) {
      if (q.type === 'text') continue;
      const u = U.get(`p_${q.name}`);
      if (u) {
        if (q.type === 'select') gl.uniform1i(u, p[q.name] | 0);
        else if (q.type === 'color') gl.uniform3fv(u, hexToRgb(p[q.name]));
        else gl.uniform1f(u, p[q.name]);
      }
      if (q.integrate && (l = U.get(`p_${q.name}_t`))) gl.uniform1f(l, st.phases[q.name]);
      if (q.trigger) {
        const t = st.triggers[q.name];
        if ((l = U.get(`p_${q.name}_count`))) gl.uniform1f(l, t?.count ?? 0);
        if ((l = U.get(`p_${q.name}_since`))) gl.uniform1f(l, t?.since ?? 1000);
      }
    }
    return unit;
  }

  // A JPEG of the output, taken right after a frame (the drawing buffer is only valid then).
  snapshot(width = 640) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no frame was rendered (is the tab hidden?)')), 3000);
      this.snapWaiters.push({ width, resolve: (url) => { clearTimeout(timer); resolve(url); } });
    });
  }

  takeSnapshots() {
    for (const w of this.snapWaiters.splice(0)) {
      const c = document.createElement('canvas');
      c.width = w.width;
      c.height = Math.round((w.width * this.h) / this.w);
      c.getContext('2d').drawImage(this.canvas, 0, 0, c.width, c.height);
      w.resolve(c.toDataURL('image/jpeg', 0.85));
    }
  }

  drawTexture(tex) {
    const gl = this.gl;
    gl.useProgram(this.blit.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.blit.uniforms.get('t'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Tiles each node's texture into the (not yet presented) canvas, copies the
  // tile area into a CPU-side atlas in ONE readback, then slices it into the
  // little 2D canvases on the nodes.
  drawThumbnails(list, size = 256) {
    const gl = this.gl;
    const tw = Math.min(size, Math.floor(this.w / 4));
    const th = Math.round((tw * this.h) / this.w);
    const cols = Math.floor(this.w / tw), rows = Math.floor(this.h / th);
    const per = cols * rows;
    if (!this.atlas) {
      this.atlas = document.createElement('canvas');
      this.atlasCtx = this.atlas.getContext('2d'); // GPU-backed: a readback canvas would stall the GPU every time
    }
    if (this.atlas.width !== cols * tw || this.atlas.height !== rows * th) {
      this.atlas.width = cols * tw;
      this.atlas.height = rows * th;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (let start = 0; start < list.length; start += per) {
      const batch = list.slice(start, start + per);
      batch.forEach((item, i) => {
        gl.viewport((i % cols) * tw, Math.floor(i / cols) * th, tw, th);
        this.drawTexture(this.outputTex(item.id));
      });
      const used = Math.ceil(batch.length / cols);
      this.atlasCtx.drawImage(this.canvas, 0, this.h - used * th, cols * tw, used * th, 0, (rows - used) * th, cols * tw, used * th);
      batch.forEach((item, i) => {
        const c = item.canvas;
        if (c.width !== tw || c.height !== th) { c.width = tw; c.height = th; }
        const ax = (i % cols) * tw;
        const ay = (rows - 1 - Math.floor(i / cols)) * th;
        c.getContext('2d').drawImage(this.atlas, ax, ay, tw, th, 0, 0, tw, th);
      });
    }
  }
}
