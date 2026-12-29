{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const POEMS = [
  { id: 'tuhfa', sc: 'tajwid', ar: 'تحفة الأطفال', tr: 'Tuḥfat al-Aṭfāl', by: 'al-Jamzūrī', byAr: 'الجمزوري', n: 61 },
  { id: 'jazariyya', sc: 'tajwid', ar: 'المقدمة الجزرية', tr: 'al-Jazariyya', by: 'Ibn al-Jazarī', byAr: 'ابن الجزري', n: 109 },
  { id: 'zubad', sc: 'fiqh', ar: 'صفوة الزبد', tr: 'Ṣafwat al-Zubad', by: 'Ibn Raslān', byAr: 'ابن رسلان', n: 1080 },
  { id: 'nihaya', sc: 'fiqh', ar: 'نهاية التدريب', tr: 'Nihāyat al-Tadrīb', by: 'al-ʿImrīṭī', byAr: 'العمريطي', n: 1220 },
  { id: 'ajurrumiyya', sc: 'nahw', ar: 'نظم الآجرومية', tr: 'Naẓm al-Ājurrūmiyya', by: 'Ibn Ābba', byAr: 'ابن آبّ', n: 154 },
  { id: 'durra', sc: 'nahw', ar: 'الدرة البهية', tr: 'al-Durra al-Bahiyya', by: 'al-ʿImrīṭī', byAr: 'العمريطي', n: 254, bare: 1 },
  { id: 'alfiyya', sc: 'nahw', ar: 'ألفية ابن مالك', tr: 'Alfiyyat Ibn Mālik', by: 'Ibn Mālik', byAr: 'ابن مالك', n: 1002 },
  { id: 'maqsud', sc: 'sarf', ar: 'نظم المقصود', tr: 'Naẓm al-Maqṣūd', by: 'Aḥmad ibn ʿAbd al-Raḥīm', byAr: 'أحمد بن عبد الرحيم', n: 113 },
  { id: 'bayquniyya', sc: 'hadith', ar: 'المنظومة البيقونية', tr: 'al-Bayqūniyya', by: 'al-Bayqūnī', byAr: 'البيقوني', n: 34 }];
const STEP = [0, 1, 3, 7, 14, 30, 60], KEY = 'talaqqi.v1';

/* ---------- what the app remembers (on this device only) ---------- */
let st = { prog: {}, miss: {}, log: {}, own: [], edits: {}, last: null, set: { lang: 'da', mode: 'auto', level: 'normal', mic: 'ai', ai: 'base', hide: 'all', fs: 25 }, aiOk: {} };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) st = { ...st, ...s, set: { ...st.set, ...s.set } }; } catch (e) {}
if (st.set.mic === 'auto') st.set.mic = 'ai'; st.aiOk = st.aiOk || {};
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
const t = (k, o = {}) => { let s = (STR[st.set.lang] || STR.da)[k]; if (s === undefined) s = STR.da[k]; return typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (m, x) => x in o ? o[x] : m) : s; };
const day = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const all = () => POEMS.concat(st.own.map(o => ({ id: o.id, sc: 'own', ar: o.name, tr: '', by: '', n: o.v.length, own: 1 })));
const meta = id => all().find(p => p.id === id);
const prog = id => st.prog[id] || {};
const known = id => Object.values(prog(id)).filter(x => x[0] > 0).length;
const range = (a, b) => a === b ? t('v1', { a: a + 1 }) : t('v2', { a: a + 1, b: b + 1 });
const title = p => st.set.lang === 'ar' || !p.tr ? p.ar : p.tr;

const texts = {};
async function load(id) {
  if (!texts[id]) {
    const own = st.own.find(o => o.id === id);
    if (own) texts[id] = { v: own.v, ch: [] };
    else { const r = await fetch('texts/' + id + '.json'); if (!r.ok) throw new Error(r.status); texts[id] = await r.json(); }
    texts[id].orig = texts[id].v; texts[id].v = texts[id].v.map((x, i) => (st.edits[id] || {})[i] || x);
  }
  return texts[id];
}
const chapter = (T, i) => { let c = ''; for (const [a, n] of T.ch) { if (a <= i) c = n; else break; } return c; };
const bayt = (v, inner = esc, no = '') => `<div class="bayt${no && v[1] ? ' num' : ''}" lang="ar"><div>${inner(v[0], 0)}</div>${v[1] ? `<div>${inner(v[1], 1)}</div>` : ''}${no}</div>`;
let toastT; const toast = m => { const e = $('#toast'); e.textContent = m; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 3200); };

/* ---------- moving between screens ---------- */
const VIEWS = ['digte', 'digt', 'recite', 'resultat', 'gentag', 'mere']; let view = 'digte', backTo = 'digte'; const pos = {};
function show(v) {
  if (view === 'recite' && v !== 'recite') stopEar();
  pos[view] = scrollY; view = v; VIEWS.forEach(x => $('#' + x).hidden = x !== v);
  const tab = ['digte', 'gentag', 'mere'].includes(v); $('#tabs').hidden = !tab; $('#top').hidden = v !== 'digte';
  $$('#tabs a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (v === 'digte') home(); if (v === 'gentag') review(); if (v === 'mere') more();
  scrollTo(0, v === 'digte' || v === 'digt' ? pos[v] || 0 : 0);
}
$$('#tabs a').forEach(a => a.onclick = e => { e.preventDefault(); try { history.replaceState(null, '', '#' + a.dataset.v); } catch (x) {} if (view === a.dataset.v) scrollTo(0, 0); else show(a.dataset.v); });
document.addEventListener('click', e => { if (e.target.closest('[data-back]')) { if (view === 'recite' && !$('#say').hidden) $('#say').hidden = true; show(view === 'digt' ? 'digte' : backTo); } });

/* ---------- home ---------- */
function nextUp() {
  const id = st.last ? st.last.id : 'tuhfa', p = meta(id); if (!p) return { id: 'tuhfa', a: 0, b: 2, fresh: true };
  const g = prog(id); let a = 0; while (a < p.n && g[a] && g[a][0] > 0) a++; if (a >= p.n) a = 0;
  return { id, a, b: Math.min(p.n - 1, a + 2), fresh: !st.last };
}
const dueList = () => { const d = day(), o = []; for (const p of all()) { const g = prog(p.id); const v = Object.keys(g).map(Number).filter(i => i < p.n && g[i][1] <= d).sort((a, b) => a - b); let r = null; for (const i of v) { if (r && i - r.b <= 1 && r.b - r.a < 19) r.b = i; else o.push(r = { id: p.id, a: i, b: i }); } } return o; };
const MIC = '<svg class="i" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
async function home() {
  const u = nextUp(), p = meta(u.id), due = dueList().reduce((s, r) => s + r.b - r.a + 1, 0);
  $('#dueBox').innerHTML = due ? `<button class="due" id="dueGo"><b>${due}</b><span class="grow">${t('dueLine')}</span><svg class="i flip" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>` : '';
  if (due) $('#dueGo').onclick = () => show('gentag');
  const L = all(); $('#lib').innerHTML = ['tajwid', 'fiqh', 'nahw', 'sarf', 'hadith', 'own'].map(s => { const q = L.filter(x => x.sc === s); return q.length ? `<h2 class="sci">${t('s_' + s)}</h2>` + q.map(x => { const k = known(x.id); return `<button class="poem" data-id="${esc(x.id)}"><span class="t">${esc(title(x))}<small>${esc([st.set.lang === 'ar' ? x.byAr : x.by, t('nverses', { n: x.n })].filter(Boolean).join(' · '))}${x.bare ? ' · ' + t('bare') : ''}</small></span><span class="a" lang="ar">${x.tr && st.set.lang !== 'ar' ? esc(x.ar) : ''}</span>${k ? `<i role="img" aria-label="${t('known', { k, n: x.n })}"><u style="width:${Math.max(2, 100 * k / x.n)}%"></u></i>` : ''}</button>`; }).join('') : ''; }).join('');
  $$('#lib .poem').forEach(b => b.onclick = () => openPoem(b.dataset.id));
  try {
    const T = await load(u.id); let first = true;
    const blank = (h) => h.split(/\s+/).map(w => { const s = `<span class="w${first ? '' : ' hid'}">${esc(w)}</span>`; return s; }).join(' ');
    const v = T.v[u.a]; const body = bayt(v, (h, k) => { first = k === 0; return blank(h); });
    $('#hero').innerHTML = `<div class="lawh hero"><div class="leaf"><p class="chap" lang="ar">${esc(p.ar)}</p>${body}<button class="gold go" id="heroGo">${MIC}${t('recite')}</button><button class="ghost" id="anyGo" style="width:100%;margin-top:6px">${t('anyT')}</button><p class="sub">${esc(title(p))} · ${range(u.a, u.b)}</p></div></div>`;
    $('#heroGo').onclick = () => { backTo = 'digte'; recite(u.id, u.a, u.b); };
    $('#anyGo').onclick = () => findAny();
  } catch (e) { $('#hero').innerHTML = `<div class="card" style="margin-top:12px">${t('loadErr')}</div>`; }
}

/* ---------- one poem ---------- */
let cur = null, sel = null;
async function openPoem(id, at) {
  let T; try { T = await load(id); } catch (e) { return toast(t('loadErr')); }
  cur = id; const p = meta(id), u = (() => { const g = prog(id); let a = 0; while (a < p.n && g[a] && g[a][0] > 0) a++; return a >= p.n ? 0 : a; })();
  const a = at ?? u; sel = { a, b: Math.min(p.n - 1, a + 2), open: false };
  $('#pT').innerHTML = `${esc(title(p))}<small>${known(id) ? t('known', { k: known(id), n: p.n }) : t('nverses', { n: p.n })}</small>`;
  const cs = $('#chSel'); cs.hidden = T.ch.length < 2; $('#allC').hidden = T.ch.length < 2; cs.innerHTML = T.ch.map(([i, n]) => `<option value="${i}">${esc(n)} (${i + 1})</option>`).join('');
  const heads = new Map(T.ch), g = prog(id);
  $('#vs').innerHTML = T.v.map((v, i) => (heads.has(i) && T.ch.length > 1 ? `<h3 class="ch" lang="ar">${esc(heads.get(i))}</h3>` : '') + `<button class="vrow" data-i="${i}">${bayt(v, esc, `<span class="no">${i + 1}<span class="lv${g[i] && g[i][0] > 3 ? ' m' : g[i] && g[i][0] > 0 ? ' k' : ''}"></span></span>`)}</button>`).join('') + (p.own ? `<button class="ghost" id="ownDel" style="width:100%">${t('ownDel')}</button>` : '');
  if (p.own) $('#ownDel').onclick = () => ask(t('delQ', { t: p.ar }), t('del'), () => { st.own = st.own.filter(o => o.id !== id); delete st.prog[id]; delete st.miss[id]; delete texts[id]; if (st.last && st.last.id === id) st.last = null; keep(); show('digte'); });
  paintSel(); show('digt'); const e = $(`#vs .vrow[data-i="${a}"]`); if (e) { e.scrollIntoView({ block: 'center' }); requestAnimationFrame(() => e.scrollIntoView({ block: 'center' })); }
}
function paintSel() {
  $$('#vs .vrow.on').forEach(e => e.classList.remove('on', 'f', 'l'));
  for (let i = sel.a; i <= sel.b; i++) { const e = $(`#vs .vrow[data-i="${i}"]`); if (e) { e.classList.add('on'); if (i === sel.a) e.classList.add('f'); if (i === sel.b) e.classList.add('l'); } }
  $('#selT').textContent = range(sel.a, sel.b); $('#selH').textContent = t('pickHint');
  const T = texts[cur]; let c = 0; T.ch.forEach(([i]) => { if (i <= sel.a) c = i; }); $('#chSel').value = c;
}
$('#vs').addEventListener('click', e => { const r = e.target.closest('.vrow'); if (!r) return; const i = +r.dataset.i; if (sel.open && i > sel.a) { sel.b = i; sel.open = false; } else sel = { a: i, b: i, open: true }; paintSel(); });
$('#chSel').onchange = e => { const i = +e.target.value; sel = { a: i, b: Math.min(meta(cur).n - 1, i + 2), open: false }; paintSel(); const el = $(`#vs .vrow[data-i="${i}"]`); el.scrollIntoView({ block: 'center' }); requestAnimationFrame(() => el.scrollIntoView({ block: 'center' })); };
$('#goRec').onclick = () => { backTo = 'digt'; recite(cur, sel.a, sel.b); };
$('#allP').onclick = () => { backTo = 'digt'; recite(cur, 0, meta(cur).n - 1); };
$('#allC').onclick = () => { const T = texts[cur]; let a = 0, b = meta(cur).n - 1; T.ch.forEach(([i], k) => { if (i <= sel.a) { a = i; b = k + 1 < T.ch.length ? T.ch[k + 1][0] - 1 : meta(cur).n - 1; } }); backTo = 'digt'; recite(cur, a, b); };
$('#edBtn').onclick = () => {
  const i = sel.a, T = texts[cur], v = T.v[i], d = $('#dlg');
  d.innerHTML = `<h3>${t('edit', { a: i + 1 })}</h3><p class="small">${t('editHelp')}</p><label for="e1">${t('h1')}</label><input id="e1" class="v" lang="ar" dir="rtl"><label for="e2">${t('h2')}</label><input id="e2" class="v" lang="ar" dir="rtl">${(st.edits[cur] || {})[i] ? `<button class="ghost" id="eR">${t('reset')}</button>` : ''}<div class="row"><button id="eC">${t('cancel')}</button><button class="gold" id="eS">${t('save')}</button></div>`;
  $('#e1').value = v[0]; $('#e2').value = v[1]; d.showModal();
  const put = x => { if (x) (st.edits[cur] = st.edits[cur] || {})[i] = x; else if (st.edits[cur]) delete st.edits[cur][i]; T.v[i] = x || T.orig[i]; keep(); d.close(); const s = scrollY; openPoem(cur, i).then(() => scrollTo(0, s)); };
  $('#eC').onclick = () => d.close(); $('#eS').onclick = () => { const a = $('#e1').value.trim(), b = $('#e2').value.trim(); if (Match.split(a).length) put([a, b]); }; if ($('#eR')) $('#eR').onclick = () => put(null);
};
function ask(q, yes, fn, more = '', no = () => {}) { const d = $('#dlg'); d.innerHTML = `<h3>${esc(q)}</h3>${more ? `<p class="small" style="margin-bottom:6px">${esc(more)}</p>` : ''}<div class="row"><button id="aN">${t('cancel')}</button><button class="gold" id="aY">${esc(yes)}</button></div>`; d.showModal(); let said = false; d.onclose = () => { if (!said) no(); }; $('#aN').onclick = () => d.close(); $('#aY').onclick = () => { said = true; d.close(); fn(); }; }
$('#addBtn').onclick = () => {
  const d = $('#dlg'); d.innerHTML = `<h3>${t('ownT')}</h3><label for="oN">${t('ownName')}</label><input id="oN"><label for="oT">${t('ownText')}</label><textarea id="oT" lang="ar"></textarea><p class="small">${t('ownHelp')}</p><div class="row"><button id="oC">${t('cancel')}</button><button class="gold" id="oS">${t('save')}</button></div>`;
  $('#oT').placeholder = t('ownPh'); d.showModal(); $('#oC').onclick = () => d.close();
  $('#oS').onclick = () => { const name = $('#oN').value.trim(), v = $('#oT').value.split('\n').map(l => l.trim()).filter(l => Match.split(l).length).map(l => { const h = l.split(/\s*(?:\.{3,}|…|\*+|=|\||\t)\s*/).filter(Boolean); return [h[0], h.slice(1).join(' ')]; }); if (!name || !v.length) return toast(t('ownBad')); const id = 'own' + Date.now(); st.own.push({ id, name, v }); keep(); d.close(); openPoem(id, 0); };
};

/* ---------- reciting ---------- */
const S = Match.S; let R = null;
function recite(id, a, b, only, keepEar) {
  Find.add(id); if (!keepEar) setTimeout(findAll, 1500);
  const T = texts[id], W = [], vv = only || Array.from({ length: b - a + 1 }, (_, k) => a + k); let html = '', chNow = null;
  vv.forEach(i => {
    let kv = 0; const c = chapter(T, i); if (c && c !== chNow) { html += `<p class="chap" lang="ar">${esc(c)}</p>`; chNow = c; } else if (!html) html += `<p class="chap" lang="ar">${esc(meta(id).ar)}</p>`;
    html += `<div data-v="${i}">` + bayt(T.v[i], (h, half) => h.split(/\s+/).map((w, k) => { const n = Match.norm(w); if (!n) return esc(w); W.push({ t: w, n, v: i, h: k === 0, f: k === 0 && half === 0, k: kv++ }); return `<span class="w" data-w="${W.length - 1}">${esc(w)}</span>`; }).join(' ')) + '</div>';
  });
  R = { id, a, b, only, vv, W, tr: new Match.Tracker(W, st.set.level), peeked: st.set.hide === 'none', started: false, pw: null, lost: [] };
  $('#leaf').innerHTML = html; R.el = $$('#leaf .w'); $('#rT').innerHTML = `${esc(title(meta(id)))}<small>${only ? only.map(x => x + 1).join(', ') : range(a, b)}</small>`;
  $('#say').hidden = true; if (!keepEar) { $('#micNote').hidden = true; setHeard(t('tapMic')); } hideSeg(); show('recite'); paint();
  if (!keepEar) ear.kbMode(ear.engine() === 'kb'); if (backTo !== 'gentag') st.last = { id, a, b }; keep();
}
function hideSeg() {
  const s = $('#hideSeg'); s.innerHTML = [['all', 'hideAll'], ['first', 'hideFirst'], ['none', 'hideNone']].map(([k, n]) => `<button data-h="${k}" aria-pressed="${st.set.hide === k}">${t(n)}</button>`).join('');
  $$('button', s).forEach(b => b.onclick = () => { st.set.hide = b.dataset.h; if (b.dataset.h === 'none') R.peeked = true; keep(); hideSeg(); R.pw = null; paint(); });
}
function paint() {
  if (!R || R.find) return; const V = R.tr.view, at = R.tr.vpos, mode = st.set.hide, N = R.el.length;
  const lo = Math.max(0, Math.min(R.tr.pos, at) - 120), hi = Math.min(N, Math.max(R.tr.pos, at) + 160), pw = R.pw, a = pw ? Math.min(lo, pw[0]) : 0, b = pw ? Math.max(hi, pw[1]) : N; R.pw = [lo, hi];
  for (let i = a; i < b; i++) { const e = R.el[i], s = V[i].s, seen = s !== S.H || mode === 'none' || (mode === 'first' && R.W[i].f); const c = 'w' + (seen ? '' : ' hid') + (i === at && s !== S.WRONG ? ' cur' : '') + (s > 1 ? ' s' + s : ''); if (e.className !== c) { e.className = c; if (seen) e.removeAttribute('aria-hidden'); else e.setAttribute('aria-hidden', 'true'); } }
  const c = R.el[Math.min(at, R.el.length - 1)]; if (c && R.started) { const r = c.getBoundingClientRect(), dock = $('.dock').offsetHeight, tall = window.visualViewport ? visualViewport.height : innerHeight, low = tall - dock - 70; if (r.bottom > low || r.top < 90) scrollBy({ top: r.top - Math.max(120, (tall - dock) * .4), behavior: 'smooth' }); }
  if (R.tr.done && !R.ending) { R.ending = setTimeout(() => { if (view === 'recite' && R.tr.done) finish(); else R.ending = 0; }, 1500); }
}
const setHeard = (x, ar) => { const e = $('#heard span'); e.textContent = x; e.parentElement.style.direction = ar ? 'rtl' : ''; e.lang = ar ? 'ar' : st.set.lang; };
function heardText(x) {
  if (!R) return; R.started = true; R.cur = x; $('#kb .small').hidden = true; setHeard(x.split(/\s+/).slice(-6).join(' '), true);
  const hw = Match.split(x);
  if (R.find) { const f = Find.locate(R.lost.concat(hw), null, R.lost.length); if (f) relocate(f, x); return; }
  R.tr.feed(x);
  // Not following? Maybe the reciter began somewhere else: look for the place (this poem first, then the others) and go on from there.
  const words = R.lost.concat(hw);
  if (words.length >= 5 && R.tr.vpos === R.tr.pos && Date.now() - (R.looked || 0) > 1200) {
    R.looked = Date.now(); let f = Find.locate(words, R.id, R.lost.length);
    if (!f && R.lost.length >= 8) { f = Find.locate(words, null, R.lost.length, 5); if (f && f.id === R.id) f = null; }
    if (f && (f.id !== R.id || f.v < R.vv[0] || f.v > R.vv[R.vv.length - 1] || Math.abs(R.W.findIndex(w => w.v === f.v) + f.k - R.tr.pos) > 20)) return relocate(f, x);
  }
  paint();
}
function heardEnd() {
  if (!R) return; const hw = R.cur ? Match.split(R.cur) : []; R.cur = '';
  // Words that could not be followed are kept for a while, so the search for the place has more to go on.
  if (R.find || R.tr.vpos === R.tr.pos) R.lost = R.lost.concat(hw).slice(-40); else R.lost = [];
  if (R.find) return; R.tr.commit(); paint();
}
/* ---------- finding where the reciter is: an index of the words of every poem ---------- */
const Find = (() => {
  const idx = new Map(), done = new Set(), W = {};
  // Loose word keys, because the recogniser often misses prefixes and endings.
  const key = n => n.replace(/^[وف](?=...)/, '').replace(/^(بال|كال|فال|ال|لل)(?=..)/, '').replace(/[اهيو]$/, '');
  function add(id) {
    if (done.has(id) || !texts[id]) return; done.add(id); const L = W[id] = [];
    texts[id].v.forEach((v, i) => { let k = 0; (v[0] + ' ' + v[1]).split(/\s+/).forEach(w => { const n = Match.norm(w); if (n) L.push({ n, v: i, k: k++ }); }); });
    L.forEach((w, p) => { const c = key(w.n); if (c.length < 2) return; let a = idx.get(c); if (!a) idx.set(c, a = []); a.push(id, p); });
  }
  // Heard words and a stretch of a poem, matched in order, allowing for missed and extra words; returns the matched pairs.
  function align(hw, L, lo, hi) {
    const m = hw.length, n = hi - lo, D = Array.from({ length: m + 1 }, () => new Float32Array(n + 1));
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) { const q = Match.sim(hw[i - 1], L[lo + j - 1].n); D[i][j] = Math.max(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1] + (q >= .6 ? q : 0)); }
    const pairs = []; for (let i = m, j = n; i > 0 && j > 0;) { if (D[i][j] === D[i - 1][j]) i--; else if (D[i][j] === D[i][j - 1]) j--; else { pairs.unshift([i - 1, lo + j - 1]); i--; j--; } }
    return { score: D[m][n], pairs };
  }
  // Each heard word points to the places where it stands; the likeliest places are then matched word by word.
  // The place wins if it matches well and no other place comes close. cur: where the words of the piece being heard
  // now begin; the answer is where that piece begins in the poem.
  function locate(hw, only, cur = 0, need = 3) {
    const cut = Math.max(0, hw.length - 24); hw = hw.slice(cut); cur = Math.max(0, cur - cut); if (hw.length < 3) return null;
    const votes = new Map();
    hw.forEach((w, j) => { const c = key(w); if (c.length < 2) return; const a = idx.get(c); if (!a || a.length > 600) return;
      for (let i = 0; i < a.length; i += 2) if (!only || a[i] === only) { const o = a[i] + '|' + Math.round((a[i + 1] - j) / 6); let e = votes.get(o); if (!e) votes.set(o, e = new Set()); e.add(j); } });
    const cand = [...votes].filter(([, e]) => e.size >= 2).sort((x, y) => y[1].size - x[1].size).slice(0, 16);
    const res = [];
    for (const [o] of cand) {
      const [id, b] = o.split('|'), L = W[id], lo = Math.max(0, b * 6 - 4), hi = Math.min(L.length, b * 6 + hw.length + 10);
      if (hi - lo < 2) continue; const r = align(hw, L, lo, hi); r.id = id; r.at = r.pairs.length ? r.pairs[0][1] : lo; res.push(r);
    }
    res.sort((x, y) => y.score - x.score); const best = res[0]; if (!best || best.score < need || best.score < hw.length * .5) return null;
    const second = res.find(r => r.id !== best.id || Math.abs(r.at - best.at) > 12);
    if (second && best.score < second.score + 2) return null;
    const L = W[best.id], h = best.pairs.find(([i]) => i >= cur) || best.pairs[best.pairs.length - 1], hv = L[h[1]];
    const q = Math.min(L.length - 1, Math.max(0, h[1] - Math.min(Math.max(0, h[0] - cur), hv.k))), w = L[q];
    return { id: best.id, p: q, v: w.v, k: w.k, n: +best.score.toFixed(1) };
  }
  return { add, locate };
})();
// Go on from the place found: a new session from that verse, while the microphone keeps listening.
function relocate(f, x) {
  const same = R && !R.find && R.id === f.id && !R.only, end = same && R.b >= f.v ? R.b : meta(f.id).n - 1, b = backTo;
  recite(f.id, f.v, end, null, true); backTo = b;
  for (let i = 0; i < f.k && i < R.W.length; i++) R.tr.base[i] = { s: S.UNSURE, heard: '', miss: false };
  R.tr.pos = R.tr.vpos = Math.min(f.k, R.W.length); R.tr.view = R.tr.base; R.looked = Date.now(); ear.retarget(R);
  R.lost = []; toast(t('found', { p: title(meta(f.id)), v: f.v + 1 })); heardText(x);
}
// All poems go into the index, so a jump to another poem can be found too.
async function findAll() { await Promise.all(all().map(p => load(p.id).catch(() => {}))); all().forEach(p => Find.add(p.id)); }
// From the home screen: listen first, then find the poem and the verse.
async function findAny() {
  backTo = 'digte'; await findAll();
  R = { find: true, tr: new Match.Tracker([], st.set.level), W: [], el: [], vv: [], started: false, lost: [] };
  $('#leaf').innerHTML = `<p class="chap" lang="ar">${esc(t('anyT'))}</p><p style="text-align:center;padding:30px 8px;font-size:17px">${esc(t('anyH'))}</p>`;
  $('#rT').innerHTML = esc(t('anyT')); $('#hideSeg').innerHTML = ''; $('#say').hidden = true; setHeard(t('tapMic')); show('recite'); ear.kbMode(ear.engine() === 'kb');
}
$('#leaf').addEventListener('click', e => {
  const w = e.target.closest('.w'); if (!w || !R) return; const i = +w.dataset.w, x = R.tr.view[i]; if (x.s < 2) { $('#say').hidden = true; return; }
  const b = $('#say'); b.innerHTML = `<dl>${x.heard ? `<dt>${t('heard')}</dt><dd lang="ar">${esc(x.heard)}</dd>` : `<dt></dt><dd style="font:inherit;direction:inherit">${x.s === S.SKIP ? t('skipped') : ''}</dd>`}<dt>${t('is')}</dt><dd lang="ar">${esc(R.W[i].t)}</dd></dl><div class="seg"><button id="yR">${t('right')}</button><button id="yO">${t('ok')}</button></div>`;
  b.hidden = false; $('#yO').onclick = () => b.hidden = true; $('#yR').onclick = () => { R.tr.accept(i); b.hidden = true; paint(); };
});
$('#hint').onclick = () => { if (!R || R.find) return; ear.sync(); R.started = true; const i = R.tr.hint(); if (i >= 0) setHeard(R.W[i].t, true); paint(); };
$('#fin').onclick = () => finish();
$('#mic').onclick = () => ear.toggle();

/* ---------- listening: the AI on the phone, the phone's own recogniser, or the microphone on the Arabic keyboard ---------- */
const ear = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, android = /Android/.test(navigator.userAgent), framed = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();
  let rec = null, want = false, done = 0, quick = 0, born = 0, got = false, quiet = 0, lock = null, kb = false, base = 0, idle = 0, ai = false, target = null;
  const engine = () => framed ? 'kb' : st.set.mic === 'kb' ? 'kb' : st.set.mic === 'ai' && typeof AI !== 'undefined' && AI.ok() ? 'ai' : SR ? 'sr' : typeof AI !== 'undefined' && AI.ok() ? 'ai' : 'kb';
  const mark = on => { $('#mic').classList.toggle('on', on); $('#mic').setAttribute('aria-label', t(on ? 'stopMic' : 'startMic')); $('#micI').style.display = on ? 'none' : ''; $('#stopI').style.display = on ? '' : 'none'; };
  const note = (k, o) => { const n = $('#micNote'); n.hidden = !k; if (!k) return; n.innerHTML = `${esc(t(k, o))}${kb || k === 'aiLoad' || k === 'aiPrep' ? '' : ` <button class="ghost" style="min-height:36px;padding:0 4px" id="toKb">${t('useKb')}</button>`}`; if ($('#toKb')) $('#toKb').onclick = () => { stop(); kbMode(true); $('#kbT').focus(); }; };
  const awake = async on => { try { if (on && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); else if (lock) { lock.release(); lock = null; } } catch (e) {} };
  function kbMode(on, why) { kb = on; $('#kb').hidden = !on; $('#heard').hidden = on; $('.ctl').style.gridTemplateColumns = on ? '1fr 1fr' : ''; $('#mic').hidden = on; $('#kb .small').hidden = false; $('#kbT').value = ''; $('#kbT').placeholder = t('kbPh'); base = 0; note(why || ''); }
  function begin() {
    rec = new SR(); rec.lang = 'ar-SA'; rec.continuous = !android; rec.interimResults = true; rec.maxAlternatives = 1; done = 0; born = Date.now();
    rec.onresult = e => {
      got = true; clearTimeout(quiet); note(''); let live = '';
      for (let i = done; i < e.results.length; i++) { const r = e.results[i], x = r[0].transcript; if (r.isFinal && !(android && r[0].confidence === 0)) { heardText((live + ' ' + x).trim()); heardEnd(); live = ''; done = i + 1; } else live = android ? x : live + ' ' + x; }
      if (live.trim()) heardText(live.trim());
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') { want = false; kbMode(true, framed ? 'e_frame' : 'e_denied'); } else if (e.error === 'network') { want = false; note('e_net'); } else if (e.error === 'audio-capture') { want = false; note('e_silent'); } };
    rec.onend = () => { heardEnd(); rec = null; quick = Date.now() - born < 700 ? quick + 1 : 0; if (want && quick < 4) setTimeout(() => { if (want && !rec) try { begin(); } catch (e) { off(); } }, 120); else { if (want) note('e_silent'); off(); } };
    rec.start();
  }
  function off() { want = false; mark(false); awake(false); clearTimeout(quiet); if (!kb && view === 'recite') setHeard(t(R && R.started ? 'paused' : 'tapMic')); }
  // the AI: asks once before the download, then listens
  async function startAI() {
    const m = 'base';
    if (AI.loaded !== m) {
      if (!st.aiOk[m]) { const yes = await new Promise(r => ask(t('aiQ'), t('aiGet'), () => r(true), t('aiQt', { mb: AI.SIZE[m] }), () => r(false))); if (!yes || view !== 'recite') return; }
      note('aiPrep'); $('#mic').disabled = true;
      try { await AI.load(m, (a, b) => note('aiLoad', { p: Math.min(99, Math.floor(100 * a / b)) })); st.aiOk[m] = 1; keep(); }
      catch (e) { $('#mic').disabled = false; note('aiErr'); return; }
      $('#mic').disabled = false; note(''); if (view !== 'recite') return;
    }
    try {
      target = R;
      await AI.start({ text: (x, final) => { if (!R || R !== target) return; if (x) heardText(x); if (final) heardEnd(); if (!want && !AI.pending()) setHeard(t(R.started ? 'paused' : 'tapMic')); },
        voice: v => { if (want) setHeard(t(v ? 'listening' : AI.pending() ? 'writing' : 'listening')); } });
    } catch (e) { note(e && e.name === 'NotAllowedError' ? 'e_mic' : 'aiErr'); return; }
    ai = true; want = true; mark(true); awake(true); setHeard(t('listening'));
  }
  function start() {
    const g = engine();
    if (kb || g === 'kb') { if (!kb) kbMode(true, framed ? 'e_frame' : SR ? '' : 'e_none'); return $('#kbT').focus(); }
    if (g === 'ai') return startAI();
    want = true; quick = 0; got = false; note(''); try { begin(); mark(true); awake(true); setHeard(t('listening')); quiet = setTimeout(() => { if (want && !got) note('e_silent'); }, 12000); } catch (e) { want = false; kbMode(true, 'e_none'); }
  }
  let draining = null;
  function stop() {
    want = false; clearTimeout(quiet); if (rec) try { rec.stop(); } catch (e) {} mark(false); awake(false); sync();
    if (ai) { ai = false; draining = AI.stop().then(() => { draining = null; }); if (AI.pending() && view === 'recite') setHeard(t('writing')); }
    else if (!kb && view === 'recite') setHeard(t(R && R.started ? 'paused' : 'tapMic'));
  }
  const busy = () => ai || !!draining;
  const drain = async () => { if (ai) stop(); if (draining) await draining; };
  // keyboard: the field keeps growing while iPhone or Android dictates into it
  const words = () => $('#kbT').value.split(/\s+/).filter(Boolean);
  function sync() { clearTimeout(idle); if (kb) base = words().length; }
  $('#kbT').addEventListener('input', () => { const w = words(); if (w.length < base) base = w.length ? Math.max(0, w.length - 1) : 0; heardText(w.slice(base).join(' ')); $('#kbT').scrollTop = 1e5; clearTimeout(idle); idle = setTimeout(() => { heardEnd(); base = words().length; }, 2600); });
  $('#kbT').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); heardEnd(); base = words().length; } });
  return { toggle: () => want ? stop() : start(), stop, sync, kbMode, engine, busy, drain, framed, retarget: r => { target = r; } };
})();
function stopEar() { ear.stop(); if (R) clearTimeout(R.ending); $('#kbT').blur(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && view === 'recite') ear.stop(); });

/* ---------- result, and when to see each verse again ---------- */
async function finish() {
  if (!R || R.closing) return; if (R.find) { stopEar(); return show(backTo); } if (ear.busy()) { R.closing = true; setHeard(t('wait')); await ear.drain(); if (R) R.closing = false; } if (!R || view !== 'recite') return; ear.sync(); R.tr.commit(); const r = R, B = r.tr.base; let end = r.tr.pos; while (end < B.length && B[end].s !== S.H) end++; stopEar(); const read = B.slice(0, end), c = s => read.filter(x => x.s === s).length;
  const right = c(S.OK) + c(S.FIXED) + c(S.UNSURE), tot = read.length, bad = new Set(), soft = new Set(), lastW = new Map(); r.W.forEach((w, i) => lastW.set(w.v, i)); const full = new Set(r.vv.filter(v => lastW.get(v) < end));
  read.forEach((x, i) => { const v = r.W[i].v; if (x.s === S.WRONG || x.s === S.SKIP || x.s === S.HINT || x.s === S.H) bad.add(v); else if (x.s === S.FIXED) soft.add(v); });
  if (tot && !r.peeked) {
    const g = st.prog[r.id] = st.prog[r.id] || {}, cap = st.set.hide === 'first' ? 2 : 6, d = day(); let clean = 0;
    full.forEach(v => { const [l, due] = g[v] || [0, d]; let n = l; if (bad.has(v)) { if (!g[v]) return; n = Math.max(1, l - 2); g[v] = [n, day(1)]; return; } clean++; if (soft.has(v)) n = Math.max(1, l); else if (!g[v] || due <= d) n = Math.min(Math.max(cap, l), l + 1); else return; g[v] = [n, day(STEP[n])]; });
    st.log[d] = (st.log[d] || 0) + clean; const ks = Object.keys(st.log).sort(); while (ks.length > 60) delete st.log[ks.shift()];
    const m = st.miss[r.id] = st.miss[r.id] || {}; read.forEach((x, i) => { const w = r.W[i], k = w.v + ':' + w.k; if (x.s === S.WRONG || x.s === S.SKIP || x.s === S.FIXED || x.s === S.HINT) m[k] = (m[k] || 0) + 1; else if (m[k]) { m[k] -= .5; if (m[k] <= 0) delete m[k]; } }); keep();
  }
  const T = texts[r.id], pct = tot ? Math.floor(100 * right / tot) : 0, C = 2 * Math.PI * 46, q = x => `<span class="q" lang="ar" dir="rtl">${esc(x)}</span>`;
  const list = r.vv.filter(v => bad.has(v)).map(v => { const ws = []; r.W.forEach((w, i) => { if (w.v === v) ws.push(i); }); let k = 0; const line = bayt(T.v[v], h => h.split(/\s+/).map(w => { if (!Match.norm(w)) return esc(w); const i = ws[k++], s = i < end ? B[i].s : 0; return `<span class="w${s > 1 ? ' s' + s : ''}">${esc(w)}</span>`; }).join(' '), `<span class="no">${v + 1}</span>`);
    const says = ws.filter(i => i < end && [S.WRONG, S.SKIP, S.HINT].includes(B[i].s)); const miss = says.filter(i => B[i].s === S.SKIP), part = says.filter(i => B[i].s !== S.SKIP).map(i => B[i].s === S.HINT ? t('saidHint').replace('{t}', q(r.W[i].t)) : t('saidNot').replace('{h}', q(B[i].heard)).replace('{t}', q(r.W[i].t))); if (miss.length) part.push(t('saidSkip').replace('{t}', q(miss.map(i => r.W[i].t).join(' '))));
    return `<div class="err">${line}<p>${part.join('<br>')}</p></div>`; }).join('');
  const rows = [['rOk', right], ['rWrong', c(S.WRONG)], ['rSkip', c(S.SKIP)], ['rHint', c(S.HINT)]].filter((x, i) => !i || x[1]);
  $('#resT').innerHTML = `${t('result')}<small>${esc(title(meta(r.id)))} · ${r.only ? r.only.map(x => x + 1).join(', ') : range(r.a, r.b)}</small>`;
  const n = meta(r.id).n, nx = !r.only && r.b + 1 < n && tot && full.size === r.vv.length, left = !r.only && tot && end < r.W.length ? r.W[end].v : -1;
  $('#res').innerHTML = !tot ? `<div class="card">${t('nothing')}</div><div class="acts"><button class="gold" id="rA">${t('again')}</button></div>` : `<div class="score"><svg class="ring" viewBox="0 0 112 112" role="img" aria-label="${pct}%"><circle cx="56" cy="56" r="46" fill="none" stroke="var(--sunk)" stroke-width="11"/><circle cx="56" cy="56" r="46" fill="none" stroke="${bad.size ? 'var(--g2)' : 'var(--ikh)'}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${C * pct / 100} ${C}" transform="rotate(-90 56 56)"/><text x="56" y="65" text-anchor="middle">${pct}%</text></svg><div>${bad.size ? '' : `<h3 style="font-size:22px;margin-bottom:6px">${t('great')}</h3>`}<ul>${rows.map(([k, v]) => `<li><b>${v}</b>${t(k)}</li>`).join('')}</ul></div></div>${r.peeked ? `<p class="small" style="margin-bottom:14px">${t('practice')}</p>` : ''}${list ? `<h3 style="margin:0 2px 8px">${t('mistakes')}</h3><div class="card">${list}</div>` : ''}<div class="acts">${bad.size && r.vv.length > bad.size ? `<button class="gold" id="rB">${t('onlyBad')}</button>` : ''}${!bad.size && nx ? `<button class="gold" id="rN">${t('next')}: ${range(r.b + 1, Math.min(n - 1, r.b + r.vv.length))}</button>` : ''}${left >= 0 ? `<button class="${bad.size ? '' : 'gold'}" id="rC">${t('contFrom', { a: left + 1 })}</button>` : ''}<button id="rA">${t('again')}</button><button class="ghost" data-back>${t('done')}</button></div>`;
  const on = (s, f) => { if ($(s)) $(s).onclick = f; };
  on('#rA', () => recite(r.id, r.a, r.b, r.only)); on('#rC', () => recite(r.id, left, r.b)); on('#rB', () => recite(r.id, r.a, r.b, r.vv.filter(v => bad.has(v)))); on('#rN', () => recite(r.id, r.b + 1, Math.min(n - 1, r.b + r.vv.length)));
  show('resultat');
}

/* ---------- review ---------- */
async function review() {
  const due = dueList(), box = $('#gentag'), hard = []; for (const p of all()) for (const [k, n] of Object.entries(st.miss[p.id] || {})) if (n >= 1) { const [v, w] = k.split(':').map(Number); if (v < p.n) hard.push({ id: p.id, v, w, n: Math.round(n) }); }
  hard.sort((a, b) => b.n - a.n); hard.length = Math.min(hard.length, 12);
  for (const id of new Set(hard.map(x => x.id).concat(due.map(x => x.id)))) try { await load(id); } catch (e) {}
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return { n: st.log[day(i - 6)] || 0, l: d.toLocaleDateString(st.set.lang === 'ar' ? 'ar' : st.set.lang === 'en' ? 'en-GB' : 'da-DK', { weekday: 'short' }).replace('.', '') }; }), mx = Math.max(1, ...days.map(x => x.n)), any = days.some(x => x.n);
  box.innerHTML = `<div style="height:calc(env(safe-area-inset-top,0px) + 8px)"></div><h2 class="h2">${t('dueT')}</h2><div class="card">${due.length ? due.map((r, i) => `<div class="it"><div class="grow"><div class="ar" lang="ar">${esc(meta(r.id).ar)}</div><span class="small">${range(r.a, r.b)}</span></div><button class="${i ? '' : 'gold'}" data-d="${i}">${t('recite')}</button></div>`).join('') : `<p>${t('dueEmpty')}</p>`}</div>
  ${any ? `<div class="card"><h3 style="font-size:17px">${t('week')}</h3><span class="small">${t('weekU')}</span><div class="week">${days.map(x => `<div class="${x.n ? 'on' : ''}"><u style="height:${100 * x.n / mx}%"></u><b>${x.n}</b><span>${esc(x.l)}</span></div>`).join('')}</div></div>` : ''}
  <div class="card"><h3 style="font-size:17px;margin-bottom:6px">${t('hard')}</h3>${hard.length ? hard.map((x, i) => { const T = texts[x.id]; if (!T || !T.v[x.v]) return ''; let k = 0; const mark = h => h.split(/\s+/).map(w => Match.norm(w) ? (k++ === x.w ? `<span class="w s2">${esc(w)}</span>` : esc(w)) : esc(w)).join(' '); return `<div class="it" style="display:block">${bayt(T.v[x.v], mark)}<div class="row"><span class="small grow">${esc(title(meta(x.id)))} · ${range(x.v, x.v)} · ${t(x.n === 1 ? 'hard1' : 'hardN', { n: x.n })}</span><button data-h="${i}">${t('recite')}</button></div></div>`; }).join('') : `<p class="small">${t('hardEmpty')}</p>`}</div>`;
  $$('[data-d]', box).forEach(b => b.onclick = () => { const r = due[+b.dataset.d]; backTo = 'gentag'; recite(r.id, r.a, r.b); });
  $$('[data-h]', box).forEach(b => b.onclick = () => { const r = hard[+b.dataset.h]; backTo = 'gentag'; recite(r.id, r.v, r.v); });
}

/* ---------- settings ---------- */
function more() {
  const s = st.set, seg = (k, o) => `<div class="seg" role="group">${o.map(([v, n]) => `<button data-k="${k}" data-x="${v}" aria-pressed="${String(s[k]) === String(v)}">${n}</button>`).join('')}</div>`, box = $('#mere');
  box.innerHTML = `<div style="height:calc(env(safe-area-inset-top,0px) + 8px)"></div><h2 class="h2">${t('t3')}</h2><div class="card">
  <div class="set"><h3>${t('strict')}</h3>${seg('level', [['mild', t('mild')], ['normal', t('normal')], ['strict', t('hard2')]])}<p class="small">${t('strictH')}</p></div>
  <div class="set"><h3>${t('micT')}</h3>${seg('mic', [['ai', t('micAi')], ['sr', t('micSr')], ['kb', t('micKb')]])}<p class="small">${t(s.mic === 'ai' ? 'micAiH' : s.mic === 'sr' ? 'micSrH' : 'micH')}</p></div>
  <div class="set"><h3>${t('size')}</h3>${seg('fs', [[21, 'A'], [25, 'A+'], [30, 'A++']])}</div>
  <div class="set"><h3>${t('theme')}</h3>${seg('mode', [['auto', t('auto')], ['light', t('light')], ['dark', t('dark')]])}</div>
  <div class="set"><h3>${t('lang')}</h3>${seg('lang', [['da', 'Dansk'], ['en', 'English'], ['ar', 'العربية']])}</div></div>
  <div class="card"><details style="border-top:0;padding-top:0"><summary>${t('howT')}</summary><ul>${t('how').map(x => `<li>${x}</li>`).join('')}</ul></details><details style="padding-bottom:0"><summary>${t('textT')}</summary><ul>${t('texts').map(x => `<li>${x}</li>`).join('')}</ul></details></div>`;
  $$('[data-k]', box).forEach(b => b.onclick = () => { const k = b.dataset.k; s[k] = k === 'fs' ? +b.dataset.x : b.dataset.x; keep(); look(); const y = scrollY; more(); scrollTo(0, y); });
}
function look() {
  const r = document.documentElement, s = st.set; r.lang = s.lang; r.dir = s.lang === 'ar' ? 'rtl' : 'ltr'; if (s.mode === 'auto') delete r.dataset.mode; else r.dataset.mode = s.mode; r.style.setProperty('--fs', s.fs + 'px');
  $$('[data-i]').forEach(e => e.textContent = t(e.dataset.i)); $$('.ico[data-back]').forEach(e => e.setAttribute('aria-label', t('back'))); $('#chSel').setAttribute('aria-label', t('chapter')); $('#edBtn').setAttribute('aria-label', t('edit', { a: '' }).trim()); $('#mic').setAttribute('aria-label', t('startMic'));
}
const pwa = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if (pwa) { const fit = () => { const l = matchMedia('(orientation: landscape)').matches, a = screen.width, b = screen.height; document.documentElement.style.setProperty('--fullH', (l ? Math.min(a, b) : Math.max(a, b)) + 'px'); }; document.documentElement.classList.add('pwa'); fit(); addEventListener('resize', fit); }
if (window.visualViewport) { const lift = () => { const k = view === 'recite' ? Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) : 0; $('.dock').style.transform = k > 60 ? `translateY(${-k}px)` : ''; }; visualViewport.addEventListener('resize', lift); visualViewport.addEventListener('scroll', lift); }
try { history.scrollRestoration = 'manual'; } catch (e) {}
look(); show(['gentag', 'mere'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'digte');
try { if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !/claude|anthropic/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
  // When a new service worker takes over just after opening, load once more so the AI gets the faster, isolated mode.
  if ('serviceWorker' in navigator && !self.crossOriginIsolated) { const t0 = Date.now(); navigator.serviceWorker.addEventListener('controllerchange', () => { try { if (Date.now() - t0 < 6000 && view === 'digte' && !sessionStorage.getItem('tq-re')) { sessionStorage.setItem('tq-re', 1); location.reload(); } } catch (e) {} }); }
} catch (e) {}
}
