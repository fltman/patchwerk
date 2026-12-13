// Sync: the picture's time against the sound's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Transport } from '../src/audio/transport.js';

// a transport without an AudioContext: `time` is whatever the test says
function transport({ time, playing = true, duration = 100, loop = true, live = null, sync = 0 }) {
  const t = Object.create(Transport.prototype);
  Object.defineProperty(t, 'time', { value: time });
  Object.assign(t, { playing, loop, live, sync, buffer: { duration } });
  return t;
}

test('Sync moves the picture ahead of the sound, or behind it', () => {
  assert.equal(transport({ time: 10 }).visualTime, 10, 'no sync: what you hear');
  assert.ok(Math.abs(transport({ time: 10, sync: 0.04 }).visualTime - 10.04) < 1e-9);
  assert.ok(Math.abs(transport({ time: 10, sync: -0.12 }).visualTime - 9.88) < 1e-9);
});

test('a looping track wraps round, a paused one shows the playhead, a live one runs on', () => {
  assert.ok(Math.abs(transport({ time: 99.98, sync: 0.05 }).visualTime - 0.03) < 1e-9, 'past the end: the start');
  assert.ok(Math.abs(transport({ time: 0.02, sync: -0.05 }).visualTime - 99.97) < 1e-9, 'before the start: the end');
  assert.equal(transport({ time: 99.98, sync: 0.05, loop: false }).visualTime, 100);
  assert.equal(transport({ time: 42, sync: 0.2, playing: false }).visualTime, 42);
  assert.ok(Math.abs(transport({ time: 500, sync: 0.1, live: {}, duration: 0 }).visualTime - 500.1) < 1e-9);
  assert.ok(Math.abs(transport({ time: 500, sync: -0.1, live: {}, duration: 0, playing: false }).visualTime - 499.9) < 1e-9);
});
