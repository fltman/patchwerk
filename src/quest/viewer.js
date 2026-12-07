// The headset's side: takes the picture and the sound Patchwerk sends over
// WebRTC and puts the picture around you, in VR or, before that, in a window
// you can drag to look around in. Patchwerk offers, this answers; the server
// only passes the messages along.
import { MODES, autoMode, createSphere, headingOf, invert, lookView, multiply, perspective, rotationOnly } from './sphere.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, xrCompatible: true });
const sphere = createSphere(gl);
const SOUND_KEY = 'patchwerk.quest.sound';

const video = document.createElement('video');
video.muted = true;
video.playsInline = true;
video.autoplay = true;

let ws = null, pc = null, chain = Promise.resolve();
let projection = 'auto';
let yaw = 0;                                   // set by pressing the trigger: ahead is where you look
const look = { yaw: 0, pitch: 0, fov: 1.75 };  // the window's own camera; fov across its longer side
let session = null, space = null, heading = 0;
let fresh = false, lastCallback = -1e9;

const mode = () => (MODES.includes(projection) ? projection : autoMode(aspect()));
const aspect = () => (video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 2);
const ready = () => video.readyState >= 2 && video.videoWidth > 0;

function status(text, live = false) {
  $('status').textContent = text;
  $('status').classList.toggle('live', live);
}

// ── connection ──────────────────────────────────────────
function connect() {
  ws = new WebSocket(`wss://${location.host}${location.pathname.replace(/\/?$/, '/')}ws`);
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    chain = chain.then(() => handle(msg)).catch((err) => console.error(err)); // one at a time, in order
  };
  ws.onclose = (e) => {
    drop();
    status(e.reason === 'too many headsets' ? 'Too many headsets are watching' : 'Waiting for Patchwerk…');
    setTimeout(connect, 2000);
  };
}

function drop() {
  pc?.close();
  pc = null;
  video.srcObject = null;
}

async function handle(msg) {
  if (msg.projection) projection = msg.projection;
  if (msg.description?.type === 'offer') {
    drop(); // a new offer is a new start (Patchwerk was reloaded, or the stream changed)
    pc = new RTCPeerConnection();
    const mine = pc;
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      if (video.srcObject !== stream) video.srcObject = stream;
      video.play().catch(() => {});
    };
    pc.onicecandidate = (e) => { if (e.candidate) send({ candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (pc !== mine) return;
      const s = pc.connectionState;
      if (s === 'connected') status('Live', true);
      else if (s === 'failed') status('Could not reach Patchwerk: is the headset on the same network?');
      else if (s !== 'closed') status(`${s[0].toUpperCase()}${s.slice(1)}…`);
    };
    await pc.setRemoteDescription(msg.description);
    await pc.setLocalDescription(await pc.createAnswer());
    send({ description: pc.localDescription.toJSON() });
  }
  if (msg.candidate && pc) await pc.addIceCandidate(msg.candidate).catch(() => {});
}

const send = (msg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };

// ── the picture ─────────────────────────────────────────
// a new frame only when the video has one; if the browser stops telling us (it may, inside VR), every time
if ('requestVideoFrameCallback' in video) {
  const tick = () => { fresh = true; lastCallback = performance.now(); video.requestVideoFrameCallback(tick); };
  video.requestVideoFrameCallback(tick);
}
function upload() {
  if (!ready()) return;
  if (fresh || performance.now() - lastCallback > 250) sphere.upload(video);
  fresh = false;
}

function drawWindow() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  upload();
  const vfov = w > h ? 2 * Math.atan(Math.tan(look.fov / 2) * (h / w)) : look.fov;
  const inv = invert(multiply(perspective(vfov, w / h), lookView(look.yaw, look.pitch)));
  sphere.draw(inv, { mode: mode(), yaw, aspect: aspect(), ready: ready() });
}

function windowLoop() {
  if (session) return;
  drawWindow();
  requestAnimationFrame(windowLoop);
}

// drag to look, scroll or pinch to zoom
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); $('hint').classList.add('hidden'); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const k = look.fov / Math.max(canvas.clientWidth, canvas.clientHeight);
  look.yaw -= (e.clientX - drag.x) * k;
  look.pitch = Math.max(-1.55, Math.min(1.55, look.pitch + (e.clientY - drag.y) * k));
  drag = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); look.fov = Math.max(0.5, Math.min(2.6, look.fov * Math.exp(e.deltaY * 0.001))); }, { passive: false });

// ── sound ───────────────────────────────────────────────
// Off until you ask: Patchwerk's own speakers may be in the same room. A browser
// only lets sound start from a click, so a remembered "on" waits for the first one.
function setSound(on, remember = true) {
  video.muted = !on;
  $('sound').textContent = on ? 'Sound on' : 'Sound off';
  if (remember) try { localStorage.setItem(SOUND_KEY, on ? '1' : ''); } catch { /* private window */ }
  video.play().catch(() => { video.muted = true; $('sound').textContent = 'Sound off'; });
}
$('sound').onclick = (e) => { e.stopPropagation(); setSound(video.muted); };
let soundWanted = false;
try { soundWanted = !!localStorage.getItem(SOUND_KEY); } catch { /* private window */ }
addEventListener('pointerdown', () => { if (soundWanted && video.muted) setSound(true, false); }, { once: true, capture: true });

// ── VR ──────────────────────────────────────────────────
async function enterVR() {
  session = await navigator.xr.requestSession('immersive-vr');
  await gl.makeXRCompatible();
  session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl, { antialias: false }), depthNear: 0.1, depthFar: 100 });
  space = await session.requestReferenceSpace('local');
  session.addEventListener('select', () => { yaw = -heading; }); // the trigger: what's ahead is where you look
  session.addEventListener('end', () => {
    session = null;
    $('vr').textContent = 'Enter VR';
    requestAnimationFrame(windowLoop);
  });
  $('vr').textContent = 'Exit VR';
  session.requestAnimationFrame(xrFrame);
}

function xrFrame(t, frame) {
  const s = frame.session;
  s.requestAnimationFrame(xrFrame);
  const pose = frame.getViewerPose(space);
  if (!pose) return;
  heading = headingOf(pose.transform.orientation);
  const layer = s.renderState.baseLayer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  upload();
  for (const view of pose.views) {
    const vp = layer.getViewport(view);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    const inv = invert(multiply(view.projectionMatrix, rotationOnly(view.transform.inverse.matrix)));
    if (inv) sphere.draw(inv, { mode: mode(), yaw, aspect: aspect(), ready: ready() });
  }
}

$('vr').onclick = () => {
  if (session) { session.end(); return; }
  enterVR().catch((e) => { session = null; status(`VR did not start: ${e.message}`); });
};

async function offerVR() {
  if (!window.isSecureContext) { $('hint').textContent = 'VR needs https: open the https:// address Patchwerk shows'; return; }
  if (!navigator.xr) { $('hint').textContent = 'Drag to look around · open this page in the headset’s browser for VR'; return; }
  if (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)) {
    $('vr').classList.remove('hidden');
    $('hint').textContent = 'Drag to look around · in VR, press the trigger to turn what you look at to the front';
  }
}

// for the tests: look somewhere, draw, and read the colour in the middle
window.viewer = {
  get mode() { return mode(); },
  get connected() { return pc?.connectionState === 'connected' && ready(); },
  audioTracks: () => video.srcObject?.getAudioTracks().length ?? 0,
  probe(yawDeg, pitchDeg) {
    Object.assign(look, { yaw: (yawDeg * Math.PI) / 180, pitch: (pitchDeg * Math.PI) / 180 });
    fresh = true;
    drawWindow();
    const px = new Uint8Array(4);
    gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return [...px.slice(0, 3)];
  },
  async stats() {
    if (!pc) return null;
    const report = await pc.getStats();
    for (const r of report.values()) {
      if (r.type === 'inbound-rtp' && r.kind === 'video') return { width: r.frameWidth, height: r.frameHeight, fps: r.framesPerSecond, decoded: r.framesDecoded, codec: report.get(r.codecId)?.mimeType, decodeMs: r.framesDecoded ? Math.round((r.totalDecodeTime / r.framesDecoded) * 1000) : null, decoder: r.decoderImplementation, dropped: r.framesDropped };
    }
    return null;
  },
};

offerVR();
connect();
requestAnimationFrame(windowLoop);
