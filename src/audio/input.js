// Live sound in: a mic, a line in, a USB interface. It goes through the same live analysis as
// Soundwerk, but there is no Clock behind it, so the tempo and the beat are found by ear. The sound
// is not played back (a mic next to the speakers would howl); it goes to ● REC instead.
import { FFT_SIZE } from './analysis.js';
import { HEAD, LiveAnalysis } from './live.js';

const DEVICE_KEY = 'patchwerk.input';

export class AudioInput extends EventTarget {
  constructor(ctx, recordTo) {
    super();
    this.ctx = ctx;
    this.recordTo = recordTo;
    this.analysis = null;
    this.stream = null;
    this.node = null;
    this.source = null;
    this.level = 0;
    this.deviceId = localStorage.getItem(DEVICE_KEY) || '';
  }

  get on() { return !!this.stream; }

  get label() { return this.stream?.getAudioTracks()[0]?.label || 'Audio input'; }

  static get supported() { return !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined'; }

  // The inputs there are. Their names show only once the browser has been allowed to listen.
  async devices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }));
  }

  async start(deviceId = this.deviceId) {
    this.stop();
    // music, not a call: the browser's voice processing would pump and cut it
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } };
    if (deviceId) audio.deviceId = { exact: deviceId };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio }); } catch (err) {
      if (!deviceId || err.name !== 'OverconstrainedError') throw err;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: undefined } }); // that device has gone
    }
    if (!this.loaded) {
      await this.ctx.audioWorklet.addModule(new URL('./input-worklet.js', import.meta.url));
      this.loaded = true;
    }
    await this.ctx.resume();
    this.stream = stream;
    this.deviceId = stream.getAudioTracks()[0]?.getSettings().deviceId ?? deviceId;
    if (this.deviceId) localStorage.setItem(DEVICE_KEY, this.deviceId);
    this.analysis = new LiveAnalysis();
    const header = Float32Array.from([this.ctx.sampleRate, 0, 0, 1, 0, 0, 0, 0]); // no Clock, nothing counted
    this.source = this.ctx.createMediaStreamSource(stream);
    this.node = new AudioWorkletNode(this.ctx, 'patchwerk-input', { numberOfInputs: 1, numberOfOutputs: 0 });
    this.node.port.onmessage = (e) => {
      const frame = new Float32Array(HEAD + FFT_SIZE);
      frame.set(header);
      frame.set(e.data.samples, HEAD);
      this.level = e.data.rms;
      if (this.analysis.push(frame)) this.dispatchEvent(new Event('change'));
    };
    this.source.connect(this.node);
    this.source.connect(this.recordTo);
    stream.getAudioTracks()[0]?.addEventListener('ended', () => { this.stop(); this.dispatchEvent(new Event('ended')); });
    this.dispatchEvent(new Event('change'));
  }

  stop() {
    if (!this.stream) return;
    this.node.port.onmessage = null;
    this.source.disconnect();
    this.node.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    this.stream = this.node = this.source = null;
  }
}
