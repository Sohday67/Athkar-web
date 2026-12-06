import * as ort from "../vendor/ort.wasm.min.mjs";
import { Fbank } from "./fbank.js";
import { Resampler } from "./resampler.js";
import { fullModel } from "./model.js";

ort.env.wasm.numThreads = 1; // GitHub Pages has no cross-origin isolation headers.
ort.env.wasm.wasmPaths = new URL("../vendor/", import.meta.url).href;
const fbank = new Fbank();
const frames = [];
let session, manifest, resampler, states, outputs;
let previousId = 0,
  blankFrames = 0,
  quiet = 0,
  ended = false;
let processing = false;

async function initialize(rate) {
  const [weights, spec] = await Promise.all([
    fullModel(),
    fetch(new URL("./manifest.json", import.meta.url)).then((r) => r.json()),
  ]);
  manifest = spec;
  resampler = new Resampler(rate, manifest.sampleRate);
  session = await ort.InferenceSession.create(new Uint8Array(weights), {
    executionProviders: ["wasm"],
  });
  states = {};
  for (const { name, dtype, shape } of manifest.states) {
    const length = shape.reduce((a, b) => a * b, 1);
    const buffer =
      dtype === "int64" ? new BigInt64Array(length) : new Float32Array(length);
    states[name] = new ort.Tensor(dtype, buffer, shape);
  }
  outputs = ["log_probs", ...manifest.states.map(({ name }) => "new_" + name)];
  self.postMessage({ type: "ready" });
}
function decode(scores) {
  const symbols = manifest.tokens,
    stride = symbols.length + 1;
  let text = "";
  for (let offset = 0; offset < scores.length; offset += stride) {
    let best = 0;
    for (let i = 1; i < stride; i++)
      if (scores[offset + i] > scores[offset + best]) best = i;
    if (best && best !== previousId) text += symbols[best - 1];
    blankFrames = best ? 0 : blankFrames + 1;
    if (blankFrames === 6) text += " ";
    previousId = best;
  }
  return text;
}
async function drain() {
  if (processing) return;
  processing = true;
  try {
    while (frames.length >= manifest.window) {
      const input = new Float32Array(manifest.window * 80);
      for (let i = 0; i < manifest.window; i++) input.set(frames[i], i * 80);
      frames.splice(0, manifest.shift);
      const x = new ort.Tensor("float32", input, [1, manifest.window, 80]);
      const result = await session.run({ ...states, x }, outputs);
      x.dispose();
      for (const { name } of manifest.states) {
        states[name].dispose();
        states[name] = result["new_" + name];
      }
      let text = decode(result.log_probs.data);
      result.log_probs.dispose();
      if (
        quiet >= manifest.sampleRate &&
        blankFrames >= 12 &&
        !ended &&
        frames.length < manifest.window
      ) {
        text += "|";
        ended = true;
      }
      if (text) self.postMessage({ type: "phonemes", text });
    }
  } finally {
    processing = false;
  }
}
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") return await initialize(data.rate);
    const samples = resampler.push(data.samples);
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    if (energy < samples.length * (100 / 32768) ** 2) quiet += samples.length;
    else {
      quiet = 0;
      ended = false;
    }
    frames.push(...fbank.push(samples));
    await drain();
  } catch (error) {
    console.error("Tilawa", error);
    self.postMessage({ type: "failed" });
  }
};
