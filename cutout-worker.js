// Finds the garment in a 320x320 picture (U-2-Net small, Apache-2.0) off the main thread.
let session;
onmessage = async ({ data }) => {
  try {
    if (data.base) {
      importScripts(data.base + 'ort.wasm.min.js');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = { mjs: data.base + 'ort-wasm-simd-threaded.mjs', wasm: data.base + 'ort-wasm-simd-threaded.wasm' };
      session = await ort.InferenceSession.create(data.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      postMessage({ ready: true });
      return;
    }
    const input = new ort.Tensor('float32', data.pixels, [1, 3, 320, 320]);
    const out = await session.run({ [session.inputNames[0]]: input });
    const mask = Float32Array.from(out[session.outputNames[0]].data);
    postMessage({ id: data.id, mask }, [mask.buffer]);
  } catch (e) {
    postMessage({ id: data.id, error: String(e?.message || e) });
  }
};
