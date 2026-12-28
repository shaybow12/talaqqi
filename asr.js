// The AI listener: records the microphone, cuts the speech at the pauses and has Whisper, on the phone, write down each piece.
const AI = (() => {
  const RATE = 16000, FR = 320;                       // 20 ms frames at 16 kHz
  const SIZE = { base: 80, small: 250 };
  let worker = null, loaded = '', loading = null, ctx = null, stream = null, src = null, node = null, on = false, cb = {};
  let pre = [], seg = [], segE = [], speaking = false, quiet = 0, onset = 0, noise = .004, segNo = 0, lastInt = 0;
  let sess = 0, busy = null, queue = [], avgMs = 1500, done = null, carry = new Float32Array(0), pos = 0, ratio = 3;
  const ok = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.Worker && window.WebAssembly && (window.AudioContext || window.webkitAudioContext));

  function spawn() {
    if (worker) return worker;
    worker = new Worker('asr-worker.js', { type: 'module' });
    worker.onmessage = ({ data: m }) => {
      if (m.type === 'progress') cb.progress && cb.progress(m.loaded, m.total);
      else if (m.type === 'ready') { loaded = loading.model; const r = loading.res; loading = null; r(m); }
      else if (m.type === 'error') { if (loading) { const j = loading.rej; loading = null; j(new Error(m.message)); } else { busy = null; pump(); } }
      else if (m.type === 'text') {
        const job = busy; busy = null; avgMs = avgMs * .7 + m.ms * .3;
        if (job && job.sess === sess) {   // words from an earlier session are dropped
          if (m.final) cb.text && cb.text(m.text, true);
          else if (m.seg === segNo && speaking && !job.stale) cb.text && cb.text(m.text, false);
        }
        pump(); idle();
      }
    };
    worker.onerror = e => { if (loading) { const j = loading.rej; loading = null; j(new Error(e.message || 'worker')); } };
    return worker;
  }
  function load(model, onProgress) {
    if (loaded === model && !loading) return Promise.resolve();
    cb.progress = onProgress; spawn();
    return new Promise((res, rej) => { loading = { model, res, rej }; worker.postMessage({ type: 'load', model }); });
  }
  function pump() {
    if (busy || !queue.length || !worker) return;
    busy = queue.shift(); worker.postMessage({ type: 'run', id: busy.id, seg: busy.seg, final: busy.final, audio: busy.audio }, [busy.audio.buffer]);
  }
  function idle() { if (done && !busy && !queue.length) { const d = done; done = null; d(); } }
  const join = (fr, n = fr.length) => { const a = new Float32Array(n * FR); for (let i = 0; i < n; i++) a.set(fr[i], i * FR); return a; };
  const rms = f => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / f.length); };
  function finalize(n) {
    if (n * FR >= RATE * .5) { queue.forEach(j => { if (!j.final) j.stale = true; }); queue = queue.filter(j => j.final); if (busy && !busy.final) busy.stale = true; queue.push({ id: Math.random(), sess, seg: segNo, final: true, audio: join(seg, n) }); }
    seg = seg.slice(n); segE = segE.slice(n); segNo++; lastInt = 0; pump();
  }
  // One 20 ms frame of sound: is someone speaking, and where does a piece end?
  function frame(f) {
    const e = rms(f), voiced = e > Math.max(.006, noise * 3);
    if (!speaking) {
      pre.push(f); if (pre.length > 15) pre.shift();
      if (voiced) { if (++onset >= 3) { speaking = true; seg = pre; segE = pre.map(rms); pre = []; quiet = 0; cb.voice && cb.voice(true); } }
      else { onset = 0; noise = Math.min(.05, Math.max(.0008, noise * .97 + e * .03)); }
      return;
    }
    seg.push(f); segE.push(e); quiet = voiced ? 0 : quiet + 1;
    const n = seg.length;
    // A piece ends at a pause of 0.6 s once it holds 2.5 s of speech (about a verse), or at any pause of 1.2 s.
    if ((quiet >= 30 && (n - quiet) >= 125) || quiet >= 60) { finalize(n - quiet + 8); speaking = false; seg = []; segE = []; pre = []; onset = 0; cb.voice && cb.voice(false); return; }
    if (n >= 700) {                                   // 14 s without a pause: cut at the quietest moment of the last 6 s
      let best = 400, bv = 1e9; for (let i = 400; i < 690; i++) { let s = 0; for (let k = 0; k < 8; k++) s += segE[i + k]; if (s < bv) { bv = s; best = i + 4; } }
      finalize(best); return;
    }
    // While speaking: a live guess, when the phone is quick enough to make one without falling behind.
    if (!busy && !queue.length && avgMs < 1100 && n >= 60 && (n - lastInt) * 20 >= Math.max(1200, avgMs * 1.6)) {
      lastInt = n; busy = { id: Math.random(), sess, seg: segNo, final: false, audio: join(seg) };
      worker.postMessage({ type: 'run', id: busy.id, seg: busy.seg, final: false, audio: busy.audio }, [busy.audio.buffer]);
    }
  }
  // The microphone gives 44.1 or 48 kHz: average down to 16 kHz.
  let acc = new Float32Array(FR), accN = 0, fsum = 0, fcnt = 0, frac = 0;
  function feed(x) {
    for (let i = 0; i < x.length; i++) {
      fsum += x[i]; fcnt++; frac += 1;
      if (frac >= ratio) { frac -= ratio; acc[accN++] = fsum / fcnt; fsum = 0; fcnt = 0; if (accN === FR) { frame(acc); acc = new Float32Array(FR); accN = 0; } }
    }
  }
  async function start(handlers) {
    sess++; cb = { ...cb, ...handlers };
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); if (ctx.state === 'suspended') await ctx.resume();
    ratio = ctx.sampleRate / RATE; src = ctx.createMediaStreamSource(stream);
    pre = []; seg = []; segE = []; speaking = false; quiet = 0; onset = 0; noise = .004; lastInt = 0; frac = 0; fsum = 0; fcnt = 0; accN = 0;
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      await ctx.audioWorklet.addModule('mic-worklet.js'); node = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); node.port.onmessage = e => on && feed(e.data);
    } else { node = ctx.createScriptProcessor(4096, 1, 1); node.onaudioprocess = e => on && feed(e.inputBuffer.getChannelData(0)); }
    src.connect(node); node.connect(ctx.destination); on = true;
  }
  // Stop the microphone; the pieces already heard are still written down. Resolves when all is done.
  function stop() {
    if (on && speaking && seg.length > 30) finalize(seg.length);
    on = false; speaking = false; seg = []; pre = [];
    try { src && src.disconnect(); node && node.disconnect(); } catch (e) {}
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { ctx && ctx.close(); } catch (e) {}
    src = node = stream = ctx = null; if (busy && !busy.final) busy.stale = true;
    return new Promise(r => { done = r; idle(); setTimeout(() => { if (done === r) { done = null; r(); } }, 20000); });
  }
  const pending = () => queue.length + (busy && busy.final ? 1 : 0);
  return { ok, load, start, stop, pending, SIZE, get loaded() { return loaded; }, get on() { return on; } };
})();
