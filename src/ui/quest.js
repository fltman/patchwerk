// The Quest switch: the output and the sound, as 360° video in a headset.
// Every headset that opens the address gets its own WebRTC connection from
// here, carrying the output canvas and the track. server/quest.mjs passes the
// offers along and serves the headset's page (src/quest/).
const STORE = 'patchwerk.quest';
const FPS = 60;
const LABELS = { auto: 'Auto', sphere: '360°', mirror: '360° mirrored', dome: '180° dome', screen: 'Screen' };
const TIPS = {
  auto: '360° for a 2:1 picture, 360° mirrored for any other shape',
  sphere: 'The whole picture once around you. Pick a 360° resolution (2:1) for this',
  mirror: 'The picture ahead and its mirror image behind, so there is no seam whatever the patch',
  dome: 'The picture over the half of the world in front of you',
  screen: 'A big curved screen in front of you',
};

// bits per second for this picture at FPS: plenty for Wi-Fi 6, capped where headsets' Wi-Fi gives up
export const bitrateFor = (w, h) => Math.round(Math.min(50e6, Math.max(4e6, w * h * FPS * 0.1)));

// H.264 first: both a Mac and a Quest encode and decode it in hardware
export function preferH264(codecs) {
  const rank = (c) => (c.mimeType !== 'video/H264' ? 2 : /profile-level-id=64/.test(c.sdpFmtpLine ?? '') ? 0 : 1);
  return [...codecs].sort((a, b) => rank(a) - rank(b));
}

// Chrome starts a stream at a few hundred kbit/s and only finds more by trying, so
// a big picture shows nothing but a frame or two for the first several seconds.
// Telling it where to start (Chrome reads this from the answer) has the picture
// moving within a couple of seconds.
export function withStartBitrate(sdp, kbps) {
  const lines = sdp.split('\r\n');
  const types = new Set();
  for (const l of lines) {
    const m = /^a=rtpmap:(\d+) (H264|VP8|VP9|AV1)\/90000/.exec(l);
    if (m) types.add(m[1]);
  }
  const out = [];
  for (const l of lines) {
    const fmtp = /^a=fmtp:(\d+) /.exec(l);
    if (fmtp && types.has(fmtp[1])) {
      out.push(/x-google-start-bitrate/.test(l) ? l : `${l};x-google-start-bitrate=${kbps}`);
      types.delete(fmtp[1]);
      continue;
    }
    out.push(l);
  }
  // codecs with no parameters at all get a line of their own, after their rtpmap
  for (const pt of types) {
    const at = out.findIndex((l) => l.startsWith(`a=rtpmap:${pt} `));
    out.splice(at + 1, 0, `a=fmtp:${pt} x-google-start-bitrate=${kbps}`);
  }
  return out.join('\r\n');
}

export class QuestOut {
  constructor({ canvas, transport, toast }) {
    this.canvas = canvas;
    this.transport = transport;
    this.toast = toast;
    this.peers = new Map(); // headset id → RTCPeerConnection
    this.stream = null;
    this.chain = Promise.resolve();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* nothing kept */ }
    this.wanted = !!saved.on;
    this.projection = LABELS[saved.projection] ? saved.projection : 'auto';
    this.state = { on: false, urls: [], viewers: 0 };
    this.build();
    this.connect();
    this.timer = setInterval(() => this.retune(), 2000);
  }

  build() {
    const box = document.getElementById('quest-on');
    box.checked = this.wanted;
    box.onchange = () => { this.wanted = box.checked; this.sync(); };
    const sel = document.getElementById('quest-projection');
    for (const [k, label] of Object.entries(LABELS)) {
      const o = new Option(label, k);
      o.title = TIPS[k];
      sel.append(o);
    }
    sel.value = this.projection;
    sel.onchange = () => { this.projection = sel.value; this.sync(); this.show(); };
    this.box = box;
    this.sel = sel;
  }

  connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/quest`);
    ws.onopen = () => { this.connected = true; this.sync(); };
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      this.chain = this.chain.then(() => this.handle(msg)).catch((err) => console.error('Quest:', err)); // in order: an answer before its candidates
    };
    ws.onclose = (e) => {
      for (const id of [...this.peers.keys()]) this.leave(id);
      this.state = { on: false, urls: [], viewers: 0 };
      this.show();
      if (e.code === 4000) { this.toast('Another Patchwerk tab now sends to the headset'); return; }
      if (this.connected) setTimeout(() => this.connect(), 2000); // the server restarted: come back when it does
    };
    this.ws = ws;
  }

  send(msg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg)); }

  sync() {
    localStorage.setItem(STORE, JSON.stringify({ on: this.wanted, projection: this.projection }));
    this.send({ on: this.wanted, projection: this.projection });
  }

  async handle(msg) {
    if (msg.state) {
      this.state = msg.state;
      if (msg.state.error) {
        this.toast(`Quest: ${msg.state.error}`);
        this.wanted = false;
        this.sync();
      }
      this.show();
    }
    if (msg.join) await this.join(msg.join);
    if (msg.leave) this.leave(msg.leave);
    const pc = this.peers.get(msg.from);
    if (pc && msg.description) {
      const kbps = Math.round(Math.min(20e6, bitrateFor(this.canvas.width, this.canvas.height) / 2) / 1000);
      await pc.setRemoteDescription({ type: msg.description.type, sdp: withStartBitrate(msg.description.sdp, kbps) });
    }
    if (pc && msg.candidate) await pc.addIceCandidate(msg.candidate).catch(() => {});
  }

  // the output canvas as it is drawn, and the track as it is heard
  media() {
    if (this.stream?.getVideoTracks()[0]?.readyState !== 'live') {
      const [video] = this.canvas.captureStream(FPS).getVideoTracks();
      video.contentHint = 'motion';
      const audio = this.transport.recordStream.stream.getAudioTracks();
      this.stream = new MediaStream([video, ...audio]);
    }
    return this.stream;
  }

  async join(id) {
    this.leave(id);
    const stream = this.media();
    const pc = new RTCPeerConnection({ bundlePolicy: 'max-bundle' });
    this.peers.set(id, pc);
    const video = pc.addTransceiver(stream.getVideoTracks()[0], {
      direction: 'sendonly', streams: [stream],
      sendEncodings: [{ maxBitrate: bitrateFor(this.canvas.width, this.canvas.height), maxFramerate: FPS }],
    });
    const codecs = RTCRtpSender.getCapabilities?.('video')?.codecs;
    if (codecs && video.setCodecPreferences) video.setCodecPreferences(preferH264(codecs));
    for (const track of stream.getAudioTracks()) pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] });
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ to: id, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => this.show();
    await pc.setLocalDescription(await pc.createOffer());
    this.send({ to: id, description: pc.localDescription.toJSON() });
  }

  // is a headset receiving the picture right now?
  get watching() { return [...this.peers.values()].some((pc) => pc.connectionState === 'connected'); }

  leave(id) {
    this.peers.get(id)?.close();
    this.peers.delete(id);
  }

  // The bitrate follows the resolution. When the network can't carry it yet, Chrome
  // lowers the resolution for a while and keeps the frame rate: held at full size it
  // drops frames instead, sends less, and so never finds out the network could take
  // more (on a LAN it stayed at ~20 fps and 5 Mbit/s; this way 4K is back in ~40 s).
  async tune(pc) {
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
    const p = sender?.getParameters();
    if (!p?.encodings?.length) return;
    const bitrate = bitrateFor(this.canvas.width, this.canvas.height);
    if (p.encodings[0].maxBitrate === bitrate) return;
    p.encodings[0].maxBitrate = bitrate;
    p.encodings[0].maxFramerate = FPS;
    await sender.setParameters(p);
  }

  retune() { // the resolution may have changed
    for (const pc of this.peers.values()) this.tune(pc).catch(() => {});
    this.show();
  }

  show() {
    const { on, urls, viewers } = this.state;
    this.box.checked = this.wanted;
    this.box.closest('label').classList.toggle('live', on);
    document.getElementById('quest').classList.toggle('hidden', !on);
    const link = document.getElementById('quest-url');
    link.textContent = urls[0] ?? 'no network found';
    link.href = urls[0] ?? '#';
    link.title = urls.length > 1 ? `Also: ${urls.slice(1).join(', ')}` : 'Open this in the headset’s browser and accept the certificate warning once';
    const live = [...this.peers.values()].filter((pc) => pc.connectionState === 'connected').length;
    document.getElementById('quest-viewers').textContent =
      live ? `${live} headset${live > 1 ? 's' : ''} watching` : viewers ? 'connecting…' : 'no headset yet';
    const square = this.canvas.width / this.canvas.height;
    document.getElementById('quest-note').textContent =
      this.projection === 'sphere' && Math.abs(square - 2) > 0.1 ? ' · pick a 360° resolution for this' : '';
    this.sel.title = TIPS[this.projection];
  }
}
