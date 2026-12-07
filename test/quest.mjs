// npm run quest — the Quest output end to end in real Chrome, muted: Patchwerk sends,
// a second tab stands in for the headset, over the network address and https a
// headset would use. Patchwerk draws four coloured quadrants; the viewer looks in
// each direction and must see the right colour there, in every projection, in
// its window and through a stand-in for WebXR (two eyes, a moving head, the
// trigger). Also: the stream's size, codec and rate, the sound track, that the
// network server only serves the viewer, and that it closes when switched off.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:https';
import WebSocket from 'ws';
import { chromium } from 'playwright';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, total = 0;
const check = (name, ok, more = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${more ? ` — ${more}` : ''}`);
};

// top-left red, top-right green, bottom-left blue, bottom-right white (uv starts bottom-left)
const QUADS = `vec4 render(vec2 uv) {
  vec3 c = uv.y > 0.5 ? (uv.x < 0.5 ? vec3(1, 0, 0) : vec3(0, 1, 0)) : (uv.x < 0.5 ? vec3(0, 0, 1) : vec3(1));
  return vec4(c, 1.0);
}`;
const RGB = { red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255], white: [255, 255, 255], black: [0, 0, 0] };
const near = (got, want, tol = 48) => got?.every((v, i) => Math.abs(v - RGB[want][i]) <= tol);

const PORT = 20000 + Math.floor(Math.random() * 20000), QP = PORT + 1;
const DIR = mkdtempSync(join(tmpdir(), 'patchwerk-quest-'));
const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT), PATCHWERK_QUEST_DIR: DIR }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => server.stdout.once('data', r));
mkdirSync('test/out', { recursive: true });

// a stand-in for WebXR: one session, two eyes looking where the test says, the head turned 90° right
const FAKE_XR = () => {
  const deg = (d) => (d * Math.PI) / 180;
  const persp = (fov, aspect, n = 0.1, f = 100) => {
    const t = 1 / Math.tan(fov / 2);
    return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
  };
  // world → eye for an eye turned yaw right and pitch up, standing at (0, 1.6, 0.2)
  const viewOf = (yaw, pitch) => {
    const y = deg(yaw), p = deg(pitch);
    const fwd = [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
    const right = [Math.cos(y), 0, Math.sin(y)];
    const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    const back = fwd.map((v) => -v), eye = [0, 1.6, 0.2];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0,
      -dot(right, eye), -dot(up, eye), -dot(back, eye), 1]);
  };
  window.__xr = { eyes: { left: [45, 30], right: [-45, -30] }, pixels: null, frames: 0 };
  class FakeLayer {
    constructor(session, gl) { this.gl = gl; this.framebuffer = null; }
    getViewport(view) {
      const c = this.gl.canvas, w = c.width >> 1;
      return { x: view.eye === 'left' ? 0 : w, y: 0, width: w, height: c.height };
    }
  }
  class FakeSession extends EventTarget {
    constructor() { super(); this.renderState = {}; }
    updateRenderState(s) { Object.assign(this.renderState, s); }
    async requestReferenceSpace() { return {}; }
    requestAnimationFrame(cb) {
      return window.requestAnimationFrame((t) => {
        const layer = this.renderState.baseLayer, c = layer.gl.canvas;
        const views = Object.entries(window.__xr.eyes).map(([eye, [yaw, pitch]]) => ({
          eye, projectionMatrix: persp(deg(90), (c.width >> 1) / c.height), transform: { inverse: { matrix: viewOf(yaw, pitch) } },
        }));
        const a = deg(-90) / 2; // the head as a whole: turned 90° to the right
        const frame = { session: this, getViewerPose: () => ({ transform: { orientation: { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) } }, views }) };
        cb(t, frame);
        const gl = layer.gl, px = new Uint8Array(8);
        gl.readPixels(c.width >> 2, c.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(0, 4));
        gl.readPixels((c.width * 3) >> 2, c.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(4));
        window.__xr.pixels = { left: [...px.slice(0, 3)], right: [...px.slice(4, 7)] };
        window.__xr.frames++;
      });
    }
    async end() { this.dispatchEvent(new Event('end')); }
  }
  window.XRWebGLLayer = FakeLayer;
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => (window.__xr.session = new FakeSession()) } });
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {}; // the real one waits for a headset that isn’t there
};

// Playwright keeps every page "visible", so this one is Chrome over a bare DevTools
// connection: Patchwerk in one tab, the headset page opened in a second tab in front of it.
async function hiddenTab() {
  const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const profile = mkdtempSync(join(tmpdir(), 'patchwerk-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--ignore-certificate-errors', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://localhost:${PORT}/`],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const conns = [];
  try {
    const port = await new Promise((ok, no) => {
      let err = '';
      proc.stderr.on('data', (d) => { err += d; const m = /DevTools listening on ws:\/\/[^:]+:(\d+)\//.exec(err); if (m) ok(m[1]); });
      proc.on('exit', () => no(new Error('Chrome exited')));
    });
    const connect = async (wsUrl) => {
      const ws = new WebSocket(wsUrl, { maxPayload: 64 << 20 });
      conns.push(ws);
      await new Promise((r) => ws.once('open', r));
      let id = 0;
      const pending = new Map();
      ws.on('message', (d) => { const m = JSON.parse(d); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } });
      const send = (method, params = {}) => new Promise((ok) => { pending.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
      const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result?.value;
      const until = async (expression, ms = 30000) => {
        for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await ev(expression)) return;
        throw new Error(`timed out waiting for ${expression}`);
      };
      return { send, ev, until };
    };
    const pages = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    let t;
    for (let i = 0; i < 50 && !t; i++) { t = (await pages()).find((x) => x.type === 'page' && x.url.includes(`:${PORT}/`)); if (!t) await sleep(100); }
    const pw = await connect(t.webSocketDebuggerUrl);
    await pw.until('!!(window.patchwerk?.transport.reader && window.patchwerk.quest)');
    await pw.ev(`window.patchwerk.transport.play(); document.getElementById('quest-on').checked || document.getElementById('quest-on').click()`);
    await pw.until(`document.getElementById('quest-url').textContent.startsWith('https')`);
    const url = await pw.ev(`document.getElementById('quest-url').textContent`);
    const br = await connect((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);
    const { result } = await br.send('Target.createTarget', { url, newWindow: false });
    await br.send('Target.activateTarget', { targetId: result.targetId });
    let vt;
    for (let i = 0; i < 50 && !vt; i++) { vt = (await pages()).find((x) => x.id === result.targetId); if (!vt) await sleep(100); }
    const v = await connect(vt.webSocketDebuggerUrl);
    await v.until('!!window.viewer?.connected');
    await sleep(1000);
    const count = async () => [await pw.ev('window.patchwerk.renderer.frameCount'), (await v.ev('window.viewer.stats()'))?.decoded ?? 0];
    const [f0, d0] = await count();
    await sleep(2000);
    const [f1, d1] = await count();
    return { vis: await pw.ev('document.visibilityState'), drawn: f1 - f0, decoded: d1 - d0 };
  } finally {
    for (const ws of conns) ws.close();
    if (proc.exitCode === null) await new Promise((r) => { proc.once('exit', r); proc.kill(); });
    rmSync(profile, { recursive: true, force: true });
  }
}

const get = (url) => new Promise((ok) => {
  request(url, { rejectUnauthorized: false }, (res) => { res.resume(); ok(res.statusCode); }).on('error', () => ok(0)).end();
});
const opens = (url, origin) => new Promise((ok) => {
  const ws = new WebSocket(url, { origin, rejectUnauthorized: false });
  ws.on('open', () => { ws.close(); ok(true); });
  ws.on('error', () => ok(false));
});

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const problems = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error' || m.location().url.endsWith('favicon.ico')) return;
    if (/ERR_CONNECTION_REFUSED/.test(m.text())) return; // a headset page trying again while Quest is off: what it should do
    problems.push(`${who}: ${m.text()}`);
  });
};
try {
  check('another website cannot open /api/quest', !(await opens(`ws://localhost:${PORT}/api/quest`, 'http://evil.example')));
  check('nothing listens on the network before Quest is on', (await get(`https://127.0.0.1:${QP}/`)) === 0);

  const pw = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  watch(pw, 'patchwerk');
  await pw.goto(`http://localhost:${PORT}/`);
  await pw.evaluate(() => localStorage.clear());
  await pw.reload();
  await pw.waitForFunction(() => window.patchwerk?.transport.reader && window.patchwerk.quest, null, { timeout: 30000 });
  const log = await pw.evaluate(async (code) => {
    const { applyOps } = await import('/src/ai/ops.js');
    const g = window.patchwerk.graph;
    const r = applyOps(g, [{ op: 'clear' }, { op: 'add', type: 'glsl', ref: 'q' }, { op: 'code', id: 'q', code }, { op: 'connect', from: 'q', to: g.outputNode().id, to_port: 'src' }]);
    g.commit();
    return r.log;
  }, QUADS);
  check('test picture patched', !log.some((l) => l.startsWith('✗')), log.join(' | '));
  await pw.selectOption('#resolution', '2048x1024');

  await pw.check('#quest-on');
  await pw.waitForSelector('#quest:not(.hidden)', { timeout: 10000 });
  const shown = await pw.textContent('#quest-url');
  const code = readFileSync(join(DIR, 'quest-code'), 'utf8').trim();
  check('Patchwerk shows the headset address', /^https:\/\/\d+\.\d+\.\d+\.\d+:\d+\/[a-z2-9]{4}$/.test(shown) || shown === 'no network found', shown);
  const url = shown.startsWith('https://') ? `${shown}` : `https://127.0.0.1:${QP}/${code}`;
  check('the network server serves the viewer behind the code', (await get(`${url}/`)) === 200);
  check('…and nothing without it', (await get(`https://127.0.0.1:${QP}/`)) === 404 && (await get(`https://127.0.0.1:${QP}/${code}/../server.mjs`)) === 404 && (await get(`https://127.0.0.1:${QP}/${code}/index.html`)) === 404);
  const http = await new Promise((ok) => {
    import('node:http').then(({ get: hget }) => hget(url.replace('https://', 'http://'), (res) => { res.resume(); ok([res.statusCode, res.headers.location]); }).on('error', (e) => ok([0, e.message])));
  });
  check('the address typed without https:// is sent on to https', http[0] === 301 && http[1] === `${url}`, http.join(' '));
  check('a wrong code gets no stream', !(await opens(`wss://127.0.0.1:${QP}/zzzz/ws`, `https://127.0.0.1:${QP}`)));

  // ── the headset, in its window ──
  const vctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 900, height: 600 } });
  const viewer = await vctx.newPage();
  watch(viewer, 'viewer');
  await viewer.goto(url);
  await viewer.waitForFunction(() => window.viewer?.connected, null, { timeout: 20000 });
  check('the headset connects', true, url);
  await pw.waitForFunction(() => /1 headset watching/.test(document.getElementById('quest-viewers').textContent), null, { timeout: 5000 }).then(() => true, () => false)
    .then((ok) => check('Patchwerk counts it', ok));
  await sleep(3000);
  const st = await viewer.evaluate(() => window.viewer.stats());
  check('it gets the whole 2048 × 1024 picture, in H.264', st?.width === 2048 && st?.height === 1024 && st?.codec === 'video/H264', JSON.stringify(st));
  check('…at a frame rate fit to watch', st?.fps >= 25, `${st?.fps} fps`);
  const audio = await viewer.evaluate(() => window.viewer.audioTracks?.() ?? null);
  check('the sound track arrives', audio === 1, String(audio));

  const look = (yaw, pitch) => viewer.evaluate(([y, p]) => window.viewer.probe(y, p), [yaw, pitch]);
  const expect = async (label, cases) => {
    const got = [];
    let ok = true;
    for (const [yaw, pitch, colour] of cases) {
      const px = await look(yaw, pitch);
      got.push(`${yaw}/${pitch}: ${px}`);
      if (!near(px, colour)) ok = false;
    }
    check(label, ok, got.join('  '));
  };
  check('a 2:1 picture is worn as a sphere', (await viewer.evaluate(() => window.viewer.mode)) === 'sphere');
  await expect('360°: each quadrant where it belongs, top up, left left', [[-45, 30, 'red'], [45, 30, 'green'], [-45, -30, 'blue'], [45, -30, 'white'], [-135, 30, 'red'], [135, -30, 'white']]);
  await viewer.screenshot({ path: 'test/out/quest-sphere.png' });

  const project = async (mode, shows = mode) => {
    await pw.selectOption('#quest-projection', mode);
    await viewer.waitForFunction((m) => window.viewer.mode === m, shows, { timeout: 5000 });
  };
  await project('mirror');
  await expect('360° mirrored: the picture ahead, its mirror image behind', [[-45, 30, 'red'], [45, 30, 'green'], [135, 30, 'green'], [-135, 30, 'red'], [175, -30, 'white']]);
  await project('dome');
  await expect('180° dome: the picture over the front half, black behind', [[-45, 30, 'red'], [45, -30, 'white'], [-60, -30, 'blue'], [150, 0, 'black'], [-150, 0, 'black']]);
  await project('screen');
  await expect('screen: the picture ahead, the room dark around it', [[-20, 10, 'red'], [20, 10, 'green'], [-20, -10, 'blue'], [20, -10, 'white'], [120, 0, 'black'], [0, 60, 'black']]);
  await viewer.screenshot({ path: 'test/out/quest-screen.png' });
  await project('auto', 'sphere');

  // ── the headset, in VR (a stand-in for WebXR) ──
  const xr = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1200, height: 600 } })).newPage();
  watch(xr, 'xr');
  await xr.addInitScript(FAKE_XR);
  await xr.goto(url);
  await xr.waitForFunction(() => window.viewer?.connected, null, { timeout: 20000 });
  await xr.waitForSelector('#vr:not(.hidden)');
  check('it offers VR where the browser can', true);
  await xr.click('#vr');
  await xr.waitForFunction(() => window.__xr.frames > 10, null, { timeout: 10000 }).catch(async (e) => { throw new Error(`no VR frames; the page says “${await xr.textContent('#status')}”`); });
  let px = await xr.evaluate(() => window.__xr.pixels);
  check('in VR each eye sees where it looks (head position ignored)', near(px.left, 'green') && near(px.right, 'blue'), JSON.stringify(px));
  await xr.evaluate(() => window.__xr.session.dispatchEvent(new Event('select')));
  await xr.waitForFunction(() => { const f = window.__xr.frames; return new Promise((r) => setTimeout(() => r(window.__xr.frames > f + 3), 200)); });
  px = await xr.evaluate(() => window.__xr.pixels);
  check('the trigger turns what you look at to the front', near(px.left, 'red') && near(px.right, 'blue'), JSON.stringify(px));
  await xr.evaluate(() => window.__xr.session.end());
  check('leaving VR goes back to the window', (await xr.textContent('#vr')) === 'Enter VR');
  await pw.waitForFunction(() => /2 headsets watching/.test(document.getElementById('quest-viewers').textContent), null, { timeout: 5000 }).then(() => true, () => false)
    .then((ok) => check('two headsets at once', ok));
  await xr.context().close();

  // ── a 360° picture of the kind made for it, and what it costs Patchwerk ──
  await pw.selectOption('#resolution', '3840x1920');
  await sleep(5000);
  const big = await viewer.evaluate(() => window.viewer.stats());
  const fps = await pw.textContent('#fps');
  check('3840 × 1920 arrives at full size', big?.width === 3840 && big?.height === 1920, `${JSON.stringify(big)}; Patchwerk draws ${fps}`);

  // ── a reload of Patchwerk: the headset picks up again by itself ──
  await pw.reload();
  await pw.waitForFunction(() => window.patchwerk?.quest, null, { timeout: 30000 });
  await viewer.waitForFunction(() => window.viewer?.connected, null, { timeout: 30000 }).then(() => true, () => false)
    .then((ok) => check('after Patchwerk reloads, the headset reconnects on its own', ok));

  // ── switched off ──
  await pw.uncheck('#quest-on');
  await viewer.waitForFunction(() => /Waiting for Patchwerk/.test(document.getElementById('status').textContent), null, { timeout: 10000 }).then(() => true, () => false)
    .then((ok) => check('switched off, the headset is told', ok));
  check('…and the network server is gone', (await get(`${url}/`)) === 0);

  // ── the headset page opened as a tab next to Patchwerk, which hides it ──
  const h = await hiddenTab();
  check('with its tab hidden, Patchwerk keeps drawing for the headset', h.vis === 'hidden' && h.drawn > 60 && h.decoded > 60,
    `Patchwerk ${h.vis}, drew ${h.drawn} and the headset decoded ${h.decoded} frames in 2 s`);

  check('no page errors', problems.length === 0, problems.slice(0, 5).join(' | '));
} catch (e) {
  check('the run finished', false, e.stack?.split('\n').slice(0, 3).join(' '));
} finally {
  await browser.close();
  server.kill();
  rmSync(DIR, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} of ${total} checks failed` : `\nall ${total} checks passed`);
process.exit(failed ? 1 : 0);
