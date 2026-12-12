// MIDI in: knobs, faders, pads and keys from any controller (a Launch Control XL, a keyboard, a
// DJ mixer), and a MIDI clock for the tempo. Every input the browser sees is listened to at once.
// What came in is kept as state the nodes read every frame (src/nodes/midi.js) and is passed on as
// events, so a knob can move a slider directly (MIDI learn, see src/ui/midi.js).
export const CHANNELS = 16;
const now = () => performance.now() / 1000;

export class Midi extends EventTarget {
  constructor() {
    super();
    this.access = null;
    this.error = '';
    this.cc = new Float32Array(CHANNELS * 128);        // 0..1, the last value of each controller
    this.ccAny = new Float32Array(128);                // the same, on whichever channel moved it last
    this.vel = new Float32Array(CHANNELS * 128);       // 0..1 while a note is held, 0 when it is not
    this.onAt = new Float64Array(CHANNELS * 128).fill(-1e9); // when each note last went down
    this.onVel = new Float32Array(CHANNELS * 128);     // how hard it went down
    this.bend = new Float32Array(CHANNELS).fill(0.5);  // 0..1, the middle is no bend
    this.pressure = new Float32Array(CHANNELS);
    this.bendAny = 0.5;
    this.pressureAny = 0;
    this.clock = new MidiClock();
    this.last = null;                                  // the last message, for the panel
    this.sysex = false;                                // allowed to send SysEx (lights on every template)
    this.templateOf = new Map();                       // input name → the channel it last spoke on, or the
                                                       // template a Launch Control XL said it switched to
  }

  static get supported() { return typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess; }

  get on() { return !!this.access; }

  get inputs() { return this.access ? [...this.access.inputs.values()].filter((i) => i.state !== 'disconnected') : []; }

  get outputs() { return this.access ? [...this.access.outputs.values()].filter((o) => o.state !== 'disconnected') : []; }

  now() { return now(); }

  // Asks the browser once; after that the page may listen without asking again. SysEx is a second,
  // bigger permission ("control and reprogram your MIDI devices"), asked for only when wanted.
  async start({ sysex = false } = {}) {
    if (this.access && (this.sysex || !sysex)) return;
    if (!Midi.supported) throw new Error('This browser has no Web MIDI: use Chrome or Edge');
    const access = await navigator.requestMIDIAccess({ sysex });
    for (const input of this.inputs) input.onmidimessage = null;
    this.access = access;
    this.sysex = sysex;
    this.access.addEventListener('statechange', () => { this.attach(); this.dispatchEvent(new Event('devices')); });
    this.attach();
    this.dispatchEvent(new Event('devices'));
  }

  // When the page has been allowed before, start without asking.
  async resume({ sysex = false } = {}) {
    try {
      const st = await navigator.permissions?.query({ name: 'midi', sysex });
      if (st?.state === 'granted') await this.start({ sysex });
      else if (sysex) await this.resume();
    } catch { /* this browser can't say: wait for the button */ }
  }

  attach() {
    for (const input of this.inputs) input.onmidimessage = (e) => this.receive(e.data, e.timeStamp / 1000, input.name);
  }

  // One message. Exported for tests: `data` is the raw bytes, `t` seconds on the performance clock,
  // `source` the name of the input it came from.
  receive(data, t = now(), source = '') {
    const status = data[0];
    if (status >= 0xf8) { this.clock.realtime(status, t); return; }
    if (status === 0xf2) { this.clock.songPosition(data[1] | (data[2] << 7)); return; }
    if (status === 0xf0) {
      // a Launch Control XL changed template: F0 00 20 29 02 11 77 <template> F7
      if (data[1] === 0x00 && data[2] === 0x20 && data[3] === 0x29 && data[4] === 0x02 && data[5] === 0x11 && data[6] === 0x77) {
        this.templateOf.set(source, data[7] & 0x0f);
        this.dispatchEvent(new CustomEvent('template', { detail: { source, template: data[7] & 0x0f } }));
      }
      return;
    }
    if (status < 0x80 || status > 0xf0) return;
    const kind = status & 0xf0, ch = status & 0x0f, a = data[1] ?? 0, b = data[2] ?? 0;
    this.templateOf.set(source, ch);
    let msg = null;
    if (kind === 0x90 && b > 0) {
      const k = ch * 128 + a;
      this.vel[k] = this.onVel[k] = b / 127;
      this.onAt[k] = t;
      msg = { type: 'note', ch, num: a, value: b / 127, down: true };
    } else if (kind === 0x80 || kind === 0x90) {
      this.vel[ch * 128 + a] = 0;
      msg = { type: 'note', ch, num: a, value: 0, down: false };
    } else if (kind === 0xb0) {
      if (a === 123 || a === 120) { this.vel.fill(0, ch * 128, ch * 128 + 128); return; } // all notes / sound off
      this.cc[ch * 128 + a] = this.ccAny[a] = b / 127;
      msg = { type: 'cc', ch, num: a, value: b / 127 };
    } else if (kind === 0xe0) {
      this.bend[ch] = this.bendAny = (a | (b << 7)) / 16383;
      msg = { type: 'bend', ch, num: 0, value: this.bend[ch] };
    } else if (kind === 0xd0) {
      this.pressure[ch] = this.pressureAny = a / 127;
      msg = { type: 'pressure', ch, num: 0, value: a / 127 };
    }
    if (!msg) return;
    this.last = { ...msg, t };
    this.dispatchEvent(new CustomEvent('message', { detail: msg }));
  }
}

// MIDI clock: 24 ticks a beat, Start / Continue / Stop, and the song position in sixteenths.
// The tempo is a straight line through the last two beats of ticks, so one late tick barely moves it.
const TICKS = 24;
const FIT = 48;
const STALE = 0.5;               // seconds without a tick: the clock has stopped or gone

export class MidiClock {
  constructor() {
    this.times = [];
    this.ticks = 0;              // ticks since Start, or since the first one heard
    this.shift = 0;              // sixteenths added when someone clicks the one
    this.started = false;        // a Start was heard, so tick 0 is the start of a bar
    this.bpm = 0;
  }

  realtime(status, t) {
    if (status === 0xf8) {
      this.ticks++;
      this.times.push([this.ticks, t]);
      if (this.times.length > FIT) this.times.shift();
      this.fit();
    } else if (status === 0xfa) { this.ticks = -1; this.times = []; this.shift = 0; this.started = true; } // the next tick is the one
    else if (status === 0xfc) this.times = [];
  }

  songPosition(sixteenths) { this.ticks = sixteenths * 6 - 1; this.times = []; this.started = true; }

  fit() {
    const n = this.times.length;
    if (n < 12) return;
    let st = 0, sk = 0;
    for (const [k, t] of this.times) { sk += k; st += t; }
    const mk = sk / n, mt = st / n;
    let num = 0, den = 0;
    for (const [k, t] of this.times) { num += (k - mk) * (t - mt); den += (k - mk) ** 2; }
    const perTick = num / den;
    if (perTick > 0) this.bpm = 60 / (perTick * TICKS);
  }

  // Where the clock is now, in sixteenths, or null when no clock is coming in.
  state(t = now()) {
    const lastT = this.times.at(-1)?.[1];
    if (lastT === undefined || t - lastT > STALE || this.times.length < 12 || !this.bpm) return null;
    const ticks = this.ticks + Math.min(t - lastT, 60 / this.bpm / TICKS) * (this.bpm / 60) * TICKS;
    return { bpm: Math.round(this.bpm * 10) / 10, position: ticks / 6 + this.shift, started: this.started };
  }

  // "This beat is the one", for a clock that was joined halfway through
  markDownbeat(t = now()) {
    const s = this.state(t);
    if (!s) return;
    const beat = Math.round(s.position / 4);
    let off = -(((beat % 4) + 4) % 4);
    if (off < -2) off += 4;
    this.shift += off * 4;
  }
}
