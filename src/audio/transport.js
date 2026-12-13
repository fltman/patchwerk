// Plays the track and owns "now". Visual time = what you hear, minus output latency, plus the
// Sync setting: what the browser can't know, the projector's lag or the PA's, set by eye and ear.
import { createReader } from './features.js';

export class Transport extends EventTarget {
  constructor() {
    super();
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
    this.recordStream = this.ctx.createMediaStreamDestination();
    this.out.connect(this.recordStream);
    this.buffer = null;
    this.mono = null;
    this.reader = null;
    this.name = '';
    this.source = null;
    this.offset = 0;
    this.startedAt = 0;
    this.playing = false;
    this.loop = true;
    this.live = null;   // a live source standing in for the track
    this.file = null;   // the track, while it does
    this.sync = 0;      // seconds the picture runs ahead of the sound; below 0 it runs behind
  }

  get duration() { return this.buffer?.duration ?? 0; }

  get time() {
    if (this.live) return this.live.time;
    if (!this.playing) return this.offset;
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    let t = this.ctx.currentTime - this.startedAt - latency;
    const d = this.duration;
    if (this.loop && d) t = ((t % d) + d) % d;
    return Math.max(0, Math.min(t, d));
  }

  // The moment the picture shows: now, moved by Sync. A track's analysis is all there, so the picture
  // can run ahead of it or behind; a live source's beat grid runs on ahead too, but its hits and
  // levels are only known once heard, so ahead of them it shows the last ones. A paused track shows
  // the frame under the playhead, as it is.
  get visualTime() {
    const t = this.time;
    if (!this.sync || (!this.playing && !this.live)) return t;
    if (this.live) return t + this.sync;
    const d = this.duration;
    let v = t + this.sync;
    if (this.loop && d) v = ((v % d) + d) % d;
    return Math.max(0, Math.min(v, d));
  }

  // Decode, mix to mono, analyse in a worker. onProgress(0..1).
  async load(arrayBuffer, name, onProgress = () => {}) {
    const buffer = await this.ctx.decodeAudioData(arrayBuffer);
    await this.setBuffer(buffer, name, onProgress);
  }

  // A live source's clock takes over: Soundwerk, whose own window plays the sound, or an audio input,
  // which is in the room already. Either way nothing is heard here. One live source at a time.
  goLive(live, name = 'Live source') {
    if (this.live === live) return;
    if (!this.live) {
      this.pause();
      this.file = { buffer: this.buffer, mono: this.mono, reader: this.reader, name: this.name };
    }
    this.live = live;
    Object.assign(this, { buffer: null, mono: live.samples, reader: live.reader, name, playing: live.running });
    this.emit();
  }

  leaveLive() {
    if (!this.live) return;
    this.live = null;
    Object.assign(this, this.file, { file: null, playing: false });
    this.emit();
  }

  liveChanged() {
    if (!this.live) return;
    this.playing = this.live.running;
    this.emit();
  }

  async setBuffer(buffer, name, onProgress = () => {}) {
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < d.length; i++) mono[i] += d[i] / buffer.numberOfChannels;
    }
    const analysis = await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const copy = mono.slice();
      worker.onmessage = (e) => {
        if (e.data.progress !== undefined) onProgress(e.data.progress);
        if (e.data.result) { resolve(e.data.result); worker.terminate(); }
      };
      worker.onerror = (e) => { reject(new Error(e.message)); worker.terminate(); };
      worker.postMessage({ samples: copy, sampleRate: buffer.sampleRate }, [copy.buffer]);
    });
    this.leaveLive();
    this.stopSource();
    this.playing = false;
    this.buffer = buffer;
    this.mono = mono;
    this.reader = createReader(analysis);
    this.name = name;
    this.offset = 0;
    this.emit();
  }

  play() {
    if (!this.buffer || this.playing || this.live) return;
    this.ctx.resume();
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.loop = this.loop;
    s.connect(this.out);
    s.start(0, Math.min(this.offset, this.duration - 0.001));
    s.onended = () => {
      if (this.source !== s) return;
      this.source = null;
      this.playing = false;
      this.offset = 0;
      this.emit();
    };
    this.source = s;
    this.startedAt = this.ctx.currentTime - this.offset;
    this.playing = true;
    this.emit();
  }

  pause() {
    if (!this.playing || this.live) return;
    this.offset = this.time;
    this.stopSource();
    this.playing = false;
    this.emit();
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  seek(t) {
    if (this.live) return;
    const was = this.playing;
    if (was) { this.stopSource(); this.playing = false; }
    this.offset = Math.max(0, Math.min(t, this.duration));
    if (was) this.play();
    else this.emit();
  }

  stopSource() {
    if (!this.source) return;
    const s = this.source;
    this.source = null;
    try { s.stop(); } catch { /* already stopped */ }
    s.disconnect();
  }

  emit() { this.dispatchEvent(new Event('change')); }
}
