// Runs Whisper on the phone itself: the sound never leaves the device.
import { pipeline, env } from './vendor/transformers.web.min.js';
const here = new URL('./', self.location.href).href;
env.backends.onnx.wasm.wasmPaths = here + 'vendor/';
// With cross-origin isolation the phone's cores can share the work.
const cores = navigator.hardwareConcurrency || 4;
if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = cores >= 6 ? 4 : cores >= 4 ? 2 : 1;
env.localModelPath = new URL('./models/', self.location.href).pathname;   // a path, not a full address: the library only looks for helper files that way
env.allowLocalModels = true; env.allowRemoteModels = false; env.useBrowserCache = false;   // the service worker keeps the files
let asr = null;
// Whisper sometimes "hears" captions from videos in silence or repeats itself: those are removed.
const JUNK = /(اشتركوا?|لا تنس(ى|وا)|ترجمة|المترجم|نانسي|قنقر|شكرا (لكم )?(على )?(ال)?مشاهدة|موسيقى|تابعونا)[^\s]*/g;
function tidy(t) {
  t = t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(JUNK, ' ');
  const w = t.split(/\s+/).filter(Boolean), o = [];
  for (const x of w) { const n = o.length; if (n >= 2 && o[n - 1] === x && o[n - 2] === x) continue; if (n >= 4 && o[n - 2] === x && o[n - 4] === x && o[n - 1] === o[n - 3]) continue; o.push(x); }
  return o.join(' ');
}
// Whisper normally always encodes 30 seconds. This model's encoder takes only the sound there is, plus half a second:
// that makes each pass several times faster, which is what lets the words come while you recite.
async function hear(audio, maxTokens) {
  const { input_features: f } = await asr.processor(audio);
  const full = f.dims[2]; let n = Math.min(full, Math.ceil(audio.length / 160) + 50); n += n % 2;
  const d = new Float32Array(80 * n); for (let r = 0; r < 80; r++) d.set(f.data.subarray(r * full, r * full + n), r * n);
  const ids = await asr.model.generate({ inputs: new f.constructor('float32', d, [1, 80, n]), language: 'ar', task: 'transcribe', max_new_tokens: maxTokens });
  return asr.tokenizer.batch_decode(ids, { skip_special_tokens: true })[0] || '';
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      if (asr) return postMessage({ type: 'ready' });
      const files = {};
      asr = await pipeline('automatic-speech-recognition', 'whisper-base-live', { dtype: 'int8', device: 'wasm', progress_callback: p => {
        if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; let a = 0, b = 0; for (const [x, y] of Object.values(files)) { a += x; b += y; } postMessage({ type: 'progress', loaded: a, total: b }); } } });
      const t0 = performance.now(); await hear(new Float32Array(16000), 4);
      postMessage({ type: 'ready', warm: performance.now() - t0, threads: env.backends.onnx.wasm.numThreads, isolated: self.crossOriginIsolated });
    }
    if (m.type === 'run') {
      const dur = m.audio.length / 16000, t0 = performance.now();
      const text = await hear(m.audio, Math.min(220, Math.round(dur * 10) + 12));
      postMessage({ type: 'text', id: m.id, seg: m.seg, final: m.final, text: tidy(text), ms: performance.now() - t0, dur });
    }
  } catch (e) { postMessage({ type: 'error', id: m.id, message: String(e && e.message || e) }); }
};
