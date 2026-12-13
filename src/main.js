// Boot: wires the patch, the editor, the renderer and the transport together.
import { Graph } from './graph/graph.js';
import { Editor } from './graph/editor.js';
import { AddMenu } from './graph/menu.js';
import { Renderer } from './engine/renderer.js';
import { Transport } from './audio/transport.js';
import { LiveInput } from './audio/live.js';
import { AudioInput, SCREEN, CLOCK, channelChoices } from './audio/input.js';
import { renderDemoTrack } from './audio/demoTrack.js';
import { CodePanel } from './ui/code.js';
import { saveTrack, loadTrack } from './ui/storage.js';
import { PRESETS } from './presets.js';
import { isImage } from './nodes/index.js';
import { Chat } from './ai/chat.js';
import { Outputs } from './ui/outputs.js';
import { QuestOut } from './ui/quest.js';
import { DJ } from './dj/dj.js';
import { PictureMeter } from './dj/picture.js';
import { DJPanel } from './ui/dj.js';
import { DmxPanel } from './ui/dmx.js';
import { MidiPanel } from './ui/midi.js';
import { PluginLibrary } from './ui/plugins.js';

const $ = (id) => document.getElementById(id);
const PATCH_KEY = 'patchwerk.patch.v1';

const graph = new Graph();
const menu = new AddMenu(document.body);
const editor = new Editor($('graph'), graph, menu);
const renderer = new Renderer($('out'), graph);
const transport = new Transport();
const code = new CodePanel(graph, renderer, editor);
const plugins = new PluginLibrary();
menu.extra = () => plugins.menuItems();
window.patchwerk = { graph, editor, renderer, transport, plugins }; // handy in the console

// ── toast & busy ────────────────────────────────────────
let toastTimer;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
function busy(text, progress) {
  $('busy').classList.toggle('hidden', text === null);
  if (text !== null) {
    $('busy-text').textContent = text;
    $('busy-bar').style.width = `${Math.round((progress ?? 0) * 100)}%`;
  }
}
editor.addEventListener('message', (e) => toast(e.detail.text));
menu.onRemove = (d) => { plugins.remove(d.plugin.name); toast(`Deleted the plugin “${d.plugin.name}”`); };
editor.addEventListener('save-plugin', (e) => {
  const snap = graph.snapshotGroup(e.detail.gid);
  if (!snap) return;
  const replaced = plugins.save(snap);
  toast(`${replaced ? 'Updated' : 'Saved'} the plugin “${snap.name}” — find it under My plugins in the add menu`);
});
const dj = new DJ({ graph, transport });
renderer.meter = new PictureMeter(renderer.gl, (stats) => { dj.picture = stats; });
const chat = new Chat({ graph, editor, renderer, transport, dj, toast });
document.getElementById('ai-btn').onclick = () => chat.toggle();
const djPanel = new DJPanel({ dj, graph, chat, transport });
const dmx = new DmxPanel({ renderer, graph, toast });
const midi = new MidiPanel({ graph, editor, toast });
renderer.midi = midi.midi;
Object.assign(window.patchwerk, { chat, dj, djPanel, dmx, midi });

// ── patch persistence ───────────────────────────────────
function loadPatch(json) {
  graph.load(json);
  graph.commit();
  requestAnimationFrame(() => editor.frameAll());
}
let saveTimer;
graph.addEventListener('commit', () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(PATCH_KEY, JSON.stringify(graph.toJSON())), 300);
});

PRESETS.forEach((p, i) => $('examples').append(new Option(p.name, i)));
$('examples').prepend(new Option('Load an example…', ''));
$('examples').value = '';
$('examples').addEventListener('change', (e) => {
  const p = PRESETS[e.target.value];
  if (p) { loadPatch(structuredClone(p.patch)); toast(`Loaded “${p.name}” — ⌘Z to go back`); }
  e.target.value = '';
});

$('undo').onclick = () => graph.undo();
$('redo').onclick = () => graph.redo();
$('save').onclick = () => {
  const blob = new Blob([JSON.stringify(graph.toJSON(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `patchwerk-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$('open').onclick = () => $('open-file').click();
$('open-file').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const text = await f.text();
    if (isPluginFile(JSON.parse(text))) importPlugins(text, f.name);
    else { loadPatch(JSON.parse(text)); toast(`Opened ${f.name}`); }
  } catch (err) { toast(`Couldn't open that: ${err.message}`); }
  e.target.value = '';
};

// ── plugin files ────────────────────────────────────────
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
function importPlugins(text, from) {
  const before = new Set(plugins.list().map((p) => p.name));
  const n = plugins.importJSON(text);
  if (!n) { toast(`No plugins in ${from}`); return; }
  const fresh = plugins.list().filter((p) => !before.has(p.name)).length;
  toast(`${n} plugin${n === 1 ? '' : 's'} from ${from}${fresh < n ? ` (${n - fresh} replaced one with the same name)` : ''} — under My plugins in the add menu`);
}
const isPluginFile = (json) => !!json && (json.patchwerkPlugins || (Array.isArray(json.nodes) && json.name && !json.version));
$('plugins-save').onclick = () => {
  const n = plugins.list().length;
  if (!n) { toast('No plugins yet: group some nodes (⌘G) and press ⤓ on the group'); return; }
  download(`patchwerk-plugins-${new Date().toISOString().slice(0, 10)}.json`, plugins.exportJSON());
  toast(`Saved ${n} plugin${n === 1 ? '' : 's'}`);
};
$('plugins-load').onclick = () => $('plugins-file').click();
$('plugins-file').onchange = async (e) => {
  for (const f of e.target.files) {
    try { importPlugins(await f.text(), f.name); } catch (err) { toast(`Couldn't read ${f.name}: ${err.message}`); }
  }
  e.target.value = '';
};

// ── tabs & code panel ───────────────────────────────────
let tab = 'graph';
function setTab(t) {
  tab = t;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  $('code').classList.toggle('hidden', t !== 'code');
  if (t === 'code') code.show([...editor.selected][0] ?? null);
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
editor.addEventListener('open-code', (e) => { editor.select(e.detail.id); setTab('code'); });
editor.addEventListener('select', (e) => { if (tab === 'code') code.show(e.detail.ids[0] ?? null); });
$('add-btn').onclick = () => {
  setTab('graph');
  const r = $('graph').getBoundingClientRect();
  editor.openAdd(r.left + r.width / 2 - 170, r.top + 80);
};

// ── transport ───────────────────────────────────────────
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
async function useTrack(name, getBuffer, remember) {
  busy(`Decoding ${name}…`, 0);
  try {
    const data = await getBuffer();
    if (data instanceof AudioBuffer) await transport.setBuffer(data, name, (p) => busy(`Analysing ${name}…`, p));
    else {
      await transport.load(data.slice(0), name, (p) => busy(`Analysing ${name}…`, p));
      if (remember) saveTrack(name, data).catch(() => {});
    }
    const a = transport.reader.analysis;
    toast(`${name}: ${a.bpm.toFixed(1)} BPM, ${a.onsets.kick.times.length} kicks, ${fmtTime(a.duration)}`);
  } catch (err) {
    console.error(err);
    toast(`Couldn't load ${name}: ${err.message}`);
  }
  busy(null);
  drawOverview();
}
const loadDemo = () => useTrack('Patchwerk demo — acid loop (130 BPM)', () => renderDemoTrack(), false);
const loadFile = (file) => useTrack(file.name, () => file.arrayBuffer(), true);

$('play').onclick = () => transport.toggle();

// ── live input: when Soundwerk or AI-DJ sends, the pictures can follow it instead of the track ──
const live = new LiveInput();
window.patchwerk.live = live;
let wantLive = false;   // stays on when the source goes away, so a reload over there picks up again
function follow(on) {
  if (on) { stopInput(); transport.goLive(live.analysis); }
  else if (transport.live === live.analysis) transport.leaveLive();
  showLive();
  drawOverview();
}
function showLive() {
  const b = $('live-btn');
  const following = transport.live === live.analysis;
  const waiting = wantLive && !following;
  b.classList.toggle('on', following);
  b.classList.toggle('wait', waiting);
  b.classList.toggle('ready', live.available && !following);
  b.title = following ? 'Following the live source. Click to go back to the track'
    : waiting ? 'Waiting for Soundwerk or AI-DJ: press ⇢ Patchwerk over there. Click to stop waiting'
      : live.available ? 'A live source is sending. Click to follow it'
        : 'Follow what Soundwerk or AI-DJ is playing instead of the track';
}
$('live-btn').onclick = () => {
  wantLive = transport.live === live.analysis ? false : !wantLive || input.on;
  if (wantLive && !live.available) toast('Waiting for Soundwerk or AI-DJ: press ⇢ Patchwerk over there');
  follow(wantLive && live.available);
};
live.addEventListener('change', () => transport.liveChanged());
live.addEventListener('source', () => {
  if (live.available && (wantLive || (!transport.playing && !input.on))) { wantLive = true; follow(true); toast('Following the live source'); }
  else if (live.available) { showLive(); toast('A live source is sending: press ◉ Live to follow it'); }
  else if (transport.live === live.analysis) { follow(false); toast('The live source has gone'); }
  else showLive();
});

// ── audio input: a mic, a line in, a USB interface, a tab's sound, or only a MIDI clock ──
// With a MIDI clock coming in, the tempo and the beat come from it; with none, by ear.
const input = new AudioInput(transport.ctx, transport.recordStream);
input.clock = () => midi.midi.clock.state();
window.patchwerk.input = input;
function stopInput() {
  if (!input.on) return;
  input.stop();
  if (transport.live && transport.live !== live.analysis) transport.leaveLive();
  showInput();
}
async function startInput(deviceId) {
  try {
    await input.start(deviceId);
  } catch (err) {
    console.error(err);
    const screen = deviceId === SCREEN;
    if (!(screen && err.name === 'NotAllowedError')) { // a closed share picker needs no word
      toast(err.name === 'NotAllowedError' ? 'The browser wasn\'t allowed to listen: allow the microphone for this page and try again'
        : err.name === 'NotFoundError' ? 'No audio input found: plug in a mic or an interface' : `Couldn't open the input: ${err.message}`);
    }
    showInput();
    listDevices();
    return;
  }
  wantLive = false;
  transport.goLive(input.analysis, `${input.label}, live`);
  showLive();
  drawOverview();
  showInput();
  listDevices();
  const clock = midi.midi.clock.state();
  toast(input.kind === 'clock' ? (clock ? `Following the MIDI clock at ${clock.bpm.toFixed(1)} BPM, with no sound` : 'Waiting for a MIDI clock: start the clock on the other side')
    : clock ? `Listening to ${input.label}, on the beat of the MIDI clock`
      : `Listening to ${input.label}. The tempo settles in a few seconds; click the BPM on the one to set the bar`);
}
async function listDevices() {
  const sel = $('input-device');
  const list = await input.devices().catch(() => []);
  const opt = (value, label) => Object.assign(document.createElement('option'), { value, textContent: label, selected: value === input.deviceId });
  const opts = list.map((d) => opt(d.id, d.label));
  if (!list.length) opts.push(opt('', 'Default input'));
  if (AudioInput.screenSupported) opts.push(opt(SCREEN, 'Sound of a tab or the screen…'));
  opts.push(opt(CLOCK, 'MIDI clock only (no sound)'));
  sel.replaceChildren(...opts);
  const ch = $('input-channels');
  ch.replaceChildren(...channelChoices(input.channelMax).map((c) => Object.assign(document.createElement('option'), { value: c.value, textContent: c.label, selected: c.value === input.channels })));
}
function showInput() {
  const b = $('input-btn');
  b.classList.toggle('on', input.on);
  b.title = input.on ? `Listening to ${input.label}. Click to go back to the track` : 'Listen to a mic, a line in, a USB audio interface or the sound of a tab instead of the track';
  const sound = input.on && input.kind !== 'clock';
  $('input-channels').classList.toggle('hidden', !sound || input.channelMax < 2);
  $('input-gain').classList.toggle('hidden', !sound);
  $('input-gain').value = input.gainDb;
  $('input-gain').title = `Input gain: ${input.gainDb > 0 ? '+' : ''}${input.gainDb} dB. Turn a quiet line in up until the level meter moves`;
  $('bpm').title = input.on ? 'Click on the one: that beat starts the bar' : '';
  $('bpm').classList.toggle('tap', input.on);
}
$('input-btn').onclick = () => {
  if (!AudioInput.supported) { toast('This browser can\'t listen to an audio input here'); return; }
  if (input.on) { stopInput(); if (wantLive && live.available) follow(true); return; }
  startInput($('input-device').value || input.deviceId);
};
$('input-device').onchange = (e) => startInput(e.target.value);
$('input-channels').onchange = async (e) => {
  try { await input.setChannels(e.target.value); } catch (err) { toast(`Couldn't open those channels: ${err.message}`); }
  if (input.on && transport.live !== input.analysis) transport.goLive(input.analysis, `${input.label}, live`);
  showInput();
  listDevices();
};
$('input-gain').oninput = (e) => { input.setGain(Number(e.target.value)); showInput(); };
$('bpm').onclick = () => {
  if (!input.on) return;
  if (midi.midi.clock.state()) midi.midi.clock.markDownbeat();
  else input.analysis.markDownbeat();
  toast('That beat is the one');
};
input.addEventListener('change', () => transport.liveChanged());
input.addEventListener('ended', () => { if (transport.live && transport.live !== live.analysis) transport.leaveLive(); showInput(); toast('The audio input has gone'); });
navigator.mediaDevices?.addEventListener?.('devicechange', () => listDevices());
showInput();
listDevices();
$('load').onclick = () => $('load-file').click();
$('load-file').onchange = (e) => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; };
$('demo').onclick = loadDemo;
transport.addEventListener('change', () => {
  $('play').textContent = transport.playing ? '❚❚' : '▶';
  $('play').classList.toggle('playing', transport.playing);
  $('track-name').textContent = transport.name || 'No track';
  $('bpm').textContent = transport.reader ? `${transport.reader.analysis.bpm.toFixed(1)} BPM` : '— BPM';
});

// drag & drop a track anywhere
let dragDepth = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer.types.includes('Files')) { dragDepth++; $('drop').classList.remove('hidden'); } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').classList.add('hidden'); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop').classList.add('hidden');
  const f = [...e.dataTransfer.files][0];
  if (!f) return;
  if (f.name.endsWith('.json')) f.text().then((t) => (isPluginFile(JSON.parse(t)) ? importPlugins(t, f.name) : loadPatch(JSON.parse(t))));
  else loadFile(f);
});

// ── overview: the whole track, its bars, and where we are ──
const ov = $('overview');
const ovStatic = document.createElement('canvas');
function drawOverview() {
  const dpr = devicePixelRatio || 1;
  ov.width = ovStatic.width = Math.round(ov.clientWidth * dpr);
  ov.height = ovStatic.height = Math.round(ov.clientHeight * dpr);
  const c = ovStatic.getContext('2d');
  const W = ovStatic.width, H = ovStatic.height;
  c.clearRect(0, 0, W, H);
  const r = transport.reader;
  if (!r || transport.live) return;
  const a = r.analysis;
  for (let x = 0; x < W; x++) {
    const f0 = Math.floor((x / W) * a.frames), f1 = Math.max(f0 + 1, Math.floor(((x + 1) / W) * a.frames));
    let lv = 0, bass = 0, en = 0;
    for (let f = f0; f < f1; f++) { lv = Math.max(lv, a.level[f]); bass = Math.max(bass, a.bands.bass[f]); en += a.energy[f]; }
    en /= f1 - f0;
    const h = lv * (H - 10);
    c.fillStyle = `hsl(${280 - en * 250}, 70%, ${28 + en * 30}%)`;
    c.fillRect(x, (H - h) / 2, 1, h);
    c.fillStyle = 'rgba(255,176,0,0.55)';
    c.fillRect(x, H - 2 - bass * 6, 1, 2);
  }
  a.beats.forEach((t, i) => {
    if ((((i - a.downbeat) % 4) + 4) % 4 !== 0) return;
    const x = Math.round((t / a.duration) * W);
    c.fillStyle = (((i - a.downbeat) / 4) | 0) % 4 === 0 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.1)';
    c.fillRect(x, 0, 1, 5 * dpr);
  });
  c.fillStyle = 'rgba(255,255,255,0.55)';
  for (const s of a.sections ?? []) c.fillRect(Math.round((s.start / a.duration) * W), 0, 1, H);
}
function drawPlayhead(t) {
  const c = ov.getContext('2d');
  c.clearRect(0, 0, ov.width, ov.height);
  c.drawImage(ovStatic, 0, 0);
  if (!transport.duration) return;
  const x = (t / transport.duration) * ov.width;
  c.fillStyle = '#fff';
  c.fillRect(Math.round(x), 0, 2, ov.height);
}
let seeking = false;
const seekTo = (e) => {
  const r = ov.getBoundingClientRect();
  transport.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * transport.duration);
};
ov.addEventListener('pointerdown', (e) => { seeking = true; ov.setPointerCapture(e.pointerId); seekTo(e); });
ov.addEventListener('pointermove', (e) => { if (seeking) seekTo(e); });
ov.addEventListener('pointerup', () => { seeking = false; });
addEventListener('resize', drawOverview);

// ── meter rack ──────────────────────────────────────────
const METERS = ['bass', 'lowmid', 'mid', 'high', 'treble', 'level', 'kick', 'snare', 'hat', 'beat', 'downbeat', 'phase', 'bar', 'energy'];
const meterEls = METERS.map((name) => {
  const m = document.createElement('div');
  m.className = `meter-v${['phase', 'bar', 'beat', 'downbeat'].includes(name) ? ' clock' : ''}`;
  m.innerHTML = '<div class="bar"><i></i></div><span></span>';
  m.querySelector('span').textContent = name;
  $('meters').append(m);
  return m.querySelector('i');
});

// ── settings ────────────────────────────────────────────
function setResolution(value) {
  const [w, h] = value.split('x').map(Number);
  renderer.setResolution(w, h);
  document.documentElement.style.setProperty('--aspect', `${w} / ${h}`);
  $('preview').style.aspectRatio = `${w} / ${h}`;
  $('preview').style.maxHeight = h > w ? '60vh' : '';
  localStorage.setItem('patchwerk.res', value);
}
$('resolution').value = localStorage.getItem('patchwerk.res') || '1280x720';
setResolution($('resolution').value);
$('resolution').onchange = (e) => setResolution(e.target.value);

// Sync: moves the picture against the sound, in ms. Plus when the picture is late (a projector, a
// screen, Syphon or NDI further on), minus when the sound is (a big PA, Bluetooth speakers).
const SYNC_KEY = 'patchwerk.sync';
function setSync(ms) {
  ms = Math.max(-500, Math.min(500, Math.round(Number(ms) || 0)));
  transport.sync = ms / 1000;
  $('sync').value = ms;
  $('sync-value').value = `${ms > 0 ? '+' : ''}${ms} ms`;
  try { localStorage.setItem(SYNC_KEY, String(ms)); } catch { /* private mode */ }
}
$('sync').oninput = (e) => setSync(e.target.value);
$('sync').ondblclick = () => setSync(0);
$('sync-value').onclick = () => setSync(0);
setSync((() => { try { return localStorage.getItem(SYNC_KEY); } catch { return 0; } })());
// previews are off until a node's ◉ asks for one; this box shows them all (and is remembered)
const PREVIEW_KEY = 'patchwerk.previews.all';
const setPreviewAll = (on) => { editor.previewAll = on; $('thumbs').checked = on; editor.syncPreviews(); };
$('thumbs').onchange = (e) => { setPreviewAll(e.target.checked); try { localStorage.setItem(PREVIEW_KEY, e.target.checked ? '1' : '0'); } catch { /* private mode */ } };
setPreviewAll((() => { try { return localStorage.getItem(PREVIEW_KEY) === '1'; } catch { return false; } })());

$('fullscreen').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : $('preview').requestFullscreen());
$('preview').addEventListener('dblclick', () => $('fullscreen').click());

// ── recording: the output canvas + the music, in real time ──
let recorder = null, recStart = 0;
$('rec').onclick = () => {
  if (recorder) { recorder.stop(); return; }
  const stream = new MediaStream([...$('out').captureStream(60).getVideoTracks(), ...transport.recordStream.stream.getAudioTracks()]);
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16e6 });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `patchwerk-${Date.now()}.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
    a.click();
    recorder = null;
    $('rec').classList.remove('recording');
    $('rec-time').classList.add('hidden');
    toast('Recording saved');
  };
  recorder.start(500);
  recStart = performance.now();
  $('rec').classList.add('recording');
  $('rec-time').classList.remove('hidden');
  if (!transport.playing) transport.play();
};

// ── keyboard ────────────────────────────────────────────
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select') || menu.isOpen) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); chat.toggle(); }
  else if (e.code === 'Space') { e.preventDefault(); transport.toggle(); }
  else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? graph.redo() : graph.undo(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); editor.duplicateSelected(); }
  else if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); e.shiftKey ? editor.ungroupSelected() : editor.groupSelected(); }
  else if (tab !== 'graph') return;
  else if (e.key === 'Tab') { e.preventDefault(); editor.openAdd(editor.pointer.x, editor.pointer.y); }
  else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); editor.deleteSelected(); }
  else if (e.key === 'f' || e.key === 'F') editor.frameAll();
  else if (e.key === 'Escape') editor.select(null);
});

// ── the loop ────────────────────────────────────────────
let last = performance.now(), lastThumbs = 0, frames = 0, fpsAt = last;
// One frame of everything. `time`/`playing` come from the transport, or from the
// capture tool, which steps through a track frame by frame for perfectly synced video.
function step(now, time, playing, wallDt, everyThumb = false) {
  dj.tick();
  for (const id of dj.touched) editor.refreshNode(id);
  dj.touched.clear();
  const visible = tab === 'graph' ? editor.visibleNodes() : [];
  const visibleImage = visible.filter((id) => isImage(graph.def(graph.nodes.get(id))));
  let thumbs = null;
  // zoomed far out the previews are small, and there tend to be many: smaller tiles, a little less often
  const far = editor.view.zoom < 0.35;
  if (everyThumb || now - lastThumbs > (far ? 150 : 60)) { thumbs = editor.thumbTargets(visibleImage); lastThumbs = now; }
  renderer.frame({
    time, dt: playing ? wallDt : 0, wallDt, playing,
    reader: transport.reader, mono: transport.mono, sampleRate: transport.buffer?.sampleRate ?? 44100,
    visible: visibleImage.filter((id) => editor.previewing(id)), thumbs, thumbSize: far ? 128 : 256,
  });
  dmx.frame();
  midi.frame();
  editor.tick(renderer, visible);
  if (tab === 'code') code.tick();

  if (transport.reader) {
    const f = transport.reader.features(time, 0.2);
    METERS.forEach((k, i) => { meterEls[i].style.height = `${Math.min(1, f[k]) * 100}%`; });
  }
  $('time').textContent = transport.live ? `${fmtTime(time)} live` : `${fmtTime(time)} / ${fmtTime(transport.duration)}`;
  drawPlayhead(time);
  if (recorder) $('rec-time').textContent = `● ${fmtTime((now - recStart) / 1000)}`;
  frames++;
  if (now - fpsAt > 500) { $('fps').textContent = `${Math.round((frames * 1000) / (now - fpsAt))} fps · ${graph.nodes.size} nodes`; frames = 0; fpsAt = now; }
}
function frame(now) {
  const wallDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  step(now, transport.visualTime, transport.playing, wallDt);
}
function loop(now) {
  if (!document.hidden) frame(now);
  requestAnimationFrame(loop);
}

// A hidden tab gets no animation frames. Someone may still be watching (the headset
// tab opened next to this one, Syphon, NDI), so then a worker's clock keeps it drawing.
const ticker = new Worker(new URL('./engine/ticker.js', import.meta.url));
const watched = () => !!renderer.tap || !!window.patchwerk.quest?.watching;
ticker.onmessage = () => { if (document.hidden && watched()) frame(performance.now()); };
document.addEventListener('visibilitychange', () => ticker.postMessage(document.hidden));

window.patchwerk.loadTrackUrl = (url, name) => useTrack(name ?? decodeURIComponent(url.split('/').pop()), () => fetch(url).then((r) => r.arrayBuffer()), false);

// ── capture mode (?capture): no live loop; tools/capture.mjs drives frames ──
const CAPTURE = new URLSearchParams(location.search).has('capture');
if (CAPTURE) {
  document.body.classList.add('capture');
  window.patchwerk.capture = {
    frame(t, fps = 30) {
      step(t * 1000, t, true, 1 / fps, true);
      $('play').textContent = '❚❚';
      $('play').classList.add('playing');
    },
    loadTrackUrl: (url, name) => window.patchwerk.loadTrackUrl(url, name),
    loadPatch: (json) => { graph.load(json); graph.commit(); editor.frameAll(); },
    loadPreset: (name) => { const p = PRESETS.find((x) => x.name === name); graph.load(structuredClone(p.patch)); graph.commit(); editor.frameAll(); },
    present(on) { document.body.classList.toggle('present', on); },
    setTab,
    setResolution: (v) => { $('resolution').value = v; setResolution(v); },
  };
}

// ── boot ────────────────────────────────────────────────
let saved = null;
try { saved = JSON.parse(localStorage.getItem(PATCH_KEY)); } catch { /* ignore */ }
loadPatch(saved?.nodes?.length ? saved : structuredClone(PRESETS[0].patch));
if (!CAPTURE) {
  window.patchwerk.outputs = new Outputs({ renderer, toast });
  window.patchwerk.quest = new QuestOut({ canvas: $('out'), transport, toast });
  requestAnimationFrame(loop);
}
const last_ = CAPTURE ? null : await loadTrack().catch(() => null);
if (last_) await useTrack(last_.name, async () => last_.data, false);
else if (!CAPTURE) await loadDemo();
// the broadcast director steers the picture through /api/live?role=control (live-dj-patchwerk-demo)
live.addEventListener('control', async (e) => {
  const c = e.detail, reply = (r) => live.reply({ id: c.id, ...r });
  const texts = () => [...graph.nodes.values()].filter((n) => n.type === 'text');
  try {
    if (c.op === 'status') return reply({ ok: true, presets: PRESETS.map((p) => p.name), texts: texts().map((n) => n.params.text), following: transport.live === live.analysis, busy: chat.busy });
    if (c.op === 'text') {
      const list = texts();
      list.forEach((n) => graph.setParam(n.id, 'text', String(c.value ?? '').slice(0, 200)));
      if (list.length) graph.commit();
      return reply({ ok: list.length > 0, changed: list.length, ...(list.length ? {} : { error: 'the patch has no Text node' }) });
    }
    if (c.op === 'preset') {
      const p = PRESETS.find((x) => x.name.toLowerCase() === String(c.name).toLowerCase());
      if (!p) return reply({ ok: false, error: `no preset "${c.name}"`, presets: PRESETS.map((x) => x.name) });
      loadPatch(structuredClone(p.patch));
      toast(`Loaded “${p.name}” (from the stream)`);
      return reply({ ok: true });
    }
    if (c.op === 'ask') {
      if (chat.busy) return reply({ ok: false, error: 'the patch assistant is busy with the last wish' });
      const before = chat.items.length;
      await chat.send(`[From the live stream's director: a wish for the picture, from the audience. Change the look in that direction in one go. Keep the live input and the DJ rig working; do not ask questions back.]\n\n${String(c.text ?? '').slice(0, 500)}`);
      const said = chat.items.slice(before).filter((i) => i.kind === 'assistant' || i.kind === 'error');
      const err = said.find((i) => i.kind === 'error');
      return reply({ ok: !err, said: said.filter((i) => i.kind === 'assistant').map((i) => i.text).join('\n').slice(0, 600), ...(err ? { error: err.text } : {}) });
    }
    reply({ ok: false, error: `unknown op "${c.op}"` });
  } catch (err) { reply({ ok: false, error: err.message }); }
});
if (!CAPTURE) live.connect();   // after the track, which would otherwise knock the page off it
