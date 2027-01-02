import { open, canvas, needPpt } from './files.js';
import { group, addSlide } from './core.js';
import * as AI from './ai.js';
import { flow } from './fix.js';
const $ = id => document.getElementById(id);
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const S = { name: '', pages: [], n: 0, cur: -1, view: 'done', pick: null, job: 0, mark: null };
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif';

let hide = 0;
function say(t, ms) { clearTimeout(hide); $('msg').hidden = !t; $('msg').textContent = t || ''; if (ms) hide = setTimeout(() => { $('msg').hidden = true; }, ms); }

// ---- 背景執行緒 ----
let engine = null;
async function front() { const E = await import('./engine.js'); return (op, arg, tell = () => {}) => E[op](arg, tell); }
function boot() {
  const url = new URL('worker.js', import.meta.url).href;
  const start = src => new Promise((ok, no) => {
    const w = new Worker(src, { type: 'module' }), wait = new Map(), t = setTimeout(() => { w.terminate(); no(); }, 12000); let id = 0;
    w.onerror = e => { clearTimeout(t); for (const q of wait.values()) q.no(new Error(e.message || '背景程式停止了')); wait.clear(); no(); };
    w.onmessage = ({ data: m }) => { if (m.hello) { clearTimeout(t); return ok((op, arg, tell = () => {}, move = []) => new Promise((yes, no) => { wait.set(++id, { yes, no, tell }); w.postMessage({ id, op, arg }, move); })); } const q = wait.get(m.id); if (!q) return; if (m.tell) return q.tell(m.tell); wait.delete(m.id); m.err ? q.no(new Error(m.err)) : q.yes(m.out); };
  });
  return engine ||= (async () => {
    try { return await start(url); } catch {}
    try { return await start(URL.createObjectURL(new Blob([`import ${JSON.stringify(url)}`], { type: 'text/javascript' }))); } catch {}
    return front();
  })();
}
const pixels = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return { d: d.data, w: c.width, h: c.height }; };
const paint = i => { const c = canvas(i.w, i.h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(i.d), i.w, i.h), 0, 0); return c; };
const blob = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('瀏覽器記憶體不夠，請少選幾頁再試。')), 'image/jpeg', q));

// ---- 讀檔與辨識 ----
async function load(files) {
  if (!files.length) return;
  const job = ++S.job, alive = () => job === S.job;
  Object.assign(S, { pages: [], n: 0, cur: -1, mark: null, pick: null }); $('work').hidden = true; $('prog').hidden = false; $('err').hidden = true; $('stop').hidden = true; bar(0, '正在讀取檔案…');
  try {
    const src = await open(files); if (!alive()) return; S.name = src.name; S.n = src.pages.length; S.skipped = src.skipped; AI.reset(); AI.ready();
    let run = await boot(); if (!alive()) return;
    const tell = t => alive() && bar(t.load, t.start ? '下載好了，正在啟動…' : `第一次使用要先下載辨識程式：${Math.round(t.load * 46)}／46 MB`);
    // 有些瀏覽器不讓背景程式下載或啟動辨識：改在網頁裡直接跑一次
    try { await run('init', null, tell); } catch { engine = front(); run = await engine; await run('init', null, tell); }
    if (!alive()) return;
    $('stop').hidden = false; let took = 0; const step = async (i, k, all, again) => {
      const t0 = performance.now(), left = took && k ? '，大約還要 ' + span(took / k * (all - k)) : '';
      const text = again ? `再看一次第 ${i + 1} 頁的標記…` : `正在處理第 ${i + 1} 頁，共 ${all} 頁${left}`; bar(k / all, text);
      const c = await src.pages[i](), orig = await blob(c, .95), img = pixels(c), m = S.mark && { x0: Math.round(S.mark.x0 * img.w), x1: Math.round(S.mark.x1 * img.w), y0: Math.round(S.mark.y0 * img.h), y1: Math.round(S.mark.y1 * img.h) }; c.width = 0;
      const { w, h } = img, r = await run('page', { img, mark: m }, t => alive() && bar((k + t.part * .8) / all, text), [img.d.buffer]); if (!alive()) return;
      if (r.found && !S.mark) S.mark = { x0: r.mark.x0 / w, x1: r.mark.x1 / w, y0: r.mark.y0 / h, y1: r.mark.y1 / h };
      const cl = paint(r.clean), clean = await blob(cl, .93); cl.width = 0; r.lines.forEach(l => { l.first = l.text; });
      S.pages[i] = { i, w, h, orig, clean, lines: r.lines, mark: r.mark, found: r.found, drop: true, scale: r.scale }; took += performance.now() - t0;
    };
    for (let i = 0; i < S.n && !S.halt; i++) { await step(i, i, S.n); if (!alive()) return; if (i === 0) { $('work').hidden = false; await show(0); } else head(); }
    for (const p of S.pages) if (S.mark && !p.mark) { await step(p.i, p.i, S.n, true); if (!alive()) return; if (S.cur === p.i) await show(p.i); }
    src.close?.(); $('prog').hidden = true; done();
  } catch (x) { if (alive()) { $('prog').hidden = true; $('err').hidden = false; $('err').textContent = '沒有完成：' + (x?.message || x); if (S.pages.length) done(); } }
}
const span = ms => ms < 50000 ? Math.max(5, Math.round(ms / 5000) * 5) + ' 秒' : Math.round(ms / 60000) + ' 分鐘';
function bar(v, t) { $('pb').value = v; $('pt').textContent = t; }
function done() {
  S.halt = false; S.ready = true; head(); AI.ready(); const P = S.pages, no = P.filter(p => p.mark && !p.found).map(p => p.i + 1), note = [];
  if (P.length < S.n) note.push(`只處理了前 ${P.length} 頁，下載的檔案也只會有這幾頁。`);
  if (S.skipped?.length) note.push(`第 ${S.skipped.join('、')} 頁沒有整頁圖片，已跳過。`);
  if (!S.mark) note.push('沒有找到右下角的 NotebookLM 或 Gemini Notebook 標記。');
  else if (no.length) note.push(`第 ${no.join('、')} 頁沒認出標記，已照其他頁的位置去掉，請看一下右下角。`);
  $('note').textContent = note.join(''); $('note').hidden = !note.length;
}

// ---- 看一頁、改一頁 ----
const todo = p => p.lines.filter(l => l.on && l.check && !l.seen).length;
function head() {
  const s = $('jump'), v = S.cur; s.replaceChildren(...S.pages.map(p => el('option', { value: p.i, textContent: `第 ${p.i + 1} 頁` + (todo(p) ? `，${todo(p)} 行要核對` : '') }))); s.value = v;
  $('prev').disabled = v < 1; $('next').disabled = v + 1 >= S.pages.length; $('save').disabled = !S.ready;
  const n = S.pages.reduce((a, p) => a + todo(p), 0); $('sum').textContent = !S.ready ? '全部頁面處理完就可以下載。' : n ? `共 ${S.pages.length} 頁，還有 ${n} 行建議核對，不核對也可以先下載。` : `共 ${S.pages.length} 頁，都好了。`;
}
let pic = null, drawing = 0;
async function show(i) {
  const p = S.pages[i]; if (!p) return; S.cur = i; S.pick = null; const k = ++drawing; head(); lens();
  const [o, c] = await Promise.all([createImageBitmap(p.orig), createImageBitmap(p.clean)]); if (k !== drawing) { o.close?.(); c.close?.(); return; }
  pic?.o.close?.(); pic?.c.close?.(); pic = { o, c }; list(p); draw(); AI.preview();
}
function compose(p, o, c) {                          // 去字後的底，加上要留作圖片的字和標記
  const cv = canvas(p.w, p.h), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, p.w, p.h);
  const keep = path => { g.save(); g.beginPath(); path(); g.clip(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(o, 0, 0, p.w, p.h); g.restore(); };
  for (const l of p.lines) if (!l.on) keep(() => { const a = l.area; g.translate(a.cx, a.cy); g.rotate(a.a); g.rect(-a.w / 2, -a.h / 2, a.w, a.h); });
  if (p.mark && !p.drop) keep(() => g.rect(p.mark.x0, p.mark.y0, p.mark.x1 - p.mark.x0, p.mark.y1 - p.mark.y0));
  return cv;
}
function draw() {
  const p = S.pages[S.cur]; if (!p || !pic) return; const cv = $('cv'), g = cv.getContext('2d'); if (cv.width !== p.w || cv.height !== p.h) { cv.width = p.w; cv.height = p.h; }
  if (S.view === 'orig') g.drawImage(pic.o, 0, 0, p.w, p.h); else { const b = compose(p, pic.o, pic.c); g.drawImage(b, 0, 0); b.width = 0; }
  if (S.view === 'done') for (const l of p.lines) if (l.on && l.text) word(g, l);
  const l = S.pick; if (l) { const a = l.area, w = Math.max(3, p.w / 400); g.save(); g.translate(a.cx, a.cy); g.rotate(a.a); g.lineWidth = w; g.strokeStyle = '#fff'; g.strokeRect(-a.w / 2 - w, -a.h / 2 - w, a.w + 2 * w, a.h + 2 * w); g.strokeStyle = '#c9184a'; g.setLineDash([w * 4, w * 2]); g.strokeRect(-a.w / 2 - w, -a.h / 2 - w, a.w + 2 * w, a.h + 2 * w); g.restore(); }
  for (const b of document.querySelectorAll('#views [data-v]')) b.setAttribute('aria-pressed', b.dataset.v === S.view);
}
function word(g, l) {                                // 預覽：字寬對齊原本的位置；改過字數就照原字距往右排
  const k = l.ink; g.save(); g.translate(k.cx, k.cy); g.rotate(k.a); g.font = `${l.bold ? 700 : 400} ${l.px}px ${FONT}`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const m = g.measureText(l.first), t = g.measureText(l.text), left = m.actualBoundingBoxLeft || 0, wide = (m.actualBoundingBoxRight || m.width) + left || 1, f = Math.min(1.15, Math.max(.8, k.w / wide)); let x = -k.w / 2 + left * f; const up = t.actualBoundingBoxAscent || l.px * .8, dn = t.actualBoundingBoxDescent || l.px * .1;
  l.runs.forEach((r, i) => { const s = l.text.slice(r.i, l.runs[i + 1]?.i); g.save(); g.translate(x, (up - dn) / 2); g.scale(f, 1); g.fillStyle = `rgb(${r.color})`; g.fillText(s, 0, 0); x += g.measureText(s).width * f; g.restore(); }); g.restore();
}
function list(p) {
  $('drop').checked = p.drop; $('dropbox').hidden = !p.mark;
  $('lines').replaceChildren(...p.lines.map((l, i) => {
    const why = l.gap?.length ? '這行可能漏了標點' : '這行可能認錯字', tag = el('span', { className: 'er sm', id: 'w' + i, textContent: why, hidden: !(l.on && l.check && !l.seen) }), box = el('input', { type: 'checkbox', checked: l.on, id: 'k' + i, ariaLabel: '轉成文字：' + l.text }), inp = el('input', { type: 'text', value: l.text, id: 't' + i, autocomplete: 'off', disabled: !l.on, ariaLabel: `第 ${i + 1} 行文字` }), row = el('div', { className: 'ln' }, box, el('div', {}, inp, tag));
    inp.setAttribute('aria-describedby', 'w' + i);
    box.onchange = () => { l.on = box.checked; inp.disabled = !l.on; tag.hidden = !(l.on && l.check && !l.seen); S.pick = l; draw(); head(); };
    inp.onfocus = () => { S.pick = l; draw(); }; inp.oninput = () => { retext(l, inp.value); draw(); }; inp.onblur = () => { if (l.check && !l.seen) { l.seen = true; tag.hidden = true; head(); } };
    return row;
  }));
  if (!p.lines.length) $('lines').append(el('p', { textContent: '這一頁沒有認到文字。' }));
}
export function retext(l, now) {                     // 改字後，顏色分段跟著移動
  const was = l.text, d = now.length - was.length; let a = 0; while (a < Math.min(was.length, now.length) && was[a] === now[a]) a++;
  if (d) { const seen = new Set(); l.runs = l.runs.map(r => ({ ...r, i: !r.i || r.i <= a ? r.i : Math.max(a, r.i + d) })).filter(r => (!r.i || r.i < now.length) && !seen.has(r.i) && seen.add(r.i)); }
  l.text = now;
}
function hit(e) {
  const p = S.pages[S.cur], r = $('cv').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * p.w, y = (e.clientY - r.top) / r.height * p.h, pad = p.w / 130;
  const l = p.lines.find(l => { const a = l.area, dx = x - a.cx, dy = y - a.cy, c = Math.cos(a.a), s = Math.sin(a.a); return Math.abs(dx * c + dy * s) < a.w / 2 + pad && Math.abs(dy * c - dx * s) < a.h / 2 + pad; });
  if (!l) return; const i = p.lines.indexOf(l), t = l.on ? $('t' + i) : $('k' + i); S.pick = l; draw(); t.focus({ preventScroll: true }); t.closest('.ln').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---- 放大鏡：不管正在看哪一種預覽，放大的都是原圖 ----
const ZOOM = 3;
function lens(e) {
  const box = $('lens'); if (!e || !pic || $('glass').getAttribute('aria-pressed') !== 'true') { box.hidden = true; return; }
  const p = S.pages[S.cur], r = $('cv').getBoundingClientRect(), vw = document.documentElement.clientWidth, W = Math.min(380, vw - 24), H = Math.round(W * .5), z = window.devicePixelRatio || 1, c = $('lenscv'), k = p.w / r.width / ZOOM, sw = W * k, sh = H * k, mid = (v, a, b) => Math.max(a, Math.min(b, v));
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { box.hidden = true; return; }
  c.width = Math.round(W * z); c.height = Math.round(H * z); c.style.width = W + 'px'; c.style.height = H + 'px';
  const x = mid((e.clientX - r.left) / r.width * p.w - sw / 2, 0, Math.max(0, p.w - sw)), y = mid((e.clientY - r.top) / r.height * p.h - sh / 2, 0, Math.max(0, p.h - sh)), f = pic.o.width / p.w, g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(pic.o, x * f, y * f, sw * f, sh * f, 0, 0, c.width, c.height); box.hidden = false;
  const gap = e.pointerType === 'touch' ? 56 : 26, up = e.clientY - H - gap; box.style.left = mid(e.clientX - W / 2, 8, vw - W - 8) + 'px'; box.style.top = (up > 4 ? up : e.clientY + gap) + 'px';
}

// ---- 下載 ----
const url64 = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
// 自己寫 PNG：畫布存檔會把透明處變成黑色，插圖邊緣會多一圈細線
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
async function png({ d, w, h }) {
  if (!window.CompressionStream) return paint({ d, w, h }).toDataURL('image/png');
  const raw = new Uint8Array((w * 4 + 1) * h); for (let y = 0; y < h; y++) { const o = y * (w * 4 + 1), s = y * w * 4; raw[o] = 1; for (let x = 0; x < w * 4; x++) raw[o + 1 + x] = d[s + x] - (x > 3 ? d[s + x - 4] : 0); }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const part = (name, data) => { const b = new Uint8Array(12 + data.length), v = new DataView(b.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = name.charCodeAt(i); b.set(data, 8); let c = -1; for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); v.setUint32(8 + data.length, ~c >>> 0); return b; };
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head.set([8, 6], 8);
  return url64(new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', z), part('IEND', new Uint8Array())], { type: 'image/png' }));
}
async function build() {
  const [run] = await Promise.all([boot(), needPpt()]), pres = new PptxGenJS(), P = S.pages; pres.defineLayout({ name: 'P', width: 13.333, height: 13.333 * P[0].h / P[0].w }); pres.layout = 'P'; pres.title = S.name;
  for (const p of P) {
    say(`正在做第 ${p.i + 1} 頁，共 ${P.length} 頁…`); const [o, c] = await Promise.all([createImageBitmap(p.orig), createImageBitmap(p.clean)]), cv = compose(p, o, c); o.close?.(); c.close?.();
    const img = $('parts').checked ? pixels(cv) : null, sp = img && await run('split', { img, scale: p.scale }), parts = []; let bg = cv;
    if (sp) { bg = paint(sp.bg); for (const q of sp.parts) { parts.push({ x: q.x, y: q.y, w: q.w, h: q.h, data: await png(q) }); } }
    addSlide(pres, { w: p.w, h: p.h, bg: await url64(await blob(bg, .92)), parts, blocks: group(p.lines, $('merge').checked) }); cv.width = 0; bg.width = 0;
  }
  say('正在打包 PowerPoint…'); return pres.write({ outputType: 'blob' });
}
// 先做好檔案、再按一次存檔：瀏覽器只准在剛按下按鈕時存檔，頁數多會來不及
let made = null; const label = () => { $('save').textContent = made ? '下載 PowerPoint' : '製作 PowerPoint'; }, stale = () => { made = null; label(); };
const store = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;
async function save() {
  $('save').disabled = true; document.body.classList.add('busy');
  try {
    if (!made) { made = await build(); label(); say('做好了，再按「下載 PowerPoint」就會存檔。', 15000); return; }
    const name = (S.name || '簡報').replace(/[\\/:*?"<>|]/g, '_') + '_可編輯.pptx';
    if (store) {
      say('正在存檔…'); const d = await store; if (!d) throw new Error('這裡不能存檔，請改用電腦或手機的瀏覽器打開這一頁。');
      try { await d.save({ filename: name, data: made }); say('已經存檔：' + name, 8000); }
      catch (x) { const c = x?.code; if (c === 'declined') say('你取消了存檔，要存的話再按一次。', 6000); else throw new Error({ host_unavailable: '這個 App 不能存檔，請改用瀏覽器打開這一頁。', too_large: '檔案太大，存不了，請分批處理。', rate_limited: '按得太快了，請等一下再按。' }[c] || '存檔沒有成功（' + (c || x?.message || x) + '）。'); }
    } else { const a = el('a', { href: URL.createObjectURL(made), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); say('已經存檔：' + name, 8000); }
  } catch (x) { say('沒有完成：' + (x?.message || x), 12000); }
  finally { document.body.classList.remove('busy'); head(); }
}

const zone = $('zone'), pickFile = $('file');
pickFile.onchange = () => { const f = [...pickFile.files]; pickFile.value = ''; S.ready = false; S.halt = false; stale(); load(f); };
addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over1'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) zone.classList.remove('over1'); });
addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over1'); const f = [...e.dataTransfer.files]; if (f.length) { S.ready = false; S.halt = false; stale(); load(f); } });
$('stop').onclick = () => { S.halt = true; $('stop').hidden = true; };
$('prev').onclick = () => show(S.cur - 1); $('next').onclick = () => show(S.cur + 1); $('jump').onchange = () => show(+$('jump').value);
for (const b of document.querySelectorAll('#views [data-v]')) b.onclick = () => { S.view = b.dataset.v; draw(); };
$('drop').onchange = () => { S.pages[S.cur].drop = $('drop').checked; draw(); };
$('cv').onpointermove = $('cv').onpointerdown = lens; $('cv').onpointerleave = $('cv').onpointercancel = () => lens(); $('cv').onpointerup = e => { if (e.pointerType !== 'mouse') lens(); }; addEventListener('scroll', () => lens(), { passive: true });
$('glass').onclick = () => { const b = $('glass'); b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); lens(); };
$('cv').onclick = hit; $('save').onclick = save; for (const t of ['input', 'change']) $('work').addEventListener(t, e => { if (e.target.closest('#ai')) return; stale(); if (t === 'change') AI.preview(); });
AI.setup({
  pages: () => S.pages.filter(Boolean), page: () => S.pages[S.cur], ready: () => !!S.ready, say, put: retext, blocks: p => flow(p.lines),
  fresh: () => { const p = S.pages[S.cur]; if (p) { list(p); draw(); } head(); stale(); AI.preview(); },
  go: async (p, l) => { if (S.cur !== p.i) await show(p.i); const i = p.lines.indexOf(l), t = l.on ? $('t' + i) : $('k' + i); S.pick = l; draw(); $('cv').scrollIntoView({ block: 'start' }); t.focus({ preventScroll: true }); t.closest('.ln').scrollIntoView({ block: 'nearest' }); }
});
