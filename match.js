// Follows a recitation word by word. No network, no DOM: it gets the recognised text and the poem, and says what was right.
const Match = (() => {
  const H = 0, OK = 1, WRONG = 2, SKIP = 3, UNSURE = 4, HINT = 5, FIXED = 6;
  const MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200c-\u200f]/g;
  // Vowels are ignored: speech recognition writes bare Arabic, so only the letters can be compared.
  function norm(s) {
    return s.replace(MARKS, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/[^\u0627-\u064a]/g, '');
  }
  // Recognisers write numbers as digits ("4 أحكام", "14"): they are written out again, as in a poem.
  const ONE = ['', 'واحد', 'اثنان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع'], TEN = ['', 'عشر', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  function say(n) {
    if (n >= 1000) return (n >= 2000 ? say(Math.floor(n / 1000)) + ' ' : '') + 'ألف' + (n % 1000 ? ' و' + say(n % 1000) : '');
    if (n >= 100) { const h = Math.floor(n / 100); return (h === 2 ? 'مائتان' : (h > 2 ? ONE[h] : '') + 'مائة') + (n % 100 ? ' و' + say(n % 100) : ''); }
    if (n === 10) return 'عشرة'; if (n < 10) return ONE[n] + (n > 2 ? 'ة' : ''); if (n < 20) return (n === 11 ? 'أحد' : n === 12 ? 'اثنا' : ONE[n % 10]) + ' عشر';
    return (n % 10 ? ONE[n % 10] + ' و' : '') + TEN[Math.floor(n / 10)];
  }
  const digits = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\d+/g, d => ' ' + (+d && +d < 1e5 ? say(+d) : '') + ' ');
  const split = t => digits(t).split(/[\s\u060c\u061b.,:;!?؟«»()"'\-]+/).map(norm).filter(Boolean);

  // Letters that recognisers often swap cost less than other letters.
  const NEAR = {};
  ['ذزظض', 'ضدظ', 'ثسص', 'تطد', 'كق', 'حهخ', 'عا', 'غخ', 'سص', 'جش', 'وا', 'يا', 'نم'].forEach(g => { for (const a of g) for (const b of g) if (a !== b) NEAR[a + b] = 1; });
  const cache = new Map();
  function sim(a, b) {
    if (a === b) return 1;
    const k = a + '|' + b; let r = cache.get(k); if (r !== undefined) return r;
    const n = a.length, m = b.length; let p = [0];
    for (let j = 1; j <= m; j++) p[j] = p[j - 1] + gap(b, j - 1);
    for (let i = 1; i <= n; i++) {
      const c = [p[0] + gap(a, i - 1)];
      for (let j = 1; j <= m; j++) {
        const x = a[i - 1], y = b[j - 1];
        c[j] = Math.min(p[j - 1] + (x === y ? 0 : NEAR[x + y] ? .45 : 1), p[j] + gap(a, i - 1), c[j - 1] + gap(b, j - 1));
      }
      p = c;
    }
    r = Math.max(0, 1 - p[m] / Math.max(n, m, 2));
    if (cache.size > 60000) cache.clear();
    cache.set(k, r); return r;
  }
  // Long vowels, above all at the end of a word, come and go in verse (muhammadu / muhammadoo).
  function gap(s, i) { const v = 'اوي'.includes(s[i]); return v ? (i === s.length - 1 ? .3 : .55) : (i === 0 && 'وفلب'.includes(s[i]) ? .8 : 1); }

  const OPEN = /^(بسم|اعوذ|قال|الحمد)/;   // an opening formula is not a mistake
  const LEVELS = { mild: [.55, .34], normal: [.66, .42], strict: [.8, .55] };

  class Tracker {
    // words: [{ n: normalised word, h: true if it opens a half-line }]
    constructor(words, level) {
      this.w = words; this.N = words.length; [this.okT, this.unT] = LEVELS[level] || LEVELS.normal;
      this.base = words.map(() => ({ s: H, heard: '', miss: false })); this.pos = 0; this.view = this.base; this.vpos = 0; this.cut = 0; this.last = [];
    }
    // text: everything recognised in the current utterance so far
    feed(text) {
      let hw = split(text);
      // Some phones start the text over after a pause: keep what was already settled.
      if (this.last.length >= 4 && hw.length < this.last.length * .5) this.commit();
      this.last = hw;
      if (hw.length - this.cut > 70) { this._apply(hw.slice(this.cut, this.cut + 45), true); this.base = this.view; this.pos = this.vpos; this.cut += 45; }
      this._apply(hw.slice(this.cut), false); return this;
    }
    commit() {
      const hw = this.last.slice(this.cut); if (hw.length) { this._apply(hw, true); this.base = this.view; this.pos = this.vpos; }
      this.last = []; this.cut = 0; return this;
    }
    _apply(hw, final) {
      const st = this.base.map(x => ({ ...x })); this.view = st; this.vpos = this.pos; if (!hw.length) return;
      let path = this._align(hw); if (!path) return;
      // Lost the thread? When a whole piece fits nowhere here but fits well a little further on, go on from there.
      // The words in between were maybe said but not heard clearly: they are marked as unsure, not as mistakes.
      if (final && hw.length >= 3 && path.filter(e => e.t === 'm' && e.q >= this.okT).length < 2) {
        const p0 = this.pos; let best = null;
        for (let s = p0 + 1; s < Math.min(this.N, p0 + 90); s++) {
          if (Math.max(sim(hw[0], this.w[s].n), sim(hw[1], this.w[s].n), s + 1 < this.N ? sim(hw[1], this.w[s + 1].n) : 0) < .6) continue;
          this.pos = s; const q = this._align(hw); this.pos = p0; if (!q) continue;
          const g = q.filter(e => e.t === 'm' && e.q >= this.okT).length;
          if (g >= 2 && g >= hw.length * .4 && (!best || g > best.g)) best = { s, q, g };
        }
        if (best) { for (let i = p0; i < best.s; i++) if (st[i].s === H) st[i].s = UNSURE; this.vpos = best.s; this.pos = best.s; path = best.q; this.jumped = (this.jumped || 0) + 1; }
      }
      // Index of the last good word: mistakes before it are certain, later ones may still change.
      const good = []; path.forEach((e, k) => { if (e.t === 'm' && e.q >= this.unT) good.push(k); });
      const goodAfter = k => { let c = 0; for (let x = good.length - 1; x >= 0 && good[x] > k; x--) c++; return c; };
      let reach = this.pos;
      path.forEach((e, k) => {
        const sure = final || goodAfter(k) >= 2;
        if (e.t === 'm') for (const r of e.r) {
          const x = st[r];
          if (e.q >= this.okT) { x.s = x.miss && x.s !== HINT ? FIXED : x.s === HINT ? HINT : OK; x.heard = e.h; reach = r + 1; }
          else if (e.q >= this.unT) { if (sure) { if (x.s !== OK && x.s !== FIXED) { x.s = x.s === HINT ? HINT : UNSURE; x.heard = e.h; } reach = r + 1; } }
          else if (sure) { if (x.s === H || x.s === SKIP || x.s === UNSURE) { x.s = WRONG; x.heard = e.h; x.miss = true; } if (goodAfter(k)) reach = r + 1; }
        }
        // A word is only skipped when the reciter went on after it.
        if (e.t === 'd' && goodAfter(k) >= (final ? 1 : 2)) { const x = st[e.r[0]]; if (x.s === H) { x.s = SKIP; x.miss = true; } reach = e.r[0] + 1; }
      });
      // Wrong words followed by a pause: the next word of the poem was attempted and missed.
      if (final) {
        let k = path.length - 1; while (k >= 0 && path[k].t === 'i') k--;
        const x = st[reach], said = path.slice(k + 1).map(e => e.h).filter(h => h.length > 1);
        if (x && said.length && x.s === H && !(this.pos === 0 && reach === 0 && OPEN.test(hw.join(' ')))) { x.s = WRONG; x.miss = true; x.heard = said[0]; }
      }
      this.vpos = Math.max(0, Math.min(this.N, reach));
    }
    _align(hw) {
      const J = hw.length, lo = Math.max(0, this.pos - 45), hi = Math.min(this.N, this.pos + Math.ceil(J * 1.5) + 40), R = hi - lo; if (R <= 0) return null;
      const INF = 1e9, DEL = .82, EXT = .42, INS = .68, W = this.w, p0 = this.pos - lo;
      const seen = i => this.base[lo + i] && this.base[lo + i].s !== H;
      // m[j][i]: best cost after j heard words with the reciter standing before poem word lo+i
      const M = [], B = [];
      const relax = (col, bk) => {            // skipped poem words: dear to start, cheaper to continue
        let run = INF, from = -1;
        for (let i = 0; i <= R; i++) {
          if (run < col[i]) { col[i] = run; bk[i] = { k: 'd', i: from }; }
          const open = col[i] + (i < R && seen(i) ? .25 : DEL), ext = run + (i < R && seen(i) ? .12 : EXT);
          if (ext < open) run = ext; else { run = open; from = i; }
        }
      };
      let c0 = new Array(R + 1).fill(INF), b0 = new Array(R + 1).fill(null); c0[p0] = 0;
      for (let i = 0; i < p0; i++) c0[i] = W[lo + i].h ? .7 : 1.25;      // starting a line over is normal
      relax(c0, b0); M.push(c0); B.push(b0);
      for (let j = 1; j <= J; j++) {
        const col = new Array(R + 1).fill(INF), bk = new Array(R + 1).fill(null), h = hw[j - 1], P = M[j - 1], P2 = j > 1 ? M[j - 2] : null, h2 = j > 1 ? hw[j - 2] + h : '';
        for (let i = 0; i <= R; i++) {
          if (P[i] + INS < col[i]) { col[i] = P[i] + INS; bk[i] = { k: 'i' }; }
          if (i > 0) {
            const w = W[lo + i - 1].n, q = sim(h, w), c = P[i - 1] + this._cost(q) - (q === 1 && w.length > 3 ? .16 : 0);
            if (c < col[i]) { col[i] = c; bk[i] = { k: 'm', q, n: 1, r: 1 }; }
            if (P2) { const q2 = sim(h2, w); if (q2 >= .78 && q2 > Math.max(q, sim(hw[j - 2], w)) + .08) { const c2 = P2[i - 1] + this._cost(q2) + .06; if (c2 < col[i]) { col[i] = c2; bk[i] = { k: 'm', q: q2, n: 2, r: 1 }; } } }
            if (i > 1) { const pw = W[lo + i - 2].n, q3 = sim(h, pw + w); if (q3 >= .78 && q3 > Math.max(q, sim(h, pw)) + .08) { const c3 = P[i - 2] + this._cost(q3) + .06; if (c3 < col[i]) { col[i] = c3; bk[i] = { k: 'm', q: q3, n: 1, r: 2 }; } } }
          }
        }
        // going back to repeat a half-line in the middle of a breath
        let bestI = R, best = INF;
        for (let i = R; i >= 0; i--) {
          if (i < R && W[lo + i].h && bestI - i <= 32 && best + 1 < col[i]) { col[i] = best + 1; bk[i] = { k: 'j', i: bestI }; }
          if (col[i] < best) { best = col[i]; bestI = i; }
        }
        relax(col, bk); M.push(col); B.push(bk);
      }
      let i = 0; const last = M[J]; for (let x = 1; x <= R; x++) if (last[x] < last[i] - 1e-9) i = x;
      const out = []; let j = J, guard = 0;
      while (guard++ < 4000) {
        const b = B[j][i]; if (!b) break;
        if (b.k === 'd') { for (let x = i - 1; x >= b.i; x--) out.push({ t: 'd', r: [lo + x] }); i = b.i; }
        else if (b.k === 'i') { out.push({ t: 'i', h: hw[j - 1] }); j--; }
        else if (b.k === 'j') i = b.i;
        else { const r = []; for (let x = b.r; x > 0; x--) r.push(lo + i - x); out.push({ t: 'm', q: b.q, r, h: hw.slice(j - b.n, j).join(' ') }); i -= b.r; j -= b.n; }
      }
      return out.reverse();
    }
    _cost(q) { return q >= this.okT ? (1 - q) * .9 : q >= this.unT ? .3 + (1 - q) * 1.25 : 1.05 + (1 - q) * .3; }
    // the reciter asks for help, or overrules the recogniser
    hint() { this.commit(); if (this.pos >= this.N) return -1; const i = this.pos; this.base[i] = { s: HINT, heard: '', miss: true }; this.pos = i + 1; this.view = this.base; this.vpos = this.pos; return i; }
    accept(i) { this.commit(); this.base[i] = { s: OK, heard: '', miss: false }; this.view = this.base; }
    get done() { return this.vpos >= this.N; }
  }
  return { norm, split, sim, Tracker, S: { H, OK, WRONG, SKIP, UNSURE, HINT, FIXED } };
})();
if (typeof module !== 'undefined') module.exports = Match;
