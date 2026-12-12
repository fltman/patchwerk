// Lights on a Novation Launch Control XL (mk1 and mk2): what is mapped shows on the controller.
//
//   knob mapped to a slider     green, dim to bright with the slider's value
//   knob mapped to a dropdown   amber, dim to bright with the option
//   button on a slider          green, bright while held (the slider is up)
//   button on a dropdown        amber, bright while held (it steps the option)
//   MIDI CC / MIDI Notes        the control they follow, green / amber
//   a slider waiting to learn   everything not yet mapped blinks amber on the template in use
//
// From the Launch Control XL Programmer's Reference: one byte per LED, 16 × green + red + 12, each
// 0..3. LEDs are set either with SysEx, on any template, or with a note-on of the control's own
// number on the template's channel, which only the template on screen takes. The layout below is
// the factory templates' (channels 9-16); user templates made in Novation's editor that keep those
// numbers light the same way. The Launch Control XL 3 speaks another protocol and is left alone.
export const LEDS = 48;
const KNOBS = [13, 14, 15, 16, 17, 18, 19, 20, 29, 30, 31, 32, 33, 34, 35, 36, 49, 50, 51, 52, 53, 54, 55, 56];
const FOCUS = [41, 42, 43, 44, 57, 58, 59, 60];
const CONTROL = [73, 74, 75, 76, 89, 90, 91, 92];
const SIDE = [105, 106, 107, 108];       // Device, Mute, Solo, Record Arm (one yellow LED each)
const ARROWS = [104, 105, 106, 107];     // Up, Down, Left, Right: CCs (one red LED each)
// LED index → what that control sends
export const LAYOUT = [
  ...KNOBS.map((num) => ({ type: 'cc', num })),
  ...[...FOCUS, ...CONTROL, ...SIDE].map((num) => ({ type: 'note', num })),
  ...ARROWS.map((num) => ({ type: 'cc', num })),
];
const BUTTON = 24;
export const color = (green, red) => 16 * green + red + 12;
export const OFF = color(0, 0);
const green = (b) => color(b, 0), amber = (b) => color(b, b), red = (b) => color(0, b);

export const isLaunchControlXL = (name) => /launch\s*control\s*xl/i.test(name ?? '') && !/xl\s*3|lcxl\s*3/i.test(name);

export function ledIndex(type, num) {
  return LAYOUT.findIndex((c) => c.type === type && c.num === num);
}

// For each template in use, the 48 values it should show. `template` is the one on screen.
export function lights(graph, midi, { template = 8, learning = false, blink = false } = {}) {
  const out = new Map();
  const leds = (t) => { if (!out.has(t)) out.set(t, new Uint8Array(LEDS).fill(OFF)); return out.get(t); };
  const set = (t, i, v) => { const l = leds(t); if (l[i] === OFF) l[i] = v; };
  const held = (ch, i) => (LAYOUT[i].type === 'note' ? midi?.vel[ch * 128 + LAYOUT[i].num] > 0 : midi?.cc[ch * 128 + LAYOUT[i].num] > 0.5);
  const shade = (i, bright) => (i >= BUTTON + 20 ? red : i >= BUTTON + 16 ? amber : null)?.(bright);
  if (learning) leds(template);

  for (const node of graph.nodes.values()) {
    const def = graph.def(node);
    for (const [name, m] of Object.entries(node.midi ?? {})) {
      const i = ledIndex(m.type, m.num);
      const p = def?.params?.find((q) => q.name === name);
      if (i < 0 || !p) continue;
      const select = p.type === 'select';
      const t = select ? node.params[name] / Math.max(1, p.options.length - 1) : (node.params[name] - p.min) / (p.max - p.min || 1);
      const hue = select ? amber : green;
      const bright = i < BUTTON ? 1 + Math.round(Math.min(1, Math.max(0, t)) * 2) : held(m.ch, i) ? 3 : 1;
      set(m.ch, i, shade(i, bright) ?? hue(bright));
    }
    // the MIDI modules light the controls they follow
    if (node.type === 'midi-cc' && node.params.kind === 0) {
      const ch = node.params.channel ? node.params.channel - 1 : template;
      const i = ledIndex('cc', Math.round(node.params.cc));
      if (i >= 0) {
        const v = midi?.cc[ch * 128 + LAYOUT[i].num] ?? 0;
        const bright = i < BUTTON ? 1 + Math.round(v * 2) : v > 0.5 ? 3 : 1;
        set(ch, i, shade(i, bright) ?? green(bright));
      }
    } else if (node.type === 'midi-notes') {
      const ch = node.params.channel ? node.params.channel - 1 : template;
      const lo = Math.min(node.params.low, node.params.high), hi = Math.max(node.params.low, node.params.high);
      if (hi - lo > 24) continue; // a whole keyboard's range: lighting every pad says nothing
      LAYOUT.forEach((c, i) => {
        if (i < BUTTON || c.type !== 'note' || c.num < lo || c.num > hi) return;
        set(ch, i, shade(i, held(ch, i) ? 3 : 1) ?? amber(held(ch, i) ? 3 : 1));
      });
    }
  }
  if (learning && blink) {
    const l = leds(template);
    for (let i = 0; i < LEDS; i++) if (l[i] === OFF) l[i] = shade(i, 1) ?? amber(1);
  }
  return out;
}

// Sends what `lights` says to every Launch Control XL plugged in, and only what changed.
export class LaunchControlXL {
  constructor(midi) {
    this.midi = midi;
    this.sent = new Map();      // `${output.id}:${template}` → the 48 values it shows
    this.lit = new Set();       // templates we have lit, to turn off when the page goes
    this.at = 0;
  }

  get outputs() { return this.midi.outputs.filter((o) => isLaunchControlXL(o.name)); }

  get present() { return this.outputs.length > 0; }

  // The template on screen: what it said it switched to, or the channel it last spoke on.
  template(output) {
    const own = this.midi.templateOf.get(output.name); // its input and its output share a name
    if (own !== undefined) return own;
    for (const [name, t] of this.midi.templateOf) if (isLaunchControlXL(name)) return t;
    return 8; // factory template 1
  }

  forget() { this.sent.clear(); }

  update(graph, { learning = false, now = performance.now() } = {}) {
    for (const out of this.outputs) {
      const template = this.template(out);
      const want = lights(graph, this.midi, { template, learning, blink: Math.floor(now / 250) % 2 === 0 });
      for (const t of this.lit) if (!want.has(t)) want.set(t, new Uint8Array(LEDS).fill(OFF)); // it was lit: put it out
      for (const [t, leds] of want) {
        // without SysEx only the template on screen can be reached; the others wait their turn
        if (!this.midi.sysex && t !== template) continue;
        const key = `${out.id}:${t}`;
        const had = this.sent.get(key);
        const pairs = [];
        for (let i = 0; i < LEDS; i++) if (!had || had[i] !== leds[i]) pairs.push(i, leds[i]);
        if (!pairs.length) continue;
        this.send(out, t, pairs);
        this.sent.set(key, leds.slice());
        if (leds.some((v) => v !== OFF)) this.lit.add(t);
        else this.lit.delete(t);
      }
    }
  }

  send(out, template, pairs) {
    try {
      if (this.midi.sysex) out.send([0xf0, 0x00, 0x20, 0x29, 0x02, 0x11, 0x78, template, ...pairs, 0xf7]);
      else {
        for (let k = 0; k < pairs.length; k += 2) {
          const c = LAYOUT[pairs[k]];
          if (c.type === 'cc' && pairs[k] >= BUTTON) continue; // the arrows share numbers with the side buttons' notes
          out.send([0x90 | template, c.num, pairs[k + 1]]);
        }
      }
    } catch (err) { console.warn('Launch Control XL:', err.message); }
  }

  // every LED we lit goes out
  reset() {
    for (const out of this.outputs) for (const t of this.lit) { try { out.send([0xb0 | t, 0, 0]); } catch { /* unplugged */ } }
    this.lit.clear();
    this.sent.clear();
  }
}
