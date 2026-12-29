// The AI listener: records the microphone, cuts the speech at the pauses and has Whisper, on the phone, write down each piece.
const AI = (() => {
  const RATE = 16000, FR = 320;                       // 20 ms frames at 16 kHz
  const SIZE = { base: 80 };
  let worker = null, loaded = '', loading = null, ctx = null, stream = null, src = null, node = null, on = false, cb = {};
  let pre = [], seg = [], segE = [], speaking = false, quiet = 0, onset = 0, noise = .004, segNo = 0, lastInt = 0, lastLive = null;
  const stats = { live: 0, final: 0, reused: 0, ms: 0, threads: 0, isolated: false };
  let sess = 0, busy = null, queue = [], avgMs = 1500, done = null, carry = new Float32Array(0), pos = 0, ratio = 3;
  const ok = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.Worker && window.WebAssembly && (window.AudioContext || window.webkitAudioContext));

  function spawn() {
    if (worker) return worker;
    worker = new Worker('asr-worker.js', { type: 'module' });
    worker.onmessage = ({ data: m }) => {
      if (m.type === 'progress') cb.progress && cb.progress(m.loaded, m.total);
      else if (m.type === 'ready') { stats.threads = m.threads; stats.isolated = m.isolated; loaded = loading.model; const r = loading.res; loading = null; r(m); }
      else if (m.type === 'error') { if (loading) { const j = loading.rej; loading = null; j(new Error(m.message)); } else { busy = null; pump(); } }
      else if (m.type === 'text') {
        const job = busy; busy = null; avgMs = avgMs * .7 + m.ms * .3; stats.ms = Math.round(avgMs); if (m.final) stats.final++;
        if (job && job.sess === sess) {   // words from an earlier session are dropped
          if (m.final || job.promote) cb.text && cb.text(m.text, true);
          else if (m.seg === segNo && speaking && !job.stale) { cb.text && cb.text(m.text, false); lastLive = { seg: m.seg, upto: job.upto, text: m.text }; }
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
    busy = queue.shift(); worker.postMessage({ type: 'run', id: busy.id, seg: busy.seg, key: busy.sess + '/' + busy.seg, final: busy.final, audio: busy.audio }, [busy.audio.buffer]);
  }
  function idle() { if (done && !busy && !queue.length) { const d = done; done = null; d(); } }
  const join = (fr, n = fr.length) => { const a = new Float32Array(n * FR); for (let i = 0; i < n; i++) a.set(fr[i], i * FR); return a; };
  const rms = f => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / f.length); };
  // A piece is done. If a live pass already heard all of its speech, that text is used at once instead of a new pass.
  function finalize(n, speechEnd = n) {
    if (n * FR >= RATE * .5) {
      queue = queue.filter(j => j.final);
      if (busy && !busy.final && busy.seg === segNo && busy.upto >= speechEnd - 5) busy.promote = true;
      else if (lastLive && lastLive.seg === segNo && lastLive.upto >= speechEnd - 5) { stats.reused++; cb.text && cb.text(lastLive.text, true); if (busy && !busy.final) busy.stale = true; }
      else { if (busy && !busy.final) busy.stale = true; queue.push({ id: Math.random(), sess, seg: segNo, final: true, audio: join(seg, n) }); }
    }
    seg = seg.slice(n); segE = segE.slice(n); segNo++; lastInt = 0; lastLive = null; pump();
  }
  // One 20 ms frame of sound: is someone speaking, and where does a piece end?
  function frame(f) {
    const e = rms(f);
    noise = e < noise ? noise * .7 + e * .3 : Math.min(.05, noise * 1.002 + 1e-6);   // follows the quietest sound: falls fast, rises slowly
    const voiced = e > Math.max(.004, noise * 2.8);
    if (!speaking) {
      pre.push(f); if (pre.length > 15) pre.shift();
      if (voiced) { if (++onset >= 3) { speaking = true; seg = pre; segE = pre.map(rms); pre = []; quiet = 0; cb.voice && cb.voice(true); } }
      else onset = 0;
      return;
    }
    seg.push(f); segE.push(e); quiet = voiced ? 0 : quiet + 1;
    const n = seg.length;
    // A piece ends at a pause of 0.4 s once it holds 1.5 s of speech (about a half-line), or at any pause of 0.8 s.
    if ((quiet >= 20 && (n - quiet) >= 75) || quiet >= 40) { finalize(n - quiet + 8, n - quiet + 2); speaking = false; seg = []; segE = []; pre = []; onset = 0; cb.voice && cb.voice(false); return; }
    if (n >= 400) {                                   // 8 s without a pause: cut at the quietest moment between 4.5 and 8 s
      let best = 225, bv = 1e9; for (let i = 225; i < 390; i++) { let s = 0; for (let k = 0; k < 8; k++) s += segE[i + k]; if (s < bv) { bv = s; best = i + 4; } }
      finalize(best); return;
    }
    // While speaking: write down what has been said so far, again and again, whenever the AI is free.
    if (!busy && !queue.length && n >= 20 && n - lastInt >= 12) {
      lastInt = n; stats.live++; busy = { id: Math.random(), sess, seg: segNo, final: false, upto: n, audio: join(seg) };
      worker.postMessage({ type: 'run', id: busy.id, seg: busy.seg, key: sess + '/' + segNo, final: false, audio: busy.audio }, [busy.audio.buffer]);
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
    if (on && speaking && seg.length > 30) finalize(seg.length, seg.length - quiet + 2);
    on = false; speaking = false; seg = []; pre = [];
    try { src && src.disconnect(); node && node.disconnect(); } catch (e) {}
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { ctx && ctx.close(); } catch (e) {}
    src = node = stream = ctx = null; if (busy && !busy.final) busy.stale = true;
    return new Promise(r => { done = r; idle(); setTimeout(() => { if (done === r) { done = null; r(); } }, 20000); });
  }
  const pending = () => queue.length + (busy && busy.final ? 1 : 0);
  return { ok, load, start, stop, pending, SIZE, stats, get loaded() { return loaded; }, get on() { return on; } };
})();
