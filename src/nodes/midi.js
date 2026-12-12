// MIDI modules: a controller's knobs, faders, pads and keys as control signals (0..1) for cables.
// They read the state src/midi/midi.js keeps (ctx.midi); with no MIDI they put out 0.
// To move one slider with a knob, MIDI learn (right-click the slider) needs no module at all.
const CH_OPTIONS = ['Any', ...Array.from({ length: 16 }, (_, i) => `${i + 1}`)];
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (n) => `${NAMES[Math.round(n) % 12]}${Math.floor(Math.round(n) / 12) - 1}`;
const smoothK = (amount, dt) => 1 - Math.pow(Math.min(amount, 0.999), Math.max(dt, 0) * 60);
const channels = (p) => (p.channel ? [p.channel - 1] : Array.from({ length: 16 }, (_, i) => i));

export default [
  {
    type: 'midi-cc',
    title: 'MIDI CC',
    category: 'midi',
    description: 'A knob, fader or wheel on a MIDI controller as a control signal. Right-click a slider here and move the control to pick it',
    tags: ['midi', 'cc', 'controller', 'knob', 'fader', 'launch control', 'launchpad', 'akai', 'novation', 'pitch bend', 'mod wheel', 'hardware'],
    learn: (m) => (m.type === 'cc' ? { kind: 0, channel: m.ch + 1, cc: m.num }
      : m.type === 'bend' ? { kind: 1, channel: m.ch + 1 } : m.type === 'pressure' ? { kind: 2, channel: m.ch + 1 } : null),
    params: [
      { name: 'kind', label: 'Source', type: 'select', options: ['CC', 'Pitch bend', 'Pressure'], default: 0, fixed: true },
      { name: 'channel', label: 'Channel', type: 'select', options: CH_OPTIONS, default: 0, fixed: true },
      { name: 'cc', label: 'CC', min: 0, max: 127, default: 1, step: 1, raw: true },
      { name: 'smooth', label: 'Smooth', min: 0, max: 0.95, default: 0 },
    ],
    outputs: [{ name: 'out', label: 'Value' }],
    process(ctx, p, st) {
      const m = ctx.midi;
      let v = 0;
      if (m) {
        const num = Math.max(0, Math.min(127, Math.round(p.cc)));
        if (p.kind === 0) v = p.channel ? m.cc[(p.channel - 1) * 128 + num] : m.ccAny[num];
        else if (p.kind === 1) v = p.channel ? m.bend[p.channel - 1] : m.bendAny;
        else v = p.channel ? m.pressure[p.channel - 1] : m.pressureAny;
      }
      st.v = st.v === undefined ? v : st.v + (v - st.v) * smoothK(p.smooth, ctx.wallDt);
      return { out: st.v };
    },
  },
  {
    type: 'midi-notes',
    title: 'MIDI Notes',
    category: 'midi',
    description: 'Keys and pads: a gate while held, the velocity, which note, and a hit that decays, for a range of notes',
    tags: ['midi', 'note', 'notes', 'keyboard', 'keys', 'pad', 'pads', 'drum', 'trigger', 'gate', 'velocity', 'launchpad', 'hardware'],
    learn: (m) => (m.type === 'note' && m.down ? { channel: m.ch + 1, low: m.num, high: m.num } : null),
    params: [
      { name: 'channel', label: 'Channel', type: 'select', options: CH_OPTIONS, default: 0, fixed: true },
      { name: 'low', label: 'Lowest', min: 0, max: 127, default: 0, step: 1, raw: true, format: noteName },
      { name: 'high', label: 'Highest', min: 0, max: 127, default: 127, step: 1, raw: true, format: noteName },
      { name: 'decay', label: 'Decay', min: 0.03, max: 2, default: 0.3, unit: 's' },
    ],
    outputs: [
      { name: 'gate', label: 'Gate' },
      { name: 'velocity', label: 'Velocity' },
      { name: 'pitch', label: 'Pitch' },
      { name: 'hit', label: 'Hit' },
    ],
    process(ctx, p, st) {
      const m = ctx.midi;
      if (!m) return { gate: 0, velocity: 0, pitch: st.pitch ?? 0, hit: 0 };
      const lo = Math.max(0, Math.round(Math.min(p.low, p.high))), hi = Math.min(127, Math.round(Math.max(p.low, p.high)));
      let held = 0, lastAt = -1e9, lastVel = 0, lastNote = -1, heldAt = -1e9, heldVel = 0;
      for (const ch of channels(p)) {
        for (let n = lo; n <= hi; n++) {
          const k = ch * 128 + n;
          if (m.vel[k] > 0) { held++; if (m.onAt[k] > heldAt) { heldAt = m.onAt[k]; heldVel = m.vel[k]; } }
          if (m.onAt[k] > lastAt) { lastAt = m.onAt[k]; lastVel = m.onVel[k]; lastNote = n; }
        }
      }
      if (lastNote >= 0) st.pitch = hi > lo ? (lastNote - lo) / (hi - lo) : 1;
      const age = m.now() - lastAt;
      return {
        gate: held ? 1 : 0,
        velocity: held ? heldVel : 0,
        pitch: st.pitch ?? 0,
        hit: age >= 0 ? lastVel * Math.exp(-age / Math.max(0.01, p.decay)) : 0,
      };
    },
  },
];
