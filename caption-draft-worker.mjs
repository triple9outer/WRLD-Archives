// Load the recognizer only after the listener requests captions.
const runtime = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
const revision = '79fb389fc764e7c395bd330e9531d9d32ada7049';

self.onmessage = async ({ data: { samples, wordTimestamps } }) => {
  try {
    const { pipeline, env } = await import(runtime + 'transformers.min.js');
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.wasmPaths = runtime;
    const transcribe = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', {
      revision, device: 'wasm', dtype: 'q8'
    });
    self.postMessage({ state: 'transcribing' });
    const result = await transcribe(samples, { return_timestamps: wordTimestamps ? 'word' : true, chunk_length_s: 30, stride_length_s: 5, do_sample: false });
    self.postMessage({ state: 'complete', chunks: result.chunks || [] });
  } catch {
    self.postMessage({ state: 'error', message: 'The speech model could not finish these captions. Check your connection and available memory, then try again.' });
  }
};
