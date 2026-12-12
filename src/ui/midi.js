// The MIDI panel, and MIDI learn: right-click a slider or a dropdown, move a control on the
// controller, and from then on that control moves it. The mapping is saved with the patch.
import { Midi } from '../midi/midi.js';
import { applyMidi, learnable } from '../midi/learn.js';
import { midiLabel } from '../graph/editor.js';
import { LaunchControlXL } from '../midi/lcxl.js';

const COMMIT_AFTER = 500;   // ms of stillness that end one gesture: one undo step
const DRAW_MS = 100;
const LIGHT_MS = 30;        // the controller's lights, at most this often
const LIGHTS_KEY = 'patchwerk.midi.lights';
const SYSEX_KEY = 'patchwerk.midi.sysex';
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export class MidiPanel {
  constructor({ graph, editor, toast }) {
    Object.assign(this, { graph, editor, toast });
    this.midi = new Midi();
    this.lcxl = new LaunchControlXL(this.midi);
    this.lightsOn = pref(LIGHTS_KEY, '1') === '1';
    this.lightAt = 0;
    this.held = new Map();
    this.touched = new Set();
    this.panel = document.getElementById('midi');
    this.btn = document.getElementById('midi-btn');
    this.connectBtn = document.getElementById('midi-connect');
    this.btn.onclick = () => this.toggle();
    document.getElementById('midi-close').onclick = () => this.toggle(false);
    this.connectBtn.onclick = () => this.connect();
    document.getElementById('midi-forget').onclick = () => this.forgetAll();
    const lightsBox = document.getElementById('midi-lights');
    lightsBox.checked = this.lightsOn;
    lightsBox.onchange = () => {
      this.lightsOn = lightsBox.checked;
      keep(LIGHTS_KEY, this.lightsOn ? '1' : '0');
      if (!this.lightsOn) this.lcxl.reset();
    };
    document.getElementById('midi-sysex').onclick = () => this.allTemplates();
    addEventListener('pagehide', () => this.lcxl.reset());
    this.midi.addEventListener('devices', () => { this.lcxl.forget(); this.show(); });
    this.midi.addEventListener('message', (e) => this.receive(e.detail));
    editor.addEventListener('midi-learn', (e) => this.learn(e.detail));
    graph.addEventListener('change', (e) => { if (['load', 'structure', 'midi'].includes(e.detail.kind)) this.showCount(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.editor.midiLearning) this.setLearning(null); });
    this.drawn = 0;
    this.show();
    // a patch with MIDI in it, on a page allowed MIDI before: listen straight away
    this.midi.resume({ sysex: pref(SYSEX_KEY, '0') === '1' });
  }

  toggle(open = this.panel.classList.contains('hidden')) {
    this.panel.classList.toggle('hidden', !open);
    this.btn.classList.toggle('active', open);
    if (open && !this.midi.on && Midi.supported) this.connect();
  }

  async connect() {
    try {
      await this.midi.start();
      const n = this.midi.inputs.length;
      this.toast(n ? `MIDI: listening to ${this.midi.inputs.map((i) => i.name).join(', ')}` : 'MIDI is on, but no controller is plugged in');
    } catch (err) {
      this.toast(err.name === 'SecurityError' || err.name === 'NotAllowedError' ? 'The browser wasn\'t allowed MIDI: allow it for this page and try again' : err.message);
    }
    this.show();
  }

  // SysEx lets the lights reach every template, not only the one on screen
  async allTemplates() {
    try {
      await this.midi.start({ sysex: true });
      keep(SYSEX_KEY, '1');
      this.lcxl.forget();
      this.toast('The lights now reach every template of the Launch Control XL');
    } catch (err) {
      this.toast(err.name === 'SecurityError' || err.name === 'NotAllowedError' ? 'The browser wasn\'t allowed to control MIDI devices: the lights follow the template on screen' : err.message);
    }
    this.show();
  }

  async learn({ id, param }) {
    const node = this.graph.nodes.get(id);
    if (!node) return;
    const l = this.editor.midiLearning;
    if (l && l.id === id && l.param === param) { this.setLearning(null); return; }
    if (node.midi?.[param]) {
      const m = node.midi[param];
      this.graph.setMidi(id, param, null);
      this.graph.commit();
      this.toast(`Forgot ${midiLabel(m)}: the slider is yours again`);
      return;
    }
    if (!this.midi.on) await this.connect();
    if (!this.midi.on) return;
    this.setLearning({ id, param });
    this.toast(this.graph.def(node).learn ? 'Move the control this module should follow…' : 'Move a knob, a fader or a pad on your controller…');
  }

  setLearning(l) {
    this.editor.midiLearning = l;
    this.editor.showMidi();
  }

  receive(msg) {
    const l = this.editor.midiLearning;
    if (l && learnable(msg)) {
      this.setLearning(null);
      const node = this.graph.nodes.get(l.id);
      if (node) {
        const def = this.graph.def(node);
        if (def.learn) {
          // a MIDI module: it takes the control as its source instead of being moved by it
          const params = def.learn(msg);
          if (params) {
            for (const [k, v] of Object.entries(params)) this.graph.setParam(node.id, k, v);
            this.graph.commit();
            this.editor.refreshNode(node.id);
            this.toast(`${def.title} follows ${describe(msg)}`);
          } else { this.toast(`${def.title} can't follow ${describe(msg)}`); }
        } else {
          this.graph.setMidi(node.id, l.param, msg);
          this.graph.commit();
          this.toast(`${describe(msg)} moves ${def.params.find((p) => p.name === l.param)?.label ?? l.param} on ${def.title}`);
        }
      }
    }
    const touched = applyMidi(this.graph, msg, this.held);
    if (touched.size) {
      for (const id of touched) this.touched.add(id);
      clearTimeout(this.commitTimer);
      this.commitTimer = setTimeout(() => this.graph.commit(), COMMIT_AFTER);
    }
    this.flash = performance.now();
  }

  forgetAll() {
    let n = 0;
    for (const node of this.graph.nodes.values()) {
      for (const k of Object.keys(node.midi ?? {})) { this.graph.setMidi(node.id, k, null); n++; }
    }
    if (n) this.graph.commit();
    this.toast(n ? `Forgot ${n} MIDI mapping${n === 1 ? '' : 's'} (⌘Z brings them back)` : 'Nothing is mapped to MIDI');
  }

  showCount() {
    let n = 0;
    for (const node of this.graph.nodes.values()) n += Object.keys(node.midi ?? {}).length;
    document.getElementById('midi-count').textContent = n ? `${n} slider${n === 1 ? '' : 's'} mapped in this patch` : 'Nothing mapped in this patch yet';
  }

  show() {
    const m = this.midi;
    this.connectBtn.classList.toggle('hidden', m.on);
    this.connectBtn.disabled = !Midi.supported;
    const names = m.inputs.map((i) => i.name);
    this.btn.classList.toggle('live', m.on && names.length > 0);
    const lcxl = this.lcxl.present;
    document.getElementById('midi-lights-row').classList.toggle('hidden', !lcxl);
    document.getElementById('midi-sysex').classList.toggle('hidden', !lcxl || m.sysex);
    document.getElementById('midi-status').textContent = !Midi.supported ? 'This browser has no Web MIDI: use Chrome or Edge'
      : !m.on ? 'Not listening yet' : names.length ? names.join(' · ') : 'No controller: plug one in';
    this.showCount();
  }

  // every frame: what MIDI moved goes on screen, and the panel shows what is coming in
  frame() {
    for (const id of this.touched) this.editor.refreshNode(id);
    this.touched.clear();
    const now = performance.now();
    this.btn.classList.toggle('flash', now - (this.flash ?? -1e9) < 80);
    if (this.lightsOn && this.midi.on && now - this.lightAt >= LIGHT_MS) {
      this.lightAt = now;
      this.lcxl.update(this.graph, { learning: !!this.editor.midiLearning, now });
    }
    if (this.panel.classList.contains('hidden') || now - this.drawn < DRAW_MS) return;
    this.drawn = now;
    const last = this.midi.last;
    document.getElementById('midi-last').textContent = last ? `${describe(last)}, channel ${last.ch + 1}: ${Math.round(last.value * 127)}` : 'Nothing received yet';
    const c = this.midi.clock.state();
    document.getElementById('midi-clock').textContent = c ? `MIDI clock: ${c.bpm.toFixed(1)} BPM${c.started ? '' : ' (no Start heard: click the BPM on the one)'}` : 'No MIDI clock';
  }
}

function describe(m) {
  return m.type === 'cc' ? `CC ${m.num}` : m.type === 'note' ? `note ${m.num}` : m.type === 'bend' ? 'the pitch bend' : 'pressure';
}
