// MIDI in: messages into state, the clock into a tempo and a position, MIDI learn moving sliders,
// mappings kept with the patch, and the MIDI modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Midi, MidiClock } from '../src/midi/midi.js';
import { applyMidi, valueFor, learnable } from '../src/midi/learn.js';
import { Graph } from '../src/graph/graph.js';
import { getDef } from '../src/nodes/index.js';

test('notes, controllers, bend and pressure land in the state, per channel', () => {
  const m = new Midi();
  const seen = [];
  m.addEventListener('message', (e) => seen.push(e.detail));
  m.receive([0xb8, 77, 127], 1);          // a Launch Control XL fader, factory template 1 (channel 9)
  m.receive([0x98, 41, 64], 2);           // one of its buttons
  m.receive([0x88, 41, 0], 3);
  m.receive([0x90, 60, 100], 4);
  m.receive([0x90, 60, 0], 5);            // note on at velocity 0 is a note off
  m.receive([0xe1, 0, 0x40], 6);          // bend, centre
  m.receive([0xd2, 127], 7);
  assert.equal(m.cc[8 * 128 + 77], 1);
  assert.equal(m.ccAny[77], 1);
  assert.equal(m.vel[8 * 128 + 41], 0);
  assert.equal(m.onAt[8 * 128 + 41], 2);
  assert.ok(Math.abs(m.onVel[8 * 128 + 41] - 64 / 127) < 1e-6);
  assert.equal(m.vel[60], 0);
  assert.ok(Math.abs(m.bend[1] - 8192 / 16383) < 1e-6);
  assert.equal(m.pressure[2], 1);
  assert.deepEqual(seen.map((s) => [s.type, s.ch, s.num, s.down]), [
    ['cc', 8, 77, undefined], ['note', 8, 41, true], ['note', 8, 41, false], ['note', 0, 60, true], ['note', 0, 60, false],
    ['bend', 1, 0, undefined], ['pressure', 2, 0, undefined],
  ]);
});

test('the clock gives the tempo, and after Start the bar starts on the first tick', () => {
  const c = new MidiClock();
  const bpm = 124, tick = 60 / bpm / 24;
  c.realtime(0xfa, 0);
  let t = 0;
  for (let i = 0; i < 24 * 8 + 12; i++) { t = 0.01 + i * tick + (i % 3 ? 0.0008 : -0.0008); c.realtime(0xf8, t); } // with jitter
  const s = c.state(t);
  assert.ok(Math.abs(s.bpm - bpm) < 0.15, `${s.bpm}`);
  assert.ok(s.started);
  assert.ok(Math.abs(s.position - (24 * 8 + 11) / 6) < 0.05, `${s.position}`); // the first tick is 0, in sixteenths
  assert.equal(c.state(t + 1), null, 'no ticks for a second: no clock');
  c.realtime(0xfc, t);
  assert.equal(c.state(t), null, 'Stop: no clock');
});

test('song position and the one, for a clock joined halfway', () => {
  const c = new MidiClock();
  c.songPosition(16);   // bar 2
  const tick = 0.5 / 24;
  let t = 0;
  for (let i = 0; i < 30; i++) c.realtime(0xf8, (t = i * tick));
  assert.ok(Math.abs(c.state(t).position - (16 + 29 / 6)) < 0.05);
  const j = new MidiClock();
  for (let i = 0; i < 24 * 5 + 1; i++) j.realtime(0xf8, (t = i * tick));   // no Start: the count began anywhere
  assert.equal(j.state(t).started, false);
  j.markDownbeat(t);
  const beat = j.state(t).position / 4;
  assert.ok(Math.abs(beat - Math.round(beat / 4) * 4) < 0.05, `beat ${beat} is the one`);
});

test('a knob sets a slider over its range, a pad holds it up, and a dropdown steps', () => {
  const p = { name: 'x', min: -1, max: 3, default: 0 };
  const held = new Map();
  assert.equal(valueFor(p, 0, { type: 'cc', value: 0.5 }, held, 'k'), 1);
  assert.equal(valueFor({ ...p, step: 1 }, 0, { type: 'cc', value: 0.6 }, held, 'k'), 1);
  assert.equal(valueFor(p, 0.25, { type: 'note', down: true, value: 1 }, held, 'k'), 3);
  assert.equal(valueFor(p, 3, { type: 'note', down: true, value: 1 }, held, 'k'), 3, 'a second press does not forget where it was');
  assert.equal(valueFor(p, 3, { type: 'note', down: false, value: 0 }, held, 'k'), 0.25, 'let go: back where it was');
  const sel = { name: 'm', type: 'select', options: ['a', 'b', 'c'], default: 0 };
  assert.equal(valueFor(sel, 2, { type: 'note', down: true }, held, 's'), 0);
  assert.equal(valueFor(sel, 2, { type: 'note', down: false }, held, 's'), undefined);
  assert.equal(valueFor(sel, 0, { type: 'cc', value: 1 }, held, 's'), 2);
  assert.equal(valueFor(sel, 0, { type: 'cc', value: 0.34 }, held, 's'), 1);
  assert.equal(valueFor({ name: 'c', type: 'color', default: '#fff' }, '#fff', { type: 'cc', value: 1 }, held, 'c'), undefined);
  assert.ok(learnable({ type: 'cc' }) && learnable({ type: 'note', down: true }) && !learnable({ type: 'note', down: false }));
});

test('mappings move the right params, survive save and undo, and go with their node', () => {
  const g = new Graph();
  const lfo = g.addNode('lfo');
  const kal = g.addNode('kaleidoscope');
  g.setMidi(lfo.id, 'rate', { type: 'cc', ch: 8, num: 13, value: 0.3 });
  g.setMidi(kal.id, 'segments', { type: 'cc', ch: 8, num: 13 });
  g.setMidi(kal.id, 'mode', { type: 'note', ch: 8, num: 41 });
  assert.deepEqual(lfo.midi, { rate: { type: 'cc', ch: 8, num: 13 } }, 'only what identifies the control is kept');
  g.commit();

  const touched = applyMidi(g, { type: 'cc', ch: 8, num: 13, value: 1 });
  assert.deepEqual([...touched].sort(), [kal.id, lfo.id].sort(), 'one knob, two sliders');
  assert.equal(lfo.params.rate, 8);
  assert.equal(kal.params.segments, 16);
  assert.equal(applyMidi(g, { type: 'cc', ch: 9, num: 13, value: 0 }).size, 0, 'another channel is another control');

  const copy = new Graph();
  copy.load(JSON.parse(JSON.stringify(g.toJSON())));
  assert.deepEqual(copy.nodes.get(kal.id).midi, kal.midi);
  copy.load({ nodes: [{ id: 'n1', type: 'lfo', midi: { rate: { type: 'cc', ch: 0, num: 1 }, nope: { type: 'cc', ch: 0, num: 2 }, shape: { type: 'sysex' } } }] });
  assert.deepEqual(copy.nodes.get('n1').midi, { rate: { type: 'cc', ch: 0, num: 1 } }, 'what does not fit is dropped');

  g.setMidi(kal.id, 'mode', null);
  g.setMidi(kal.id, 'segments', null);
  assert.equal(kal.midi, undefined);
  g.commit();
  g.undo();
  assert.ok(g.nodes.get(kal.id).midi.mode, 'undo brings a mapping back');
});

test('MIDI modules read the controller', () => {
  const m = new Midi();
  let now = 10;
  m.now = () => now;
  const ctx = { midi: m, wallDt: 1 / 60 };
  const cc = getDef('midi-cc'), notes = getDef('midi-notes');
  m.receive([0xb2, 21, 127], now);
  assert.equal(cc.process(ctx, { kind: 0, channel: 3, cc: 21, smooth: 0 }, {}).out, 1);
  assert.equal(cc.process(ctx, { kind: 0, channel: 0, cc: 21, smooth: 0 }, {}).out, 1, 'any channel');
  assert.equal(cc.process(ctx, { kind: 0, channel: 4, cc: 21, smooth: 0 }, {}).out, 0);
  assert.equal(cc.process({ wallDt: 0 }, { kind: 0, channel: 0, cc: 21, smooth: 0 }, {}).out, 0, 'no MIDI: 0');
  assert.deepEqual(cc.learn({ type: 'cc', ch: 8, num: 77 }), { kind: 0, channel: 9, cc: 77 });

  const p = { channel: 0, low: 36, high: 51, decay: 0.5 };
  const st = {};
  m.receive([0x99, 40, 127], now);
  let o = notes.process(ctx, p, st);
  assert.equal(o.gate, 1);
  assert.equal(o.velocity, 1);
  assert.ok(Math.abs(o.pitch - 4 / 15) < 1e-9);
  assert.equal(o.hit, 1);
  now += 0.5;
  m.receive([0x89, 40, 0], now);
  o = notes.process(ctx, p, st);
  assert.equal(o.gate, 0);
  assert.ok(Math.abs(o.hit - Math.exp(-1)) < 1e-6, 'the hit decays');
  assert.ok(Math.abs(o.pitch - 4 / 15) < 1e-9, 'pitch holds after the key is let go');
  m.receive([0x90, 70, 127], now);
  assert.equal(notes.process(ctx, p, st).gate, 0, 'out of range');
  assert.deepEqual(notes.learn({ type: 'note', ch: 9, num: 38, down: true }), { channel: 10, low: 38, high: 38 });
});

// ── Launch Control XL lights ──
import { lights, LaunchControlXL, ledIndex, isLaunchControlXL, OFF, LEDS } from '../src/midi/lcxl.js';

const fakeOut = (name = 'Launch Control XL') => ({ id: 'o1', name, state: 'connected', sent: [], send(d) { this.sent.push([...d]); } });

test('the layout follows the factory templates, and the XL 3 is left alone', () => {
  assert.equal(ledIndex('cc', 13), 0);
  assert.equal(ledIndex('cc', 56), 23);
  assert.equal(ledIndex('note', 41), 24);
  assert.equal(ledIndex('note', 92), 39);
  assert.equal(ledIndex('note', 108), 43);
  assert.equal(ledIndex('cc', 107), 47);
  assert.equal(ledIndex('cc', 77), -1, 'faders have no lights');
  assert.ok(isLaunchControlXL('Launch Control XL') && isLaunchControlXL('Launch Control XL 2') && !isLaunchControlXL('LCXL3 1 MIDI Out') && !isLaunchControlXL('Launch Control XL 3'));
});

test('what lights: knobs by value, buttons bright while held, modules, and blinking while learning', () => {
  const g = new Graph(), m = new Midi();
  const lfo = g.addNode('lfo');           // rate 0.01..8
  const kal = g.addNode('kaleidoscope');
  g.setParam(lfo.id, 'rate', 8);
  g.setMidi(lfo.id, 'rate', { type: 'cc', ch: 8, num: 13 });
  g.setMidi(kal.id, 'mode', { type: 'note', ch: 8, num: 41 });
  g.setMidi(kal.id, 'segments', { type: 'note', ch: 9, num: 73 }); // template 2
  let l = lights(g, m);
  assert.deepEqual([...l.keys()].sort(), [8, 9]);
  assert.equal(l.get(8)[0], 60, 'a knob at the top of its slider: full green');
  assert.equal(l.get(8)[24], 29, 'a button on a dropdown: low amber');
  assert.equal(l.get(9)[32], 28, 'a button on a slider: low green');
  g.setParam(lfo.id, 'rate', 0.01);
  m.receive([0x98, 41, 127]);
  l = lights(g, m);
  assert.equal(l.get(8)[0], 28, 'at the bottom: low green');
  assert.equal(l.get(8)[24], 63, 'held: full amber');

  const notes = g.addNode('midi-notes', 0, 0, { params: { channel: 9, low: 41, high: 44 } });
  l = lights(g, m);
  assert.equal(l.get(8)[25], 29, 'MIDI Notes lights its pads');
  assert.equal(l.get(8)[24], 63, 'a mapping comes first');
  g.removeNode(notes.id);

  const quiet = lights(g, m, { template: 10, learning: true, blink: true }).get(10);
  assert.equal(quiet.filter((v) => v === 29).length, 44, 'learning: every light blinks amber…');
  assert.equal(quiet[44], 13, '…and the arrows, which are red only, red');
  assert.ok(lights(g, m, { template: 10, learning: true, blink: false }).get(10).every((v) => v === OFF));
});

test('only what changed is sent: notes to the template on screen, or SysEx to any', () => {
  const g = new Graph(), m = new Midi();
  const out = fakeOut();
  m.access = { inputs: new Map(), outputs: new Map([['o1', out]]) };
  const lx = new LaunchControlXL(m);
  const kal = g.addNode('kaleidoscope');
  g.setMidi(kal.id, 'mode', { type: 'note', ch: 8, num: 41 });
  g.setMidi(kal.id, 'segments', { type: 'note', ch: 9, num: 73 });
  lx.update(g, { now: 0 });
  assert.equal(out.sent.length, LEDS - 4, 'the first time, the whole template on screen (factory 1), but the arrows,');
  assert.deepEqual(out.sent.find((d) => d[1] === 41), [0x98, 41, 29]);
  assert.ok(!out.sent.some((d) => d[0] === 0x99), 'template 2 is not on screen: nothing for it');
  assert.equal(out.sent.filter((d) => d[1] === 105).length, 1, '…whose numbers are the side buttons\' notes: sent once, for Device');
  out.sent = [];
  lx.update(g, { now: 30 });
  assert.equal(out.sent.length, 0, 'nothing changed, nothing sent');
  m.receive([0x98, 41, 127], 1, 'Launch Control XL');
  lx.update(g, { now: 60 });
  assert.deepEqual(out.sent, [[0x98, 41, 63]]);

  out.sent = [];
  m.receive([0xf0, 0x00, 0x20, 0x29, 0x02, 0x11, 0x77, 9, 0xf7], 2, 'Launch Control XL');
  lx.update(g, { now: 90 });
  assert.ok(out.sent.some((d) => d[0] === 0x99 && d[1] === 73 && d[2] === 28), 'switched to template 2: its lights go out to it');

  m.sysex = true;
  lx.forget();
  out.sent = [];
  g.setMidi(kal.id, 'mode', null);
  lx.update(g, { now: 120 });
  const sx = out.sent.filter((d) => d[0] === 0xf0);
  assert.ok(sx.length >= 1 && sx.every((d) => d.slice(0, 7).join() === [0xf0, 0, 0x20, 0x29, 2, 0x11, 0x78].join() && d.at(-1) === 0xf7));
  const t8 = sx.find((d) => d[7] === 8);
  assert.equal(t8[7 + 1 + 24 * 2 + 1], OFF, 'with SysEx, template 1 goes dark though it is not on screen');
  out.sent = [];
  lx.reset();
  assert.deepEqual(out.sent, [[0xb9, 0, 0]], 'leaving: the templates still lit are reset');
});
