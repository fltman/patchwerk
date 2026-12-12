// MIDI learn: what a control on a controller does to the sliders and dropdowns mapped to it.
// A knob or fader sets the slider across its whole range, as your hand on it would. A pad or a key
// holds a slider at its top while pressed and lets it back where it was, and steps a dropdown to
// its next option. Mappings live on the nodes (node.midi, see graph.setMidi).
import { isFloatParam } from '../nodes/index.js';

const matches = (m, msg) => m.type === msg.type && m.ch === msg.ch && (m.num === msg.num || msg.type === 'bend' || msg.type === 'pressure');

// Moves every param mapped to this message. `held` remembers where a pad found each slider.
// Returns the ids of the nodes it changed.
export function applyMidi(graph, msg, held = new Map()) {
  const touched = new Set();
  for (const node of graph.nodes.values()) {
    if (!node.midi) continue;
    for (const [name, m] of Object.entries(node.midi)) {
      if (!matches(m, msg)) continue;
      const p = graph.def(node)?.params?.find((q) => q.name === name);
      if (!p) continue;
      const v = valueFor(p, node.params[name], msg, held, `${node.id}:${name}`);
      if (v === undefined || v === node.params[name]) continue;
      graph.setParam(node.id, name, v);
      touched.add(node.id);
    }
  }
  return touched;
}

export function valueFor(p, current, msg, held, key) {
  if (p.type === 'select') {
    const n = p.options.length;
    if (msg.type === 'note') return msg.down ? (current + 1) % n : undefined;
    return Math.min(n - 1, Math.floor(msg.value * n));
  }
  if (!isFloatParam(p)) return undefined;
  let v;
  if (msg.type === 'note') {
    if (msg.down) { if (!held.has(key)) held.set(key, current); v = p.max; }
    else { v = held.has(key) ? held.get(key) : p.min; held.delete(key); return v; }
  } else v = p.min + msg.value * (p.max - p.min);
  if (p.step) v = Math.round(v / p.step) * p.step;
  return Math.min(p.max, Math.max(p.min, v));
}

// The control a learning slider takes: the first knob turned or pad pressed (not a pad let go).
export function learnable(msg) {
  return msg.type !== 'note' || msg.down;
}
