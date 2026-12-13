// Text FX and Scroller: the glyphs, the letters they lay out, and what every effect does to them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARS, COLS, ROWS, POOL, glyphIndex, textLines } from '../src/nodes/glyphs.js';
import { TEXT_FX } from '../src/nodes/type.js';
import { getDef } from '../src/nodes/index.js';

const info = { advance: new Float32Array(CHARS.length).fill(0.6) };
const defaults = (def, over = {}) => ({ ...Object.fromEntries(def.params.map((p) => [p.name, p.default])), ...over });
const frame = (over = {}) => ({ time: 1, dt: 1 / 60, wallDt: 1 / 60, aspect: 16 / 9, beat: 4.25, bpm: 120, ...over });
// the letters Text FX hands the shader: [{ box, x, y, sx, sy, glyph, alpha, ct, rot }]
function letters(over = {}, st = {}, f = frame()) {
  const def = getDef('text-fx');
  const { array, count } = def.data(defaults(def, over), { phases: { speed: 1.3 }, ...st }, f, info);
  return Array.from({ length: count }, (_, i) => {
    const a = array.subarray(i * 12, i * 12 + 12);
    return { box: [...a.subarray(0, 4)], x: a[4], y: a[5], sx: a[6], sy: a[7], glyph: a[8], alpha: a[9], ct: a[10], rot: a[11] };
  });
}

test('every character has a cell, and letters find theirs', () => {
  assert.equal(COLS * ROWS >= CHARS.length, true);
  assert.equal(CHARS[glyphIndex('A')], 'A');
  assert.equal(CHARS[glyphIndex('Å')], 'Å');
  assert.equal(CHARS[glyphIndex('€')], '?', 'unknown: a question mark');
  assert.equal(glyphIndex(' '), 0);
  assert.ok(POOL.every((g) => g > 0));
  assert.deepEqual(textLines('ONE\\nTWO'), ['ONE', 'TWO'], 'a typed \\n breaks the line');
  assert.deepEqual(textLines('ONE\nTWO'), ['ONE', 'TWO']);
});

test('Text FX lays the letters out centred, one entry a letter, spaces left out', () => {
  const l = letters({ text: 'AB CD', amount: 0 });
  assert.equal(l.length, 4);
  assert.ok(Math.abs(l[0].x + l[3].x) < 1e-6, 'centred');
  assert.ok(l.every((x) => x.alpha === 1 && x.sx > 0 && x.rot === 0 && x.y === 0));
  assert.deepEqual(l.map((x) => CHARS[x.glyph]).join(''), 'ABCD');
  assert.equal(l[0].ct, 0);
  assert.equal(l[3].ct, 1);
  const two = letters({ text: 'AB\nCD', amount: 0 });
  assert.ok(two[0].y > 0 && two[2].y < 0, 'two lines, the first on top');
  const long = letters({ text: 'X'.repeat(200) });
  assert.ok(long.length <= 64);
  const wide = letters({ text: 'A VERY LONG TITLE THAT WOULD NOT FIT', amount: 0 });
  assert.ok(Math.max(...wide.map((x) => x.x)) < (16 / 9) * 0.5, 'a long title is shrunk to fit');
});

test('every effect gives finite letters, at every progress, with and without hits', () => {
  for (let e = 0; e < TEXT_FX.length; e++) {
    for (const progress of [0, 0.5, 1]) {
      for (const st of [{}, { triggers: { hit: { count: 2, since: 0.1 } } }]) {
        const l = letters({ text: 'PATCH WERK', effect: e, progress }, st);
        for (const x of l) for (const v of [...x.box, x.x, x.y, x.sx, x.sy, x.glyph, x.alpha, x.rot]) assert.ok(Number.isFinite(v), `${TEXT_FX[e]} at ${progress}`);
      }
    }
  }
});

test('reveals follow progress, and the rest move as they should', () => {
  const fx = (name) => TEXT_FX.indexOf(name);
  assert.equal(letters({ text: 'ABCDEFGH', effect: fx('Typewriter'), progress: 0.5 }, {}, frame({ time: 0.1 })).filter((l) => CHARS[l.glyph] !== '_').length, 4);
  assert.equal(letters({ text: 'ABCDEFGH', effect: fx('Typewriter'), progress: 1 }).length, 8, 'done: no cursor');
  const scrambled = letters({ text: 'ABCDEFGH', effect: fx('Scramble'), progress: 0 });
  assert.notEqual(scrambled.map((l) => CHARS[l.glyph]).join(''), 'ABCDEFGH');
  assert.equal(letters({ text: 'ABCDEFGH', effect: fx('Scramble'), progress: 1 }).map((l) => CHARS[l.glyph]).join(''), 'ABCDEFGH');
  assert.equal(letters({ text: 'ABCD', effect: fx('Assemble'), progress: 0 }).length, 0, 'not yet assembled: nothing');
  const home = letters({ text: 'ABCD', amount: 0 });
  const done = letters({ text: 'ABCD', effect: fx('Assemble'), progress: 1 });
  done.forEach((l, i) => { assert.ok(Math.abs(l.x - home[i].x) < 1e-6 && Math.abs(l.y - home[i].y) < 1e-6); });
  const dropping = letters({ text: 'ABCD', effect: fx('Drop in'), progress: 0.3, stagger: 1 });
  assert.ok(dropping[0].y < dropping.at(-1).y || dropping.length < 4, 'the first letters land first');
  const flipped = letters({ text: 'AB', effect: fx('Flip') }, { triggers: { hit: { count: 1, since: 0.12 } } });
  assert.ok(flipped[0].sx < flipped[0].sy, 'a flip narrows the letter');
  const popped = letters({ text: 'AB', effect: fx('Pop'), amount: 1 }, { triggers: { hit: { count: 1, since: 0 } } });
  assert.ok(popped[0].sx > home[0].sx * 1.5);
});

test('Scroller: one glyph a character, kept until the text changes', () => {
  const def = getDef('scroller');
  const st = {};
  const a = def.data(defaults(def, { text: 'HI THERE' }), st);
  assert.equal(a.count, 8);
  assert.ok(a.keep);
  assert.deepEqual([...a.array].filter((_, i) => i % 4 === 0).map((g) => CHARS[g]).join(''), 'HI THERE');
  assert.equal(def.data(defaults(def, { text: 'HI THERE' }), st).array, a.array, 'the same text: the same array');
  assert.notEqual(def.data(defaults(def, { text: 'BYE' }), st).array, a.array);
});

test('the Oldschool demo: 32 scenes in two sets, every cable and param real', async () => {
  const { PRESETS } = await import('../src/presets.js');
  const { Graph } = await import('../src/graph/graph.js');
  const p = PRESETS.find((x) => x.name === 'Oldschool demo').patch;
  assert.equal(p.groups.length, 32);
  const g = new Graph();
  g.load(structuredClone(p));
  assert.equal(g.links.size, p.links.length, 'no cable dropped');
  for (const n of p.nodes) {
    const def = getDef(n.type);
    for (const k of [...Object.keys(n.params ?? {}), ...Object.keys(n.depth ?? {})]) assert.ok(def.params.some((q) => q.name === k), `${n.id} ${n.type}.${k}`);
  }
  // every scene listens to the music: at least one cable comes in from outside it
  for (const grp of p.groups) {
    const k = grp.id.slice(1);
    assert.ok(p.links.some((l) => l.to.startsWith(`s${k}n`) && !l.from.startsWith(`s${k}n`)), `${grp.title} has no cable from the music`);
  }
  // the set switch takes both halves, and the bank sequencer's wrap steps it
  assert.deepEqual(p.links.filter((l) => l.to === 'top').map((l) => l.from).sort(), ['c7', 'm0', 'm1']);
});

test('Sprites and Plotter draw only as many as they are set to', () => {
  for (const t of ['sprites', 'plotter']) {
    const def = getDef(t);
    assert.ok(def.particles);
    assert.ok(!def.params.some((q) => q.name === 'density'), `${t} has no particle count of its own`);
  }
});
