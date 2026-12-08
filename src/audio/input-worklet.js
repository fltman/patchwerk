// Runs on the audio thread: mixes the input to mono, keeps the last window of it, and every 20 ms
// sends that window to the page with a noise gate applied, so a quiet room reads as silence and
// not as music turned all the way up.
const WINDOW = 2048;
const FRAME_RATE = 50;

class InputTap extends AudioWorkletProcessor {
  constructor({ processorOptions = {} } = {}) {
    super();
    this.ring = new Float32Array(WINDOW);
    this.at = 0;
    this.hop = Math.round(sampleRate / FRAME_RATE);
    this.due = this.hop;
    this.gate = processorOptions.gate ?? 0.003;  // RMS that opens it, about -50 dBFS
    this.open = false;
    this.hold = 0;                               // frames it stays open after the sound drops
    this.port.onmessage = (e) => { if ('gate' in e.data) this.gate = e.data.gate; };
  }

  process(inputs) {
    const chans = inputs[0];
    const n = chans[0]?.length ?? 128;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (const c of chans) s += c[i];
      this.ring[this.at] = chans.length ? s / chans.length : 0;
      this.at = (this.at + 1) % WINDOW;
    }
    this.due -= n;
    if (this.due <= 0) {
      this.due += this.hop;
      const out = new Float32Array(WINDOW);
      out.set(this.ring.subarray(this.at));
      out.set(this.ring.subarray(0, this.at), WINDOW - this.at);
      let sq = 0;
      for (let i = WINDOW - this.hop; i < WINDOW; i++) sq += out[i] * out[i];
      const rms = Math.sqrt(sq / this.hop);
      if (rms >= this.gate) { this.open = true; this.hold = 15; }
      else if (rms < this.gate / 2 && --this.hold <= 0) this.open = false;
      if (!this.open) out.fill(0);
      this.port.postMessage({ samples: out, rms }, [out.buffer]);
    }
    return true;
  }
}

registerProcessor('patchwerk-input', InputTap);
