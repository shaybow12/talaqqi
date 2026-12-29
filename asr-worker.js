// Runs Whisper on the phone itself: the sound never leaves the device.
import { pipeline, env } from './vendor/transformers.web.min.js';
const here = new URL('./', self.location.href).href;
env.backends.onnx.wasm.wasmPaths = here + 'vendor/';
// With cross-origin isolation the phone's cores can share the work.
const cores = navigator.hardwareConcurrency || 4;
if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = cores >= 3 ? Math.min(4, cores - 1) : 1;
env.localModelPath = new URL('./models/', self.location.href).pathname;   // a path, not a full address: the library only looks for helper files that way
env.allowLocalModels = true; env.allowRemoteModels = false; env.useBrowserCache = false;   // the service worker keeps the files
let asr = null;
// Whisper sometimes "hears" captions from videos in silence or repeats itself: those are removed.
const JUNK = /(اشتركوا?|لا تنس(ى|وا)|ترجمة|المترجم|نانسي|قنقر|شكرا (لكم )?(على )?(ال)?مشاهدة|موسيقى|تابعونا)[^\s]*/g;
function tidy(t) {
  t = t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(JUNK, ' ');
  const w = t.split(/\s+/).filter(Boolean), o = [];
  for (const x of w) { const n = o.length; if (n >= 2 && o[n - 1] === x && o[n - 2] === x) continue; if (n >= 4 && o[n - 2] === x && o[n - 4] === x && o[n - 1] === o[n - 3]) continue; o.push(x); }
  // A phrase of three or more words said twice in a row is Whisper looping: keep it once.
  for (let L = Math.floor(o.length / 2); L >= 3; L--) for (let i = 0; i + 2 * L <= o.length; i++) {
    let same = true; for (let k = 0; k < L && same; k++) same = o[i + k] === o[i + L + k];
    if (same) { o.splice(i + L, L); i--; }
  }
  return o.join(' ');
}
// Whisper normally always encodes 30 seconds. This model's encoder takes only the sound there is, plus half a second:
// that makes each pass several times faster, which is what lets the words come while you recite.
// The sound features are worked out only for the sound there is, not for 30 seconds.
// While you recite, each pass hears the piece again from its start. The words that the last two passes agree on
// are given to the next pass as its beginning, so it only has to write the new words: that is much quicker.
let init = null, memo = { key: null, a: null, b: null };
const isStart = id => (asr.tokenizer.decode([id]) || '').startsWith(' ');
function agreed(dur) {
  const { a, b } = memo; if (!a || !b) return [];
  let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++;
  k = Math.max(0, k - 1); while (k > 0 && !isStart(a[k])) k--;          // never end in the middle of a word, and leave the last word open
  const fix = a.slice(0, k); if (!fix.length) return fix;
  const w = asr.tokenizer.decode(fix).split(/\s+/).filter(Boolean), seen = new Set();
  if (w.length > dur * 2.6 + 1) return [];                               // more words than the sound can hold: something went wrong, start afresh
  for (let i = 1; i < w.length; i++) { const g = w[i - 1] + ' ' + w[i]; if (seen.has(g)) return []; seen.add(g); }   // repeats: start afresh
  return fix;
}
async function hear(audio, maxTokens, key, final) {
  let n = Math.min(3000, Math.ceil(audio.length / 160) + 30); n += n % 2;
  const { input_features: f } = await asr.processor.feature_extractor(audio, { max_length: n * 160 });
  if (!init) init = asr.model._retrieve_init_tokens(asr.model._prepare_generation_config(null, { language: 'ar', task: 'transcribe' })).map(Number);
  if (memo.key !== key) memo = { key, a: null, b: null };
  const fix = key && !final ? agreed(audio.length / 16000) : [];        // the last pass of a piece hears it all afresh: that is the most accurate
  const ids = await asr.model.generate({ inputs: f, decoder_input_ids: [...init, ...fix], max_new_tokens: Math.max(6, maxTokens - fix.length) });
  const out = Array.from(ids.data, Number).slice(init.length).filter(x => x < 50257);
  if (key) { memo.b = memo.a; memo.a = out; }
  return out.length ? asr.tokenizer.decode(out, { skip_special_tokens: true }) : '';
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
      const text = await hear(m.audio, Math.min(220, Math.round(dur * 10) + 12), m.key, m.final);
      postMessage({ type: 'text', id: m.id, seg: m.seg, final: m.final, text: tidy(text), ms: performance.now() - t0, dur });
    }
  } catch (e) { postMessage({ type: 'error', id: m.id, message: String(e && e.message || e) }); }
};
