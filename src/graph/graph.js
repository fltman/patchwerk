// The patch: nodes, cables between ports, groups, and undo history.
// Emits 'change' events with detail.kind: 'structure' | 'param' | 'move' | 'load' | 'rig' | 'group' | 'midi'.
//
// A group is only a way of showing nodes: its members stay ordinary nodes (node.group = its id),
// so the engine never sees groups. Collapsed, the editor draws the members as one box whose
// jacks are the members' ports that cables cross, plus the params listed in `exposed`.
import { defFor, getDef, inputPorts, outputPorts, DEFAULT_CODE } from '../nodes/index.js';

export class Graph extends EventTarget {
  constructor() {
    super();
    this.nodes = new Map();
    this.links = new Map();
    this.rig = null; // the moves a live DJ may play on this patch (src/dj/rig.js)
    this.groups = new Map(); // id → { id, title, open, exposed: [{ node, param }] }
    this.nextId = 1;
    this._order = null;
    this.history = [];
    this.future = [];
  }

  def(node) { return defFor(node); }

  addNode(type, x = 0, y = 0, init = {}) {
    const base = getDef(type);
    if (!base) throw new Error(`unknown node type ${type}`);
    const id = init.id ?? `n${this.nextId++}`;
    const node = { id, type, x, y, params: {}, depth: {} };
    if (type === 'glsl') node.code = init.code ?? DEFAULT_CODE;
    if (init.group && this.groups.has(init.group)) node.group = init.group;
    if (init.preview) node.preview = true;
    for (const p of this.def(node).params ?? []) node.params[p.name] = p.default;
    Object.assign(node.params, init.params);
    Object.assign(node.depth, init.depth);
    this.nodes.set(id, node);
    this.changed('structure');
    return node;
  }

  removeNode(id) {
    for (const l of [...this.links.values()]) if (l.from === id || l.to === id) this.links.delete(l.id);
    const gid = this.nodes.get(id)?.group;
    this.nodes.delete(id);
    if (gid) this.pruneGroup(gid);
    this.changed('structure');
  }

  // ── groups ──────────────────────────────────────────────
  members(gid) { return [...this.nodes.values()].filter((n) => n.group === gid); }

  // Puts nodes (not the Output) in a new group, collapsed. Returns the group, or null.
  group(ids, title = 'Group', { open = false, exposed = [] } = {}) {
    const nodes = ids.map((id) => this.nodes.get(id)).filter((n) => n && n.type !== 'output');
    if (!nodes.length) return null;
    const touched = new Set(nodes.map((n) => n.group).filter(Boolean));
    const id = `g${this.nextId++}`;
    for (const n of nodes) n.group = id;
    const g = { id, title, open, exposed: exposed.filter((e) => nodes.some((n) => n.id === e.node)) };
    this.groups.set(id, g);
    for (const old of touched) this.pruneGroup(old);
    this.changed('group');
    return g;
  }

  ungroup(gid) {
    for (const n of this.members(gid)) delete n.group;
    this.groups.delete(gid);
    this.changed('group');
  }

  setGroup(gid, patch) {
    const g = this.groups.get(gid);
    if (!g) return;
    Object.assign(g, patch);
    this.changed('group');
  }

  // A node's live preview on its box in the editor (a folded group's is on the group).
  setPreview(id, on) {
    const n = this.nodes.get(id);
    if (!n) return;
    if (on) n.preview = true;
    else delete n.preview;
    this.changed('preview');
  }

  // Shows (or hides) a member's param on the collapsed box.
  toggleExposed(gid, node, param) {
    const g = this.groups.get(gid);
    if (!g) return;
    const i = g.exposed.findIndex((e) => e.node === node && e.param === param);
    if (i >= 0) g.exposed.splice(i, 1);
    else g.exposed.push({ node, param });
    this.changed('group');
  }

  pruneGroup(gid) {
    const g = this.groups.get(gid);
    if (!g) return;
    const left = new Set(this.members(gid).map((n) => n.id));
    if (!left.size) this.groups.delete(gid);
    else g.exposed = g.exposed.filter((e) => left.has(e.node));
  }

  // The ports of a group that face the rest of the patch:
  //  inputs — member inputs fed from outside, and the empty image inputs of members that
  //  get no picture yet (so a mixer's spare inputs stay hidden);
  //  outputs — member outputs that leave the group, and outputs no member uses
  //  (control outputs only when the group has no picture to give).
  boundary(gid) {
    const ids = new Set(this.members(gid).map((n) => n.id));
    const inputs = [], outputs = [];
    const fedInside = (id, port) => { const l = this.linkInto(id, port); return l && ids.has(l.from); };
    const usedInside = (id, port) => [...this.links.values()].some((l) => l.from === id && l.fromPort === port && ids.has(l.to));
    const leaves = (id, port) => [...this.links.values()].some((l) => l.from === id && l.fromPort === port && !ids.has(l.to));
    for (const id of ids) {
      const def = this.def(this.nodes.get(id));
      const ports = inputPorts(def);
      const fed = ports.some((p) => p.kind === 'image' && this.linkInto(id, p.name));
      for (const p of ports) {
        const l = this.linkInto(id, p.name);
        if (l ? !ids.has(l.from) : p.kind === 'image' && !fed) inputs.push({ node: id, ...p });
      }
      for (const p of outputPorts(def)) if (leaves(id, p.name) || !usedInside(id, p.name)) outputs.push({ node: id, ...p });
    }
    const hasImage = outputs.some((o) => o.kind === 'image');
    return {
      inputs: inputs.filter((p) => !fedInside(p.node, p.name)),
      outputs: outputs.filter((o) => o.kind === 'image' || !hasImage || leaves(o.node, o.name)),
    };
  }

  // A group as a reusable plugin: its nodes and inner cables, ids kept, positions relative.
  snapshotGroup(gid) {
    const g = this.groups.get(gid);
    const nodes = this.members(gid);
    if (!g || !nodes.length) return null;
    const ids = new Set(nodes.map((n) => n.id));
    const x0 = Math.min(...nodes.map((n) => n.x)), y0 = Math.min(...nodes.map((n) => n.y));
    return {
      name: g.title,
      nodes: nodes.map((n) => {
        const { group, ...rest } = n;
        return { ...rest, x: n.x - x0, y: n.y - y0, params: { ...n.params }, depth: { ...n.depth } };
      }),
      links: [...this.links.values()].filter((l) => ids.has(l.from) && ids.has(l.to)).map((l) => ({ ...l })),
      exposed: g.exposed.map((e) => ({ ...e })),
    };
  }

  // Places a plugin at (x, y) as a new collapsed group with fresh ids. Returns the group.
  insertPlugin(plugin, x, y) {
    const map = new Map();
    for (const n of plugin.nodes) {
      if (!getDef(n.type)) continue;
      const node = this.addNode(n.type, x + n.x, y + n.y, { params: n.params, depth: n.depth, code: n.code });
      map.set(n.id, node.id);
    }
    if (!map.size) return null;
    for (const l of plugin.links) if (map.has(l.from) && map.has(l.to)) this.connect(map.get(l.from), l.fromPort, map.get(l.to), l.toPort);
    const exposed = (plugin.exposed ?? []).filter((e) => map.has(e.node)).map((e) => ({ node: map.get(e.node), param: e.param }));
    return this.group([...map.values()], plugin.name, { exposed });
  }

  // After a GLSL node's code changes its ports may differ: drop cables to ports that vanished.
  setCode(id, code) {
    const node = this.nodes.get(id);
    node.code = code;
    const def = this.def(node);
    for (const p of def.params ?? []) if (!(p.name in node.params)) node.params[p.name] = p.default;
    const ins = new Set(inputPorts(def).map((p) => p.name));
    for (const l of [...this.links.values()]) if (l.to === id && !ins.has(l.toPort)) this.links.delete(l.id);
    this.changed('structure');
  }

  portKind(nodeId, port, dir) {
    const node = this.nodes.get(nodeId);
    if (!node) return null;
    const list = dir === 'out' ? outputPorts(this.def(node)) : inputPorts(this.def(node));
    return list.find((p) => p.name === port)?.kind ?? null;
  }

  canConnect(from, fromPort, to, toPort) {
    if (from === to) return { ok: false, reason: 'same node' };
    const a = this.portKind(from, fromPort, 'out');
    const b = this.portKind(to, toPort, 'in');
    if (!a || !b) return { ok: false, reason: 'no such port' };
    if (a !== b) return { ok: false, reason: a === 'image' ? 'an image cable goes into an image input' : 'a control cable goes into a slider' };
    if (this.reaches(to, from)) return { ok: false, reason: 'that would make a loop — use a Feedback node' };
    return { ok: true };
  }

  // does `start` reach `target` following cables downstream?
  reaches(start, target) {
    const seen = new Set();
    const stack = [start];
    while (stack.length) {
      const id = stack.pop();
      if (id === target) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const l of this.links.values()) if (l.from === id) stack.push(l.to);
    }
    return false;
  }

  connect(from, fromPort, to, toPort) {
    const check = this.canConnect(from, fromPort, to, toPort);
    if (!check.ok) return check;
    const existing = this.linkInto(to, toPort);
    if (existing) this.links.delete(existing.id);
    const id = `l${this.nextId++}`;
    this.links.set(id, { id, from, fromPort, to, toPort });
    this.changed('structure');
    return { ok: true, id };
  }

  disconnect(linkId) {
    if (this.links.delete(linkId)) this.changed('structure');
  }

  linkInto(nodeId, port) {
    for (const l of this.links.values()) if (l.to === nodeId && l.toPort === port) return l;
    return null;
  }

  linksOf(nodeId) {
    return [...this.links.values()].filter((l) => l.from === nodeId || l.to === nodeId);
  }

  setParam(id, name, value) {
    const node = this.nodes.get(id);
    if (!node) return;
    node.params[name] = value;
    this.changed('param');
  }

  setDepth(id, name, value) {
    const node = this.nodes.get(id);
    if (!node) return;
    node.depth[name] = value;
    this.changed('param');
  }

  // MIDI learn: a knob, fader or pad on a controller moves this param (null forgets it).
  // node.midi = { [param]: { type: 'cc' | 'note' | 'bend' | 'pressure', ch: 0..15, num: 0..127 } }
  setMidi(id, name, map) {
    const node = this.nodes.get(id);
    if (!node) return;
    if (map) node.midi = { ...node.midi, [name]: { type: map.type, ch: map.ch, num: map.num } };
    else if (node.midi) {
      delete node.midi[name];
      if (!Object.keys(node.midi).length) delete node.midi;
    }
    this.changed('midi');
  }

  setRig(rig) {
    this.rig = rig;
    this.changed('rig');
  }

  moveNode(id, x, y) {
    const node = this.nodes.get(id);
    if (!node) return;
    node.x = x;
    node.y = y;
    this.changed('move');
  }

  // Topological order (Kahn). Cables never form cycles, so this always covers every node.
  order() {
    if (this._order) return this._order;
    const indeg = new Map([...this.nodes.keys()].map((id) => [id, 0]));
    const out = new Map([...this.nodes.keys()].map((id) => [id, []]));
    for (const l of this.links.values()) {
      if (!indeg.has(l.to) || !out.has(l.from)) continue;
      indeg.set(l.to, indeg.get(l.to) + 1);
      out.get(l.from).push(l.to);
    }
    const queue = [...indeg].filter(([, d]) => d === 0).map(([id]) => id);
    const order = [];
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      for (const next of out.get(id)) {
        indeg.set(next, indeg.get(next) - 1);
        if (indeg.get(next) === 0) queue.push(next);
      }
    }
    this._order = order;
    return order;
  }

  // every node upstream of `ids` (inclusive)
  upstream(ids) {
    const seen = new Set();
    const stack = [...ids];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      for (const l of this.links.values()) if (l.to === id) stack.push(l.from);
    }
    return seen;
  }

  outputNode() {
    for (const n of this.nodes.values()) if (n.type === 'output') return n;
    return null;
  }

  changed(kind) {
    if (kind === 'structure' || kind === 'load') this._order = null;
    this.dispatchEvent(new CustomEvent('change', { detail: { kind } }));
  }

  // ── persistence ─────────────────────────────────────────
  toJSON() {
    return {
      version: 1,
      nodes: [...this.nodes.values()].map((n) => ({
        ...n, params: { ...n.params }, depth: { ...n.depth },
        ...(n.midi ? { midi: Object.fromEntries(Object.entries(n.midi).map(([k, m]) => [k, { ...m }])) } : {}),
      })),
      links: [...this.links.values()].map((l) => ({ ...l })),
      ...(this.groups.size ? { groups: [...this.groups.values()].map((g) => ({ ...g, exposed: g.exposed.map((e) => ({ ...e })) })) } : {}),
      ...(this.rig ? { rig: this.rig } : {}),
    };
  }

  load(json) {
    this.nodes.clear();
    this.links.clear();
    this.groups.clear();
    this.rig = json.rig ?? null;
    for (const g of json.groups ?? []) {
      this.groups.set(g.id, { id: g.id, title: g.title ?? 'Group', open: !!g.open, exposed: (g.exposed ?? []).map((e) => ({ ...e })), ...(g.preview ? { preview: true } : {}) });
    }
    let max = 0;
    const num = (id) => Number(String(id).slice(1)) || 0;
    for (const n of json.nodes ?? []) {
      if (!getDef(n.type)) continue;
      const node = { id: n.id, type: n.type, x: n.x ?? 0, y: n.y ?? 0, params: {}, depth: { ...n.depth } };
      if (n.type === 'glsl') node.code = n.code ?? DEFAULT_CODE;
      if (n.group && this.groups.has(n.group)) node.group = n.group;
      if (n.preview) node.preview = true;
      for (const p of this.def(node).params ?? []) node.params[p.name] = p.default;
      Object.assign(node.params, n.params);
      const maps = Object.entries(n.midi ?? {}).filter(([k, m]) => k in node.params && m && ['cc', 'note', 'bend', 'pressure'].includes(m.type));
      if (maps.length) node.midi = Object.fromEntries(maps.map(([k, m]) => [k, { type: m.type, ch: m.ch | 0, num: m.num | 0 }]));
      this.nodes.set(node.id, node);
      max = Math.max(max, num(node.id));
    }
    for (const l of json.links ?? []) {
      max = Math.max(max, num(l.id));
      if (!this.nodes.has(l.from) || !this.nodes.has(l.to)) continue;
      if (this.portKind(l.from, l.fromPort, 'out') !== this.portKind(l.to, l.toPort, 'in')) continue;
      this.links.set(l.id, { id: l.id, from: l.from, fromPort: l.fromPort, to: l.to, toPort: l.toPort });
    }
    for (const g of this.groups.values()) max = Math.max(max, num(g.id));
    for (const gid of [...this.groups.keys()]) this.pruneGroup(gid);
    this.nextId = max + 1;
    this.changed('load');
  }

  // ── undo: whole-patch snapshots, pushed after each finished edit ──
  commit() {
    const snap = JSON.stringify(this.toJSON());
    if (this.history[this.history.length - 1] === snap) return;
    this.history.push(snap);
    if (this.history.length > 200) this.history.shift();
    this.future = [];
    this.dispatchEvent(new CustomEvent('commit'));
  }

  undo() {
    if (this.history.length < 2) return;
    this.future.push(this.history.pop());
    this.load(JSON.parse(this.history[this.history.length - 1]));
    this.dispatchEvent(new CustomEvent('commit'));
  }

  redo() {
    if (!this.future.length) return;
    const snap = this.future.pop();
    this.history.push(snap);
    this.load(JSON.parse(snap));
    this.dispatchEvent(new CustomEvent('commit'));
  }
}
