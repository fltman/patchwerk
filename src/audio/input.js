// Live sound in: a mic, a line in, a USB interface (any of its channels), the sound of another tab
// or the whole screen, or only a MIDI clock. It goes through the same live analysis as Soundwerk.
// A MIDI clock, when one is coming in, gives the tempo and the beat; with none they are found by
// ear. The sound is not played back (a mic next to the speakers would howl); it goes to ● REC.
import { FFT_SIZE } from './analysis.js';
import { HEAD, LiveAnalysis } from './live.js';

const DEVICE_KEY = 'patchwerk.input';
const CHANNELS_KEY = 'patchwerk.input.channels';
const GAIN_KEY = 'patchwerk.input.gain';
export const SCREEN = 'screen:';   // the sound of a tab, a window or the whole screen
export const CLOCK = 'clock:';     // no sound: a MIDI clock alone drives the beat
const FRAME_MS = 20;
// music, not a call: the browser's voice processing would pump and cut it
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

const store = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// all of them mixed, then "Ch 1", "Ch 2", "Ch 1+2", … for an input with `count` channels
export function channelChoices(count) {
  const out = [{ value: '', label: count > 1 ? `Ch 1–${count}` : 'Mono' }];
  if (count < 2) return out;
  for (let c = 0; c < count; c += 2) {
    out.push({ value: `${c}`, label: `Ch ${c + 1}` });
    if (c + 1 < count) out.push({ value: `${c + 1}`, label: `Ch ${c + 2}` }, { value: `${c},${c + 1}`, label: `Ch ${c + 1}+${c + 2}` });
  }
  return out;
}

export class AudioInput extends EventTarget {
  constructor(ctx, recordTo) {
    super();
    this.ctx = ctx;
    this.recordTo = recordTo;
    this.analysis = null;
    this.stream = null;
    this.node = null;
    this.source = null;
    this.gainNode = null;
    this.timer = null;
    this.level = 0;
    this.clock = () => null;   // where a MIDI clock is, if one is coming in (set by main.js)
    this.deviceId = store.get(DEVICE_KEY, '');
    this.channelsBy = JSON.parse(store.get(CHANNELS_KEY, '{}'));
    this.gainDb = Number(store.get(GAIN_KEY, '0')) || 0;
    this.channelCount = 0;     // what the open input has
    this.channelMax = 0;       // what it could have
  }

  get on() { return !!this.stream || !!this.timer; }

  get kind() { return this.deviceId === SCREEN ? 'screen' : this.deviceId === CLOCK ? 'clock' : 'device'; }

  get label() {
    if (this.kind === 'clock') return 'MIDI clock';
    if (this.kind === 'screen') return `Sound of ${this.stream?.getAudioTracks()[0]?.label || 'the screen'}`;
    return this.stream?.getAudioTracks()[0]?.label || 'Audio input';
  }

  get channels() { return this.channelsBy[this.deviceId] ?? ''; }

  static get supported() { return !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined'; }

  static get screenSupported() { return !!navigator.mediaDevices?.getDisplayMedia; }

  // The inputs there are. Their names show only once the browser has been allowed to listen.
  async devices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }));
  }

  async start(deviceId = this.deviceId) {
    this.stop();
    let stream = null;
    if (deviceId === SCREEN) stream = await this.openScreen();
    else if (deviceId !== CLOCK) stream = await this.openDevice(deviceId);
    if (!this.loaded) {
      await this.ctx.audioWorklet.addModule(new URL('./input-worklet.js', import.meta.url));
      this.loaded = true;
    }
    await this.ctx.resume();
    this.analysis = new LiveAnalysis();
    if (stream) {
      const track = stream.getAudioTracks()[0];
      this.stream = stream;
      this.deviceId = deviceId === SCREEN ? SCREEN : track?.getSettings().deviceId ?? deviceId;
      this.channelCount = track?.getSettings().channelCount ?? 2;
      this.channelMax = Math.max(this.channelCount, track?.getCapabilities?.().channelCount?.max ?? 0);
      this.source = this.ctx.createMediaStreamSource(stream);
      this.gainNode = this.ctx.createGain();
      this.gainNode.channelCountMode = 'max';
      this.node = new AudioWorkletNode(this.ctx, 'patchwerk-input', { numberOfInputs: 1, numberOfOutputs: 0, channelCountMode: 'max' });
      this.node.port.onmessage = (e) => this.frame(e.data.samples, e.data.rms);
      this.setChannels(this.channels, false);
      this.setGain(this.gainDb);
      this.source.connect(this.gainNode);
      this.gainNode.connect(this.node);
      this.gainNode.connect(this.recordTo);
      track?.addEventListener('ended', () => { this.stop(); this.dispatchEvent(new Event('ended')); });
    } else {
      // only a clock: silent frames at the same pace, so the beat and the bar still move
      this.deviceId = CLOCK;
      this.channelCount = this.channelMax = 0;
      const silence = new Float32Array(FFT_SIZE);
      this.timer = setInterval(() => this.frame(silence, 0), FRAME_MS);
    }
    store.set(DEVICE_KEY, this.deviceId);
    this.dispatchEvent(new Event('change'));
  }

  async openDevice(deviceId) {
    const want = Math.max(2, ...(this.channelsBy[deviceId] ?? '').split(',').filter(Boolean).map((c) => Number(c) + 1));
    const audio = { ...RAW, channelCount: { ideal: want } };
    if (deviceId) audio.deviceId = { exact: deviceId };
    try { return await navigator.mediaDevices.getUserMedia({ audio }); } catch (err) {
      if (!deviceId || err.name !== 'OverconstrainedError') throw err;
      return navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: undefined } }); // that device has gone
    }
  }

  // Chrome asks which tab, window or screen; the sound comes along when "Share audio" is ticked.
  // Only the sound is kept.
  async openScreen() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true, audio: { ...RAW, suppressLocalAudioPlayback: false },
      systemAudio: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'include', monitorTypeSurfaces: 'include',
    });
    stream.getVideoTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
    if (!stream.getAudioTracks().length) {
      const err = new Error('No sound came with it: share a tab or the screen and tick "Share audio"');
      err.name = 'NoAudioError';
      throw err;
    }
    return stream;
  }

  frame(samples, rms) {
    const frame = new Float32Array(HEAD + FFT_SIZE);
    const c = this.clock();
    // with a MIDI clock: its position and tempo, like Soundwerk's Clock; without: 0, found by ear
    frame.set([this.ctx.sampleRate, c ? c.position : 0, c ? c.bpm : 0, 1, 0, 0, 0, 0]);
    frame.set(samples, HEAD);
    this.level = rms;
    if (this.analysis.push(frame)) this.dispatchEvent(new Event('change'));
  }

  // which channels are listened to: '' for all of them mixed, or '2' / '2,3' (counted from 0)
  async setChannels(value, remember = true) {
    if (remember) {
      this.channelsBy[this.deviceId] = value;
      store.set(CHANNELS_KEY, JSON.stringify(this.channelsBy));
    }
    const list = value.split(',').filter(Boolean).map(Number);
    if (list.some((c) => c >= this.channelCount) && this.kind === 'device' && remember) return this.start(this.deviceId); // open more of them
    this.node?.port.postMessage({ channels: list });
  }

  setGain(db) {
    this.gainDb = db;
    store.set(GAIN_KEY, String(db));
    if (this.gainNode) this.gainNode.gain.value = 10 ** (db / 20);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    if (!this.stream) return;
    this.node.port.onmessage = null;
    this.source.disconnect();
    this.gainNode.disconnect();
    this.node.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    this.stream = this.node = this.source = this.gainNode = null;
  }
}
