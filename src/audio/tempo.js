// Tempo and beat by ear, for a live input with no Clock behind it (a mic, a line in, a USB
// interface). It keeps the last few seconds of onset novelty, finds the period the way the offline
// analysis does (autocorrelation with a tempo prior around 125 BPM), sharpens it on the period's
// multiples, and then finds where in that period the beats fall. It changes its mind about the
// tempo only when it hears the same new tempo twice in a row, and says nothing over silence.
const WINDOW = 400;     // frames of novelty it hears: 8 s at 50 a second
const FIRST = 200;      // frames before it guesses at all
const EVERY = 25;       // frames between tempo estimates
const MIN_BPM = 60, MAX_BPM = 200;
const PRIOR = 125, PRIOR_WIDTH = 0.9; // octaves
const SAME = 0.03;      // relative difference still called the same tempo
const SETTLE = 0.3;     // how far a fresh estimate of the same tempo moves it
const PHASE_BEATS = 8;  // beats back that place the grid, the latest counting most
const PHASE_DECAY = 0.85;
const QUIET = 1e-4;     // mean novelty below which it holds what it has
const FIT = 16;         // beats a line is fitted through, for a tempo finer than a frame
const MIN_FIT = 8;
const STEADY = 0.12;    // how far a gap between beats may stray from the tempo and still count

export class Tempo {
  constructor(frameRate = 50) {
    this.fr = frameRate;
    this.ring = new Float32Array(WINDOW);
    this.n = 0;
    this.period = null;   // frames per beat, once it has heard one
    this.pending = null;  // a different tempo heard once, waiting for a second opinion
    this.beats = [];      // the frames the latest beats fell on, to the fraction
    this.fitted = false;
    this.minLag = Math.floor((frameRate * 60) / MAX_BPM);
    this.maxLag = Math.ceil((frameRate * 60) / MIN_BPM);
    this.window = new Float32Array(WINDOW);
    this.local = new Float32Array(WINDOW);
    this.smooth = new Float32Array(WINDOW);
  }

  get bpm() { return this.period ? (60 * this.fr) / this.period : null; }

  // One frame of novelty. Returns { bpm, phase } once it has a tempo: phase is how far (0..1) the
  // newest frame is past the latest beat.
  hear(x) {
    this.ring[this.n % WINDOW] = x;
    this.n++;
    if (this.n < FIRST) return null;
    this.unroll();
    if (this.n % EVERY === 0 || !this.period) this.estimate();
    if (!this.period) return null;
    const phase = this.place();
    this.fit(this.n - 1 - phase * this.period);
    return { bpm: this.bpm, phase };
  }

  // Where it places each beat is good to a fraction of a frame, and a line through the last few
  // beats gives the tempo far more finely than any one lag can (as fitBpm does offline).
  fit(beat) {
    const { beats, period: p } = this;
    if (beats.length && beat - beats[beats.length - 1] < p / 2) beats[beats.length - 1] = beat;
    else beats.push(beat);
    if (beats.length > FIT) beats.shift();
    this.fitted = false;
    let from = beats.length - 1;
    while (from > 0 && Math.abs((beats[from] - beats[from - 1]) / p - 1) < STEADY) from--;
    const n = beats.length - from;
    if (n < MIN_FIT) return;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { const y = beats[from + i]; sx += i; sy += y; sxx += i * i; sxy += i * y; }
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    if (Math.abs(slope / p - 1) < SAME) { this.period = slope; this.fitted = true; }
  }

  // the window oldest first, less its local mean (so a loud passage doesn't look like a beat)
  unroll() {
    const len = Math.min(this.n, WINDOW), out = this.window, start = this.n - len, r = Math.round(this.fr / 2);
    for (let i = 0; i < len; i++) out[i] = this.ring[(start + i) % WINDOW];
    const pre = new Float64Array(len + 1);
    for (let i = 0; i < len; i++) pre[i + 1] = pre[i] + out[i];
    this.mean = pre[len] / len;
    for (let i = 0; i < len; i++) {
      const a = Math.max(0, i - r), b = Math.min(len, i + r + 1);
      this.local[i] = Math.max(0, out[i] - (pre[b] - pre[a]) / (b - a));
    }
    // lightly smoothed for placing the beats, so an onset a frame early or late still counts
    const sm = this.smooth;
    for (let i = 0; i < len; i++) sm[i] = 0.25 * (this.local[i - 1] ?? 0) + 0.5 * this.local[i] + 0.25 * (i + 1 < len ? this.local[i + 1] : 0);
    this.len = len;
  }

  estimate() {
    if (this.mean < QUIET) return;
    const { smooth: env, len, minLag, maxLag } = this;
    const top = Math.min(len - 1, 4 * maxLag + 2);
    const ac = new Float64Array(top + 1);
    for (let L = minLag; L <= top; L++) {
      let s = 0;
      for (let t = 0; t + L < len; t++) s += env[t] * env[t + L];
      ac[L] = s / (len - L);
    }
    const at = (x) => { const i = Math.floor(x), f = x - i; return i + 1 > top ? 0 : ac[i] * (1 - f) + ac[i + 1] * f; };
    const prior = (L) => Math.exp(-0.5 * (Math.log2((60 * this.fr) / L / PRIOR) / PRIOR_WIDTH) ** 2);
    // in quarter frames: at 50 frames a second most tempos fall between two whole lags
    let best = minLag, bestScore = -Infinity;
    for (let L = minLag; L <= maxLag; L += 0.25) {
      const score = prior(L) * (at(L) + 0.5 * at(2 * L));
      if (score > bestScore) { bestScore = score; best = L; }
    }
    if (!(bestScore > 0)) return;
    // a frame is 20 ms, far too coarse for a tempo: the beats four periods on pin it down
    let p = best, comb = -Infinity;
    for (let q = best - 0.6; q <= best + 0.6; q += 0.02) {
      let s = 0;
      for (let k = 1; k <= 4 && k * q < top; k++) s += at(k * q);
      if (s > comb) { comb = s; p = q; }
    }
    this.decide(p);
  }

  decide(p) {
    const same = (a, b) => Math.abs(a / b - 1) < SAME;
    if (!this.period) { this.period = p; return; }
    if (same(p, this.period)) { if (!this.fitted) this.period += (p - this.period) * SETTLE; this.pending = null; return; }
    if (this.pending && same(p, this.pending)) { this.period = p; this.pending = null; this.beats = []; this.fitted = false; return; }
    this.pending = p;
  }

  // where the beats fall: the offset back from now that lines up best with the last few beats
  place() {
    const { smooth, len, period: p } = this;
    const sample = (x) => {
      const i = Math.floor(x), f = x - i;
      return i < 0 || i + 1 >= len ? 0 : smooth[i] * (1 - f) + smooth[i + 1] * f;
    };
    const scores = [];
    let best = 0, bestScore = -Infinity;
    const steps = Math.ceil(p);
    for (let s = 0; s < steps; s++) {
      let score = 0, w = 1;
      for (let k = 0; k < PHASE_BEATS; k++, w *= PHASE_DECAY) score += w * sample(len - 1 - s - k * p);
      scores.push(score);
      if (score > bestScore) { bestScore = score; best = s; }
    }
    // parabolic refinement between frames, wrapping round the period
    const a = scores[(best - 1 + steps) % steps], b = scores[best], c = scores[(best + 1) % steps];
    const d = a - 2 * b + c;
    const back = best + (d !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0);
    return (((back / p) % 1) + 1) % 1;
  }
}
