// Runs Whisper on the phone itself: the sound never leaves the device.
import { pipeline, env } from './vendor/transformers.web.min.js';
const here = new URL('./', self.location.href).href;
env.backends.onnx.wasm.wasmPaths = here + 'vendor/';
env.localModelPath = new URL('./models/', self.location.href).pathname;   // a path, not a full address: the library only looks for helper files that way
const MODELS = {
  base: { id: 'whisper-base', local: true, dtype: 'int8' },
  small: { id: 'Xenova/whisper-small', local: false, dtype: 'q8' } };
let asr = null, name = '';
// Whisper sometimes "hears" captions from videos in silence or repeats itself: those are removed.
const JUNK = /(اشتركوا?|لا تنس(ى|وا)|ترجمة|المترجم|نانسي|قنقر|شكرا (لكم )?(على )?(ال)?مشاهدة|موسيقى|تابعونا)[^\s]*/g;
function tidy(t) {
  t = t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(JUNK, ' ');
  const w = t.split(/\s+/).filter(Boolean), o = [];
  for (const x of w) { const n = o.length; if (n >= 2 && o[n - 1] === x && o[n - 2] === x) continue; if (n >= 4 && o[n - 2] === x && o[n - 4] === x && o[n - 1] === o[n - 3]) continue; o.push(x); }
  return o.join(' ');
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      const c = MODELS[m.model]; if (!c) throw new Error('model');
      if (asr && name === m.model) return postMessage({ type: 'ready' });
      env.allowLocalModels = c.local; env.allowRemoteModels = !c.local; env.useBrowserCache = !c.local;
      const files = {};
      asr = await pipeline('automatic-speech-recognition', c.id, { dtype: c.dtype, device: 'wasm', progress_callback: p => {
        if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; let a = 0, b = 0; for (const [x, y] of Object.values(files)) { a += x; b += y; } postMessage({ type: 'progress', loaded: a, total: b }); } } });
      name = m.model;
      const t0 = performance.now(); await asr(new Float32Array(16000), { language: 'arabic', task: 'transcribe', max_new_tokens: 4 });
      postMessage({ type: 'ready', warm: performance.now() - t0, threads: env.backends.onnx.wasm.numThreads, isolated: self.crossOriginIsolated });
    }
    if (m.type === 'run') {
      const dur = m.audio.length / 16000, t0 = performance.now();
      const r = await asr(m.audio, { language: 'arabic', task: 'transcribe', max_new_tokens: Math.min(220, Math.round(dur * 10) + 12) });
      postMessage({ type: 'text', id: m.id, seg: m.seg, final: m.final, text: tidy(r.text || ''), ms: performance.now() - t0, dur });
    }
  } catch (e) { postMessage({ type: 'error', id: m.id, message: String(e && e.message || e) }); }
};
