// Batch microphone frames without sending any microphone audio over the network.
class Capture extends AudioWorkletProcessor {
  buffer = new Float32Array(Math.round(sampleRate * 0.02));
  used = 0;
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.buffer[this.used++] = sample;
      if (this.used === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(this.used);
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor("athkar-capture", Capture);
