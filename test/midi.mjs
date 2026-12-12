// npm run midi — MIDI learn, the MIDI modules, a MIDI clock and the audio sources in real Chrome,
// with a stand-in controller (Web MIDI has no devices headless) and Chrome's fake microphone.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const PORT = 20000 + Math.floor(Math.random() * 20000);
const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((r) => server.stdout.once('data', r));
mkdirSync('test/out', { recursive: true });

// a controller called Launch Control XL: window.__midi(bytes) plays a message from it
const FAKE_MIDI = () => {
  const input = { name: 'Launch Control XL', id: 'lcxl', state: 'connected', onmidimessage: null };
  window.__lights = [];   // what Patchwerk sent to the controller
  const output = { name: 'Launch Control XL', id: 'lcxl-out', state: 'connected', send: (d) => window.__lights.push([...d]) };
  const access = { inputs: new Map([['lcxl', input]]), outputs: new Map([['lcxl-out', output]]), addEventListener() {} };
  navigator.requestMIDIAccess = async () => access;
  window.__midi = (data, t = performance.now()) => input.onmidimessage?.({ data: Uint8Array.from(data), timeStamp: t });
};

const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
let failed = false;
const step = (name) => console.log(`✔ ${name}`);
try {
  const context = await browser.newContext({ viewport: { width: 1680, height: 1000 }, permissions: ['microphone'] });
  await context.addInitScript(FAKE_MIDI);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto(`http://localhost:${PORT}/`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.patchwerk?.transport.reader, null, { timeout: 60000 });

  // ── MIDI learn on an ordinary slider ──
  await page.click('#midi-btn');
  await page.waitForFunction(() => window.patchwerk.midi.midi.on);
  assert.match(await page.textContent('#midi-status'), /Launch Control XL/);
  const target = await page.evaluate(() => {
    const s = document.querySelector('.node .slider[data-param]');
    const { node, param } = s.dataset;
    const n = window.patchwerk.graph.nodes.get(node);
    const p = window.patchwerk.graph.def(n).params.find((q) => q.name === param);
    return { node, param, min: p.min, max: p.max };
  });
  const sel = `.node[data-id="${target.node}"] .slider[data-param="${target.param}"]`;
  await page.click(sel, { button: 'right' });
  assert.ok(await page.$eval(sel, (e) => e.classList.contains('midi-learning')), 'the slider waits for a control');
  await page.evaluate(() => window.__midi([0xb8, 77, 127]));          // fader 1, factory template 1
  const after = await page.evaluate(({ node, param }) => ({ map: window.patchwerk.graph.nodes.get(node).midi?.[param], v: window.patchwerk.graph.nodes.get(node).params[param] }), target);
  assert.deepEqual(after.map, { type: 'cc', ch: 8, num: 77 });
  assert.equal(after.v, target.max);
  await page.evaluate(() => window.__midi([0xb8, 77, 0]));
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(({ node, param }) => window.patchwerk.graph.nodes.get(node).params[param], target), target.min);
  assert.ok(await page.$eval(sel, (e) => e.classList.contains('midi-mapped') && e.dataset.midi === 'CC77'));
  step('right-click a slider, move a fader: the fader moves it, across its range');

  await page.waitForTimeout(700);   // one gesture, one undo step, and saved
  await page.reload();
  await page.waitForFunction(() => window.patchwerk?.transport.reader, null, { timeout: 60000 });
  await page.waitForFunction(() => window.patchwerk.midi.midi.on || true);
  await page.click('#midi-btn');
  await page.waitForFunction(() => window.patchwerk.midi.midi.on);
  await page.evaluate(() => window.__midi([0xb8, 77, 127]));
  assert.equal(await page.evaluate(({ node, param }) => window.patchwerk.graph.nodes.get(node).params[param], target), target.max);
  step('the mapping is saved with the patch');

  await page.click(sel, { button: 'right' });
  assert.equal(await page.evaluate(({ node }) => window.patchwerk.graph.nodes.get(node).midi, target), undefined);
  step('right-click again forgets it');

  // ── the controller lights up ──
  assert.ok(!(await page.$eval('#midi-lights-row', (e) => e.classList.contains('hidden'))), 'the panel offers the lights');
  const sel2 = await page.evaluate(() => {
    const s = [...document.querySelectorAll('.node .slider[data-param]')][1];
    return { node: s.dataset.node, param: s.dataset.param };
  });
  const sel2css = `.node[data-id="${sel2.node}"] .slider[data-param="${sel2.param}"]`;
  await page.evaluate(() => { window.__lights = []; });
  await page.click(sel2css, { button: 'right' });
  await page.waitForTimeout(700);
  const blinked = await page.evaluate(() => window.__lights.filter((d) => d[0] === 0x98 && d[2] === 29).length);
  assert.ok(blinked > 20, `learning: the template on screen blinks (${blinked})`);
  await page.evaluate(() => { window.__midi([0x98, 41, 127]); window.__midi([0x88, 41, 0]); window.__lights = []; });
  await page.waitForTimeout(300);
  let last = await page.evaluate(() => Object.fromEntries(window.__lights.map((d) => [`${d[0]}:${d[1]}`, d[2]])));
  assert.equal(last[`${0x98}:41`], 28, 'the mapped button: low green');
  assert.ok(Object.entries(last).filter(([k]) => k !== `${0x98}:41`).every(([, v]) => v === 12), 'the rest stops blinking');
  await page.evaluate(() => { window.__lights = []; window.__midi([0x98, 41, 127]); });
  await page.waitForTimeout(150);
  assert.deepEqual(await page.evaluate(() => window.__lights), [[0x98, 41, 60]], 'held: full green, and nothing else sent');
  await page.evaluate(() => { window.__lights = []; window.__midi([0x88, 41, 0]); });
  await page.waitForTimeout(150);
  assert.deepEqual(await page.evaluate(() => window.__lights), [[0x98, 41, 28]]);
  step('the Launch Control XL lights: blinking while learning, the mapped button green, bright while held');

  // ── a MIDI module learns its source ──
  const cc = await page.evaluate(() => { const { graph } = window.patchwerk; const n = graph.addNode('midi-cc', 40, 40); graph.commit(); return n.id; });
  await page.waitForSelector(`.node[data-id="${cc}"] .slider[data-param="cc"]`);
  await page.click(`.node[data-id="${cc}"] .slider[data-param="cc"]`, { button: 'right' });
  await page.evaluate(() => window.__midi([0xb8, 21, 96]));
  await page.waitForTimeout(200);
  const ccNode = await page.evaluate((id) => ({ params: window.patchwerk.graph.nodes.get(id).params, out: window.patchwerk.renderer.values.get(id)?.out }), cc);
  assert.equal(ccNode.params.cc, 21);
  assert.equal(ccNode.params.channel, 9);
  assert.ok(Math.abs(ccNode.out - 96 / 127) < 1e-3, `out ${ccNode.out}`);
  step('MIDI CC learns the knob it follows, and puts it out');

  // ── MIDI clock only: the beat from the clock, with no sound ──
  await page.evaluate(() => {
    // like real Web MIDI, each tick carries the time it arrived, however late the page hears of it
    // (software rendering starves the page's timers here)
    const tick = 60 / 128 / 24 * 1000;
    let next = performance.now();
    window.__midi([0xfa], next);
    window.__clock = setInterval(() => { while (next <= performance.now()) { window.__midi([0xf8], next); next += tick; } }, 5);
  });
  await page.waitForTimeout(800);
  await page.selectOption('#input-device', 'clock:');
  await page.waitForTimeout(2500);
  const clock = await page.evaluate(() => ({ on: window.patchwerk.input.on, bpm: window.patchwerk.transport.reader.analysis.bpm, live: !!window.patchwerk.transport.live, bpmText: document.getElementById('bpm').textContent }));
  assert.ok(clock.on && clock.live);
  assert.ok(Math.abs(clock.bpm - 128) < 1.5, `bpm ${clock.bpm}`); // setInterval is not a real clock
  step(`MIDI clock only: ${clock.bpmText}`);

  // ── a microphone, on the beat of the MIDI clock ──
  const devices = await page.$$eval('#input-device option', (o) => o.map((x) => x.value));
  const mic = devices.find((v) => v !== 'clock:' && v !== 'screen:');
  await page.selectOption('#input-device', mic);
  await page.waitForFunction(() => window.patchwerk.input.on && window.patchwerk.input.kind === 'device', null, { timeout: 10000 });
  await page.waitForTimeout(1500);
  const micInfo = await page.evaluate(() => ({
    label: window.patchwerk.input.label, channels: window.patchwerk.input.channelCount, level: window.patchwerk.input.level, frames: window.patchwerk.input.analysis.frames, ctx: window.patchwerk.transport.ctx.state,
    bpm: window.patchwerk.transport.reader.analysis.bpm, gain: !document.getElementById('input-gain').classList.contains('hidden'),
  }));
  assert.ok(micInfo.frames > 20, 'the fake mic is heard');
  assert.ok(Math.abs(micInfo.bpm - 128) < 1.5, `the clock gives the tempo, not the beeps: ${micInfo.bpm}`);
  assert.ok(micInfo.gain);
  await page.evaluate(() => { document.getElementById('input-gain').value = '12'; document.getElementById('input-gain').dispatchEvent(new Event('input')); });
  assert.ok(Math.abs(await page.evaluate(() => window.patchwerk.input.gainNode.gain.value) - 10 ** 0.6) < 1e-3);
  step(`a mic (${micInfo.label}, ${micInfo.channels} ch) on the clock's beat, with gain`);
  await page.evaluate(() => clearInterval(window.__clock));

  await page.click('#midi-btn');
  await page.evaluate(() => document.getElementById('midi').classList.remove('hidden'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test/out/midi.png' });
  if (problems.length) { console.log('console errors:\n' + problems.join('\n')); failed = true; }
} catch (err) {
  console.error(err);
  failed = true;
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
