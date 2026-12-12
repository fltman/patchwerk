// How the editor shows groups. Collapsed, a group is one box: its jacks are the
// members' own ports (so patching onto them needs no special case), its sliders
// are the params pinned with ★, its thumbnail is its picture. Open, the members
// show as usual inside a frame. The members themselves never move into the box:
// collapsing only hides their views.
import { CATEGORIES, isFloatParam } from '../nodes/index.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class GroupLayer {
  constructor(editor) {
    this.editor = editor;
    this.graph = editor.graph;
    this.views = new Map();   // group id → view
    this.proxies = new Map(); // `${node}:${port}:${dir}` → jack on a collapsed box
  }

  get collapsed() { return [...this.views.values()].filter((v) => !v.group.open); }

  // The box or frame a node is drawn in, if its group is collapsed.
  hiddenIn(nodeId) {
    const gid = this.graph.nodes.get(nodeId)?.group;
    const g = gid && this.graph.groups.get(gid);
    return g && !g.open ? g : null;
  }

  sync() {
    const ed = this.editor, g = this.graph;
    for (const v of this.views.values()) v.el.remove();
    this.views.clear();
    this.proxies.clear();
    for (const [id, v] of ed.views) {
      const grp = v.node.group && g.groups.get(v.node.group);
      v.hidden = !!(grp && !grp.open);
      v.el.classList.toggle('hidden-in-group', v.hidden);
      v.el.classList.toggle('in-group', !!grp);
      for (const [name, pin] of v.pins ?? []) {
        pin.classList.toggle('on', !!grp?.exposed.some((e) => e.node === id && e.param === name));
      }
    }
    for (const grp of g.groups.values()) this.build(grp);
    // cables inside a collapsed box are not drawn
    for (const lv of ed.linkViews.values()) {
      const a = this.hiddenIn(lv.link.from), b = this.hiddenIn(lv.link.to);
      lv.g.style.display = a && a === b ? 'none' : '';
    }
    this.markSelected();
  }

  build(grp) {
    const ed = this.editor, g = this.graph;
    const members = g.members(grp.id);
    if (!members.length) return;
    const cat = CATEGORIES.plugin;
    if (grp.open) {
      // a frame behind the members, with a bar to fold it back up
      const frame = el('div', 'group-frame');
      frame.dataset.group = grp.id;
      frame.style.setProperty('--cat', cat.color);
      const bar = el('div', 'group-bar');
      bar.append(el('span', 'title', grp.title), this.button('▾', 'Fold the group into one box', () => { g.setGroup(grp.id, { open: false }); g.commit(); }),
        this.button('⤓', 'Save as a plugin (it appears under My plugins in the add menu)', () => ed.dispatchEvent(new CustomEvent('save-plugin', { detail: { gid: grp.id } }))));
      frame.append(bar);
      ed.world.insertBefore(frame, ed.world.firstChild); // under the cables and nodes
      this.views.set(grp.id, { el: frame, group: grp, frame: true });
      this.layoutFrame(grp.id);
      return;
    }

    const { inputs, outputs } = g.boundary(grp.id);
    const root = el('div', 'node group-node');
    root.dataset.group = grp.id;
    root.style.setProperty('--cat', cat.color);
    const head = el('div', 'node-head');
    const title = el('span', 'title', grp.title);
    title.title = 'Double-click to rename';
    head.append(title, el('span', 'badge', 'GROUP'),
      this.button('◉', 'Show a live preview on the group', () => { g.setGroup(grp.id, { preview: !grp.preview }); g.commit(); }),
      this.button('▸', 'Open the group', () => { g.setGroup(grp.id, { open: true }); g.commit(); }),
      this.button('⤓', 'Save as a plugin (it appears under My plugins in the add menu)', () => ed.dispatchEvent(new CustomEvent('save-plugin', { detail: { gid: grp.id } }))));
    root.append(head);
    const body = el('div', 'node-body');
    root.append(body);
    root.classList.toggle('previewing', !!grp.preview);
    const v = { el: root, group: grp, head, title, params: new Map(), selects: new Map(), outputs: new Map(), thumb: null, thumbNode: null, members };

    const label = (nodeId, text) => {
      // name the member when two jacks would read the same
      const def = g.def(g.nodes.get(nodeId));
      return members.length > 1 ? `${def.title} · ${text}` : text;
    };
    const jack = (dir, kind, nodeId, port) => {
      const p = el('span', `port ${dir} ${kind}`);
      Object.assign(p.dataset, { node: nodeId, port, dir, kind });
      this.proxies.set(`${nodeId}:${port}:${dir}`, p);
      return p;
    };

    const mainOut = outputs.find((o) => o.kind === 'image');
    if (mainOut) {
      head.append(jack('out', 'image', mainOut.node, mainOut.name));
      v.thumbNode = mainOut.node;
    }
    for (const ip of inputs.filter((p) => p.kind === 'image')) {
      const row = el('div', 'row io');
      row.append(jack('in', 'image', ip.node, ip.name), el('span', 'label', label(ip.node, ip.label)));
      body.append(row);
    }
    // pinned params: the box's own front panel
    const pinned = new Set();
    for (const e of grp.exposed) {
      const node = g.nodes.get(e.node);
      const p = node && g.def(node).params?.find((q) => q.name === e.param);
      if (!p) continue;
      pinned.add(`${e.node}:${e.param}`);
      const row = el('div', 'row param');
      const key = `${e.node}:${e.param}`;
      if (isFloatParam(p)) {
        const s = ed.makeSlider(node, { ...p, label: label(e.node, p.label ?? p.name) });
        row.append(jack('in', 'float', e.node, e.param), s.el);
        v.params.set(key, { ...s, p, node });
      } else if (p.type === 'select') {
        const sel = el('select', 'select');
        p.options.forEach((o, i) => sel.append(new Option(o, i)));
        sel.value = node.params[p.name];
        sel.dataset.node = node.id;
        sel.dataset.param = p.name;
        sel.addEventListener('change', () => { g.setParam(node.id, p.name, Number(sel.value)); g.commit(); });
        if (!p.fixed) row.append(jack('in', 'float', e.node, e.param));
        row.append(el('span', 'plabel', label(e.node, p.label ?? p.name)), sel);
        v.selects.set(key, { sel, node, p });
      } else if (p.type === 'color') {
        const c = el('input', 'color');
        c.type = 'color';
        c.value = node.params[p.name];
        c.addEventListener('input', () => g.setParam(node.id, p.name, c.value));
        c.addEventListener('change', () => g.commit());
        row.append(el('span', 'plabel', label(e.node, p.label ?? p.name)), c);
      } else continue;
      body.append(row);
    }
    // control cables already coming in from outside
    for (const ip of inputs.filter((p) => p.kind === 'float' && !pinned.has(`${p.node}:${p.name}`))) {
      const row = el('div', 'row io');
      row.append(jack('in', 'float', ip.node, ip.name), el('span', 'label', label(ip.node, ip.label)));
      body.append(row);
    }
    if (v.thumbNode) {
      const thumb = el('canvas', 'thumb');
      thumb.width = 192;
      thumb.height = 108;
      body.append(thumb);
      v.thumb = thumb;
    }
    for (const o of outputs.filter((o) => o !== mainOut)) {
      const row = el('div', 'row out');
      const meter = el('span', 'meter');
      const fill = el('span', 'meter-fill');
      meter.append(fill);
      row.append(el('span', 'label', label(o.node, o.label)), meter, jack('out', o.kind, o.node, o.name));
      body.append(row);
      v.outputs.set(`${o.node}:${o.name}`, { fill, node: o.node, port: o.name });
    }
    if (!body.children.length) body.append(el('div', 'row group-empty', `${members.length} nodes`));
    const err = el('div', 'node-error');
    root.append(err);
    v.err = err;
    v.errKey = '';

    // plugged state of the jacks
    for (const [key, port] of this.proxies) {
      const [nodeId, name, dir] = key.split(':');
      if (!members.some((m) => m.id === nodeId)) continue;
      const plugged = dir === 'in' ? !!g.linkInto(nodeId, name) : [...g.links.values()].some((l) => l.from === nodeId && l.fromPort === name);
      port.classList.toggle('plugged', plugged);
      if (dir === 'in' && plugged) port.closest('.row')?.classList.add('linked');
    }

    this.place(v);
    ed.world.append(root);
    this.views.set(grp.id, v);
  }

  // A member's values changed from code (the DJ, a MIDI knob): show them on the folded boxes too.
  refresh(nodeId) {
    for (const v of this.views.values()) {
      if (v.frame) continue;
      for (const pv of v.params.values()) if (pv.node.id === nodeId) pv.show(pv.get());
      for (const { sel, node, p } of v.selects.values()) if (node.id === nodeId) sel.value = String(node.params[p.name]);
    }
  }

    button(text, tip, onClick) {
    const b = el('button', 'group-btn', text);
    b.title = tip;
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  // Edit a folded group's title in place (the editor calls this on a double-click on its header).
  rename(gid) {
    const v = this.views.get(gid);
    if (!v || v.frame) return;
    const grp = v.group, title = v.title;
    const input = el('input', 'group-rename');
    input.value = grp.title;
    title.replaceWith(input);
    input.focus();
    input.select();
    let finished = false; // Enter rebuilds the box, which blurs the field: finish once
    const done = (ok) => {
      if (finished) return;
      finished = true;
      if (ok && input.value.trim()) { this.graph.setGroup(grp.id, { title: input.value.trim() }); this.graph.commit(); }
      else input.replaceWith(title);
    };
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') done(true); if (k.key === 'Escape') done(false); });
    input.addEventListener('blur', () => done(true));
    input.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  // A collapsed box sits where its top-left member is.
  place(v) {
    const ms = this.graph.members(v.group.id);
    if (!ms.length) return;
    v.x = Math.min(...ms.map((n) => n.x));
    v.y = Math.min(...ms.map((n) => n.y));
    v.el.style.left = `${v.x}px`;
    v.el.style.top = `${v.y}px`;
  }

  layoutFrame(gid) {
    const v = this.views.get(gid);
    if (!v?.frame) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of this.graph.members(gid)) {
      const nv = this.editor.views.get(n.id);
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x + (nv?.w || 220)); y1 = Math.max(y1, n.y + (nv?.h || 200));
    }
    const pad = 14;
    Object.assign(v.el.style, { left: `${x0 - pad}px`, top: `${y0 - pad - 26}px`, width: `${x1 - x0 + pad * 2}px`, height: `${y1 - y0 + pad * 2 + 26}px` });
  }

  // after members moved (dragging, auto-layout)
  relayout() {
    for (const v of this.views.values()) (v.frame ? this.layoutFrame(v.group.id) : this.place(v));
  }

  measure() {
    for (const v of this.views.values()) if (!v.frame) { v.w = v.el.offsetWidth; v.h = v.el.offsetHeight; }
  }

  // Where a cable attached to a hidden member ends: its jack on the box, or the box's header.
  portCenter(nodeId, port, dir) {
    const grp = this.hiddenIn(nodeId);
    if (!grp) return undefined;
    const v = this.views.get(grp.id);
    if (!v) return null;
    const target = this.proxies.get(`${nodeId}:${port}:${dir}`) ?? v.head;
    const r = target.getBoundingClientRect();
    const w = this.editor.world.getBoundingClientRect();
    const z = this.editor.view.zoom;
    const x = dir === 'in' && target === v.head ? r.left : dir === 'out' && target === v.head ? r.right : r.left + r.width / 2;
    return { x: (x - w.left) / z, y: (r.top + r.height / 2 - w.top) / z };
  }

  markSelected() {
    const sel = this.editor.selected;
    for (const v of this.views.values()) {
      const ms = this.graph.members(v.group.id);
      v.el.classList.toggle('selected', ms.length > 0 && ms.every((n) => sel.has(n.id)));
    }
  }

  visible(rect) {
    const out = [];
    const { x, y, zoom } = this.editor.view;
    for (const v of this.collapsed) {
      if (!v.thumbNode) continue;
      const sx = x + v.x * zoom, sy = y + v.y * zoom;
      if (sx + (v.w ?? 220) * zoom < 0 || sy + (v.h ?? 200) * zoom < 0 || sx > rect.width || sy > rect.height) continue;
      out.push(v.thumbNode);
    }
    return out;
  }

  previewFor(nodeId) {
    for (const v of this.collapsed) if (v.thumbNode === nodeId) return !!v.group.preview;
    return false;
  }

  thumbFor(nodeId) {
    for (const v of this.collapsed) if (v.thumbNode === nodeId) return v.thumb;
    return null;
  }

  tick(renderer, fmt) {
    for (const v of this.collapsed) {
      for (const pv of v.params.values()) {
        const row = pv.el.closest('.row');
        if (!row?.classList.contains('linked')) continue;
        const eff = renderer.effective.get(pv.node.id);
        if (!eff) continue;
        const p = pv.p;
        pv.mod.style.left = `${Math.max(0, Math.min(1, (eff[p.name] - p.min) / (p.max - p.min))) * 100}%`;
        pv.val.textContent = fmt(p, eff[p.name]);
      }
      for (const o of v.outputs.values()) {
        const val = renderer.values.get(o.node)?.[o.port];
        if (val !== undefined) o.fill.style.width = `${Math.max(0, Math.min(1, val)) * 100}%`;
      }
      const errs = v.members.flatMap((m) => (renderer.errors.get(m.id) ?? []).map((e) => `${this.graph.def(m).title}: ${e.line ? `line ${e.line}: ` : ''}${e.message}`));
      const key = errs.join('\n');
      if (key !== v.errKey) {
        v.errKey = key;
        v.el.classList.toggle('has-error', errs.length > 0);
        v.err.textContent = errs.slice(0, 3).join('\n');
      }
    }
  }
}
