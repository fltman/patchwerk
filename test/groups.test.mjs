import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph } from '../src/graph/graph.js';
import { PluginLibrary } from '../src/ui/plugins.js';
import { particleNodes } from '../src/nodes/index.js';
import { composeParticles } from '../src/engine/particles.js';
import { composeFragment } from '../src/engine/compose.js';
import { getDef } from '../src/nodes/index.js';

// Track → [blur → bloom] → Output, the middle two grouped
function chain() {
  const g = new Graph();
  const track = g.addNode('track', 0, 0);
  const noise = g.addNode('noise', 0, 300);
  const blur = g.addNode('blur', 300, 40);
  const bloom = g.addNode('bloom', 600, 60);
  const out = g.addNode('output', 900, 0);
  g.connect(noise.id, 'out', blur.id, 'src');
  g.connect(blur.id, 'out', bloom.id, 'src');
  g.connect(bloom.id, 'out', out.id, 'src');
  g.connect(track.id, 'kick', bloom.id, 'intensity');
  return { g, track, noise, blur, bloom, out };
}

test('a group faces the patch with the ports cables cross', () => {
  const { g, blur, bloom, out } = chain();
  const grp = g.group([blur.id, bloom.id, out.id], 'Glow');
  assert.ok(grp);
  assert.equal(out.group, undefined, 'the Output never goes in a group');
  const { inputs, outputs } = g.boundary(grp.id);
  assert.deepEqual(inputs.map((p) => `${p.node}.${p.name}`).sort(), [`${blur.id}.src`, `${bloom.id}.intensity`].sort());
  assert.deepEqual(outputs.map((p) => `${p.node}.${p.name}`), [`${bloom.id}.out`]);
});

test("a mixer's spare inputs stay off the box", () => {
  const g = new Graph();
  const a = g.addNode('noise'), b = g.addNode('plasma'), m = g.addNode('merge');
  g.connect(a.id, 'out', m.id, 'a');
  g.connect(b.id, 'out', m.id, 'b');
  const grp = g.group([a.id, b.id, m.id]);
  assert.deepEqual(g.boundary(grp.id).inputs.filter((p) => p.kind === 'image'), []);
});

test('groups survive save/load and undo; removing every member removes the group', () => {
  const { g, blur, bloom } = chain();
  g.commit();
  const grp = g.group([blur.id, bloom.id], 'Glow');
  g.toggleExposed(grp.id, bloom.id, 'intensity');
  g.commit();
  const g2 = new Graph();
  g2.load(JSON.parse(JSON.stringify(g.toJSON())));
  assert.equal(g2.groups.get(grp.id).title, 'Glow');
  assert.deepEqual(g2.groups.get(grp.id).exposed, [{ node: bloom.id, param: 'intensity' }]);
  assert.equal(g2.nodes.get(blur.id).group, grp.id);
  const fresh = g2.addNode('noise');
  assert.ok(!g2.groups.has(fresh.id) && Number(fresh.id.slice(1)) > Number(grp.id.slice(1)), 'ids stay unique past group ids');
  g.undo();
  assert.equal(g.groups.size, 0);
  g.redo();
  assert.equal(g.groups.size, 1);
  g.removeNode(blur.id);
  g.removeNode(bloom.id);
  assert.equal(g.groups.size, 0);
});

test('a saved plugin drops in as a fresh group with its inner cables and pinned knobs', () => {
  const { g, blur, bloom } = chain();
  const grp = g.group([blur.id, bloom.id], 'Soft glow');
  g.toggleExposed(grp.id, blur.id, 'radius');
  g.setParam(blur.id, 'radius', 0.77);
  const plug = g.snapshotGroup(grp.id);
  assert.equal(plug.links.length, 1, 'only the cable inside');

  const store = new Map();
  const lib = new PluginLibrary({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) });
  assert.equal(lib.save(plug), false);
  assert.equal(lib.save(plug), true, 'same name replaces');
  assert.equal(lib.list().length, 1);
  const item = lib.menuItems()[0];
  assert.equal(item.category, 'plugin');

  const before = g.nodes.size;
  const copy = g.insertPlugin(JSON.parse(JSON.stringify(item.plugin)), 1000, 500);
  assert.equal(g.nodes.size, before + 2);
  const ms = g.members(copy.id);
  assert.ok(ms.every((n) => n.id !== blur.id && n.id !== bloom.id), 'new ids');
  const newBlur = ms.find((n) => n.type === 'blur');
  assert.equal(newBlur.params.radius, 0.77);
  assert.equal(Math.min(...ms.map((n) => n.x)), 1000);
  assert.deepEqual(copy.exposed, [{ node: newBlur.id, param: 'radius' }]);
  assert.ok([...g.links.values()].some((l) => l.from === newBlur.id && ms.some((n) => n.id === l.to)), 'inner cable rebuilt');
  assert.equal(lib.importJSON(lib.exportJSON()), 1);
  lib.remove('Soft glow');
  assert.equal(lib.list().length, 0);
});

test('particle nodes compose and declare their view', () => {
  for (const def of particleNodes) {
    const src = composeParticles(def);
    assert.match(src.sim, /void main\(\)/, def.type);
    assert.match(src.vert, /gl_PointSize/, def.type);
    for (const n of ['density', 'style', 'size', 'bright', 'trail', 'spin', 'tilt', 'zoom']) assert.ok(def.params.some((p) => p.name === n), `${def.type}.${n}`);
  }
});

test('trigger params get a hit counter and a timer', () => {
  const src = composeFragment(getDef('lightning'));
  assert.match(src, /uniform float p_strike_count;/);
  assert.match(src, /uniform float p_strike_since;/);
});

test('Switch names only the inputs on screen, so the rest needn\'t be drawn', async () => {
  const { getDef } = await import('../src/nodes/index.js');
  const sw = getDef('switch');
  assert.deepEqual(sw.routes({ index: 2, mode: 0, count: 2 }), ['c']);
  assert.deepEqual(sw.routes({ index: 2.4, mode: 0, count: 0 }), ['a']); // two inputs: 2 wraps to A
  assert.deepEqual(sw.routes({ index: 1, mode: 1, count: 2 }), ['b']);
  assert.deepEqual(sw.routes({ index: 1.5, mode: 1, count: 2 }), ['b', 'c']);
  assert.deepEqual(sw.routes({ index: 3.5, mode: 2, count: 2 }), ['d']);
});

test('the Grand showreel is wired to real ports', async () => {
  const { PRESETS } = await import('../src/presets.js');
  const { getDef } = await import('../src/nodes/index.js');
  const p = PRESETS.find((x) => x.name === 'Grand showreel').patch;
  const g = new Graph();
  g.load(p);
  assert.equal(g.links.size, p.links.length, 'every cable connects');
  assert.equal(g.groups.size, 16);
  for (const n of p.nodes) for (const k of Object.keys(n.params)) assert.ok(getDef(n.type).params.some((q) => q.name === k), `${n.type}.${k}`);
});
