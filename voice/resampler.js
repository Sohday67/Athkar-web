// From yazinsai/tilawa, MIT. See ../Tilawa-LICENSE.txt.
/** Streaming windowed-sinc resampler, low-passed just under the output Nyquist. */
export class Resampler {
  ratio;
  cutoff;
  history = new Float32Array(0);
  /** Input position of the next output sample, relative to `history[0]`. */
  pos = 0;
  static TAPS = 16;

  constructor(from, to) {
    this.from = from;
    this.to = to;
    this.ratio = from / to;
    this.cutoff = Math.min(1, to / from) * 0.95;
  }

  push(input) {
    if (this.from === this.to) return input;
    const buf = new Float32Array(this.history.length + input.length);
    buf.set(this.history);
    buf.set(input, this.history.length);
    const taps = Math.ceil(Resampler.TAPS / this.cutoff);
    const out = [];
    for (; this.pos + taps < buf.length; this.pos += this.ratio) {
      const c = Math.floor(this.pos);
      let s = 0;
      let norm = 0;
      for (let k = c - taps + 1; k <= c + taps; k++) {
        const x = (k - this.pos) * this.cutoff;
        const w = 0.5 + 0.5 * Math.cos((Math.PI * (k - this.pos)) / (taps + 1));
        const h = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w;
        norm += h;
        if (k >= 0) s += buf[k] * h;
      }
      out.push(s / norm);
    }
    const keep = Math.max(0, Math.floor(this.pos) - taps);
    this.history = buf.slice(keep);
    this.pos -= keep;
    return Float32Array.from(out);
  }

  /** The samples still held back for the filter's right side. */
  flush() {
    const taps = Math.ceil(Resampler.TAPS / this.cutoff);
    return this.from === this.to
      ? new Float32Array(0)
      : this.push(new Float32Array(taps + 1));
  }
}
