const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
function petal(g, r) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * .75, -r * .3, -r * .6, -r * .95, -r * .18, -r); g.lineTo(0, -r * .82); g.lineTo(r * .18, -r); g.bezierCurveTo(r * .6, -r * .95, r * .75, -r * .3, 0, 0); }
/* 飄落的花瓣，只在主視覺範圍內 */
if (!still) {
  const cv = document.getElementById('petals'), g = cv.getContext('2d'), fall = [];
  const step = t => {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.getBoundingClientRect().bottom > 0 && !document.hidden) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h);
      while (fall.length < Math.min(22, w / 45)) fall.push({ x: Math.random() * w * 1.2, y: Math.random() * h, r: 6 + Math.random() * 6, a: Math.random() * 7, p: Math.random() * 7, c: ['#ffe1ea', '#f9bfd1', '#f19ab7'][Math.floor(Math.random() * 3)] });
      for (const p of fall) {
        p.x += -.6 + Math.sin(t / 900 + p.p) * .4; p.y += .6; p.a += .012;
        if (p.y > h + 10 || p.x < -20) { p.x = Math.random() * w * 1.2; p.y = -10; }
        g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, .45 + Math.abs(Math.sin(t / 700 + p.p)) * .55); petal(g, p.r); g.fillStyle = p.c; g.fill(); g.restore();
      }
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

if (!globalThis.PDFLib) {   /* 舊瀏覽器讀不懂 PDF 函式庫 */
  const p = document.createElement('p'); p.className = 'old'; p.textContent = '這個瀏覽器版本太舊，PDF 工具無法使用。請更新 Chrome 或 Edge，或換一台電腦。'; p.style.cssText = 'margin:0 0 20px;padding:18px 20px;border:2px solid #b3234f;border-radius:14px;background:#fff;color:#4a0f26;font-weight:700';
  document.querySelector('main').prepend(p);
}
const MODE = 'web';   // offline：單一檔案；artifact：claude.ai 試用；web：自己的網站
const ONLINE = MODE === 'artifact';
const $ = id => document.getElementById(id);
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFHexString, PDFNumber, degrees } = PDFLib;
for (const e of document.querySelectorAll('[data-mode]')) e.hidden = !e.dataset.mode.split(' ').includes(MODE);

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const size = n => n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : Math.max(1, Math.ceil(n / 1000)) + ' KB';
let quiet = 0;
const say = (t, ms) => { clearTimeout(quiet); $('msg').textContent = t || ''; $('msg').hidden = !t; if (ms) quiet = setTimeout(say, ms); };
const tick = () => new Promise(r => setTimeout(r));
const cleanName = s => (s.replace(/\.(pdf|jpe?g|png|webp|bmp)$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || '檔案');
class Oops extends Error {}   // 訊息可以直接給使用者看

/* ---------- 讀取 PDF ---------- */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const asset = name => { const s = PDF_ASSETS[name]; if (!s) throw new Error('缺少字型資料 ' + name); return b64(s); };
class CMaps { async fetch({ name }) { return { cMapData: asset(name + '.bcmap'), isCompressed: true }; } }
class Fonts { async fetch({ filename }) { return asset(filename); } }
const view = (bytes, password) => pdfjs.getDocument({ data: bytes.slice(), password, isEvalSupported: false, useWorkerFetch: false,
  CMapReaderFactory: CMaps, StandardFontDataFactory: Fonts, cMapUrl: 'x/', cMapPacked: true, standardFontDataUrl: 'x/', verbosity: 0 }).promise;

async function openPdf(it) {
  try {
    it.pdf = await view(it.bytes, it.password);
    it.pages = it.pdf.numPages; it.state = 'ok';
  } catch (e) {
    if (e?.name === 'PasswordException') { it.state = 'locked'; it.error = e.code === 2 ? '密碼不正確，請再試一次。' : '這個 PDF 有密碼，請輸入開啟密碼。'; }
    else { it.state = 'bad'; it.error = '無法讀取，檔案可能已損壞或不是真正的 PDF。請用原本的程式打開確認，再重新存檔。'; }
  }
}

/* 頁面之間的連結會把沒選到的頁面一起帶進新檔，所以先拿掉；外部網址連結保留 */
function unlinkPages(doc) {
  for (const p of doc.getPages()) {
    for (const k of ['B', 'AA']) p.node.delete(PDFName.of(k));
    const list = p.node.lookup(PDFName.of('Annots'));
    if (!(list instanceof PDFArray)) continue;
    for (let i = list.size() - 1; i >= 0; i--) {
      const a = list.lookup(i);
      if (!(a instanceof PDFDict)) continue;
      a.delete(PDFName.of('P'));
      const act = a.lookup(PDFName.of('A'));
      const kind = act instanceof PDFDict ? String(act.lookup(PDFName.of('S'))) : '';
      if (a.has(PDFName.of('Dest')) || kind === '/GoTo') list.remove(i);
      else if (kind && kind !== '/URI') a.delete(PDFName.of('A'));
      a.delete(PDFName.of('AA'));
    }
  }
}
async function fresh(it) {
  const load = () => PDFDocument.load(it.bytes, { password: it.password ?? '', updateMetadata: false });
  let doc = await load();
  if (doc.catalog.has(PDFName.of('AcroForm'))) {   // 把填好的表單欄位固定在頁面上
    try { doc.getForm().flatten({ updateFieldAppearances: false }); } catch { doc = await load(); }
  }
  unlinkPages(doc); pruneResources(doc);
  return doc;
}
const editable = async it => it.doc ??= await fresh(it);
/* 保留原檔所有內容的版本，用在直接修改同一份 PDF 的工具 */
const whole = it => PDFDocument.load(it.bytes, { password: it.password ?? '', updateMetadata: false });
const finish = async doc => new Uint8Array(await doc.save());

/* 有些 PDF 所有頁面共用一份資源表，只取一頁也會帶走別頁的圖片，所以先移除這一頁沒用到的圖片 */
function pruneResources(doc) {
  const N = PDFName.of;
  for (const p of doc.getPages()) try {
    const res = p.node.Resources(), pics = res?.lookup(N('XObject'));
    if (!(pics instanceof PDFDict) || pics.keys().length < 2) continue;
    const c = p.node.Contents(), parts = c instanceof PDFArray ? c.asArray().map(x => doc.context.lookup(x)) : [c];
    const text = parts.map(x => new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(x).decode())).join('\n');
    const used = new Set([...text.matchAll(/\/([^\s\/<>\[\](){}%]+)\s+Do/g)].map(m => String(N(m[1]))));
    // 內嵌表單沒有自己的資源表時，可能會借用頁面的資源，這種頁面不更動
    if (pics.entries().some(([k, v]) => { const d = doc.context.lookup(v)?.dict; return used.has(String(k)) && String(d?.lookup(N('Subtype'))) === '/Form' && !d.has(N('Resources')); })) continue;
    const keep = doc.context.obj({}), next = doc.context.obj({});
    for (const [k, v] of pics.entries()) if (used.has(String(k))) keep.set(k, v);
    for (const [k, v] of res.entries()) next.set(k, v);
    next.set(N('XObject'), keep); p.node.set(N('Resources'), next);
  } catch { /* 看不懂內容時保持原樣 */ }
}

/* 只重新壓縮 PDF 裡的照片，文字維持可以選取 */
async function shrinkImages(doc, [px, q]) {
  const N = PDFName.of;
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || String(obj.dict.lookup(N('Subtype'))) !== '/Image') continue;
    const d = obj.dict, f = d.lookup(N('Filter')), filter = f instanceof PDFArray ? (f.size() === 1 ? String(f.lookup(0)) : '') : String(f);
    if (filter !== '/DCTDecode' || d.has(N('Decode'))) continue;
    let cs = d.lookup(N('ColorSpace')), n = 0;
    if (cs instanceof PDFArray && String(cs.lookup(0)) === '/ICCBased') n = cs.lookup(1)?.dict?.lookup(N('N'))?.asNumber?.();
    if (!['/DeviceRGB', '/DeviceGray'].includes(String(cs)) && n !== 3 && n !== 1) continue;
    try {
      const bmp = await createImageBitmap(new Blob([obj.contents]), { imageOrientation: 'none' }), k = Math.min(1, px / Math.max(bmp.width, bmp.height));
      const [c, g] = canvas(bmp.width * k, bmp.height * k);
      g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
      const bytes = await jpeg(c, q);
      if (bytes.length < obj.contents.length * .95) {
        const next = doc.context.obj({});
        for (const [key, v] of d.entries()) if (!['/Filter', '/DecodeParms', '/ColorSpace', '/Width', '/Height', '/Length', '/BitsPerComponent'].includes(String(key))) next.set(key, v);
        next.set(N('Filter'), N('DCTDecode')); next.set(N('ColorSpace'), N('DeviceRGB')); next.set(N('BitsPerComponent'), PDFNumber.of(8));
        next.set(N('Width'), PDFNumber.of(c.width)); next.set(N('Height'), PDFNumber.of(c.height));
        doc.context.assign(ref, PDFRawStream.of(next, bytes));
      }
      c.width = 0;
    } catch { /* 瀏覽器讀不懂的圖片保持原樣 */ }
  }
  return doc;
}

/* ---------- 照片 ---------- */
function readJpeg(b) {   // 取得拍攝方向，並移除 EXIF（含 GPS 位置）
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2, turn = 1; const keep = [b.subarray(0, 2)];
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) break;
    const len = b[i + 2] << 8 | b[i + 3], seg = b.subarray(i, i + 2 + len);
    if (m === 0xe1) {
      if (String.fromCharCode(...seg.subarray(4, 8)) === 'Exif') try {
        const v = new DataView(seg.buffer, seg.byteOffset + 10, seg.length - 10), le = v.getUint16(0) === 0x4949;
        const at = v.getUint32(4, le), n = v.getUint16(at, le);
        for (let k = 0; k < n; k++) { const o = at + 2 + k * 12; if (v.getUint16(o, le) === 0x112) turn = v.getUint16(o + 8, le); }
      } catch { /* EXIF 不完整時當作正向 */ }
    } else if (m !== 0xed && m !== 0xfe) keep.push(seg);
    i += 2 + len;
  }
  keep.push(b.subarray(i));
  const bytes = new Uint8Array(keep.reduce((s, x) => s + x.length, 0)); let o = 0;
  for (const k of keep) { bytes.set(k, o); o += k.length; }
  return { bytes, turn };
}
async function openImage(it) {
  try {
    it.bmp = await createImageBitmap(new Blob([it.bytes]), { imageOrientation: 'from-image' });
    it.pages = 1; it.state = 'ok';
  } catch {
    it.state = 'bad';
    it.error = /\.(heic|heif)$/i.test(it.name) ? '瀏覽器無法讀取 iPhone 的 HEIC 照片，請先轉存成 JPG。' : '無法讀取這張圖片，請改存成 JPG 或 PNG 再試。';
  }
}
const canvas = (w, h) => { const c = el('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return [c, g]; };
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob(async b => b ? ok(new Uint8Array(await b.arrayBuffer())) : no(new Oops('圖片太大，瀏覽器無法處理。')), 'image/jpeg', q));

/* 長邊像素與 JPEG 品質，由清楚到小 */
const LEVELS = [[2400, .82], [2000, .76], [1700, .7], [1400, .62], [1150, .54], [900, .46]];

async function imageBytes(it, lv) {
  if (lv == null) {
    const j = readJpeg(it.bytes);
    if (j?.turn === 1) return { type: 'jpg', bytes: j.bytes };
    if (it.bytes[0] === 0x89 && it.bytes[1] === 0x50) return { type: 'png', bytes: it.bytes };
  }
  const { width: w, height: h } = it.bmp, [px, q] = lv == null ? [1e9, .92] : LEVELS[lv];
  const k = Math.min(1, px / Math.max(w, h)), [c, g] = canvas(w * k, h * k);
  g.imageSmoothingQuality = 'high'; g.drawImage(it.bmp, 0, 0, c.width, c.height);
  const bytes = await jpeg(c, q); c.width = 0;
  return { type: 'jpg', bytes };
}
async function pageBytes(it, n, lv) {
  const p = await it.pdf.getPage(n + 1), rotation = (p.rotate + it.turn) % 360, one = p.getViewport({ scale: 1, rotation });
  const [px, q] = LEVELS[lv], viewport = p.getViewport({ scale: px / Math.max(one.width, one.height), rotation });
  const [c, g] = canvas(viewport.width, viewport.height);
  await p.render({ canvasContext: g, viewport }).promise;
  const bytes = await jpeg(c, q); c.width = 0; p.cleanup();
  return { bytes, w: one.width, h: one.height };
}

/* ---------- 頁碼 ---------- */
const half = s => s.replace(/[\uff10-\uff19]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[，、；;]/g, ',').replace(/[－–—~～至到]/g, '-').replace(/\s/g, '');
function ranges(text, total) {   // 回傳一段一段的頁碼（從 0 起算）
  return half(text).split(',').filter(Boolean).map(s => {
    const m = /^(\d+)(-(\d*))?$/.exec(s);
    if (!m) throw new Oops(`看不懂頁碼「${s}」，請用 1-3, 5 這種寫法。`);
    const a = +m[1], b = m[2] ? (m[3] ? +m[3] : total) : a;
    if (a < 1 || b < 1 || a > total || b > total) throw new Oops(`頁碼「${s}」超出範圍，這個檔案只有 ${total} 頁。`);
    return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => a - 1 + (b < a ? -i : i));
  });
}
const picked = it => { const r = it.range?.trim() ? ranges(it.range, it.pages).flat() : []; return r.length ? r : Array.from({ length: it.pages }, (_, i) => i); };

/* ---------- 合併 ---------- */
let uid = 0;

async function build(list, fit, img, ras, thin) {
  const out = await PDFDocument.create(), raster = new Set();
  for (const it of list) {
    const pages = picked(it);
    if (it.kind === 'pdf') {
      let shots = null;
      if (ras != null || it.broken) {
        shots = [];
        for (const n of pages) { say(`壓縮中：${it.name} 第 ${n + 1} 頁`); shots.push(await pageBytes(it, n, ras ?? 0)); }
        // 轉成圖片反而比較大時，保留原本的頁面
        if (!it.broken && shots.reduce((s, x) => s + x.bytes.length, 0) >= it.bytes.length * pages.length / it.pages) shots = null;
      }
      if (!shots) try {
        const src = thin == null ? await editable(it) : await shrinkImages(await fresh(it), LEVELS[thin]);
        for (const p of await out.copyPages(src, pages)) { if (it.turn) p.setRotation(degrees((p.getRotation().angle + it.turn) % 360)); out.addPage(p); }
        continue;
      } catch (e) {
        console.warn(e); it.broken = true; shots = [];
        for (const n of pages) shots.push(await pageBytes(it, n, ras ?? 0));
      }
      raster.add(it.name);
      for (const s of shots) out.addPage([s.w, s.h]).drawImage(await out.embedJpg(s.bytes), { x: 0, y: 0, width: s.w, height: s.h });
    } else {
      const { type, bytes } = await imageBytes(it, img), pic = await (type === 'png' ? out.embedPng(bytes) : out.embedJpg(bytes));
      const side = it.turn % 180 !== 0, w = side ? pic.height : pic.width, h = side ? pic.width : pic.height;
      const box = w > h ? [841.89, 595.28] : [595.28, 841.89], pad = fit === 'a4' ? 24 : 0;
      const k = Math.min((box[0] - 2 * pad) / w, (box[1] - 2 * pad) / h), W = w * k, H = h * k;
      const page = out.addPage(fit === 'a4' ? box : [W, H]), x = (page.getWidth() - W) / 2, y = (page.getHeight() - H) / 2;
      const at = { 0: [x, y], 90: [x, y + H], 180: [x + W, y + H], 270: [x + W, y] }[it.turn];
      page.drawImage(pic, { x: at[0], y: at[1], width: pic.width * k, height: pic.height * k, rotate: degrees(-it.turn) });
    }
    await tick();
  }
  return { bytes: await out.save(), raster: [...raster], img, ras, thin };
}
async function merge(list, fit, limit) {
  let best = await build(list, fit, null, null);
  if (!limit || best.bytes.length <= limit) return best;
  const pdf = list.some(i => i.kind === 'pdf');
  const tries = !pdf ? LEVELS.map((_, i) => [i]) : [...[0, 1, 2, 3, 4].map(i => [i, null, i]), ...LEVELS.map((_, i) => [Math.max(2, i), i])];
  for (const [a, b = null, c = null] of tries) {
    say('壓縮中，請不要切換到其他分頁…');
    const r = await build(list, fit, a, b, c);
    if (r.bytes.length < best.bytes.length) best = r;
    if (r.bytes.length <= limit) break;
  }
  return best;
}

/* ---------- 存檔 ---------- */
const dl = ONLINE ? globalThis.claude?.use('downloads').catch(() => null) : null;
const TYPES = { pdf: 'application/pdf', zip: 'application/zip', jpg: 'image/jpeg', png: 'image/png', md: 'text/markdown', txt: 'text/plain' };
const type = n => TYPES[n.split('.').pop()] || 'application/octet-stream';
async function save(filename, bytes) {
  const data = new Blob([bytes], { type: type(filename) });
  if (!ONLINE) {
    const a = el('a', { href: URL.createObjectURL(data), download: filename }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return say(`已送到瀏覽器的下載項目：${filename}`, 6000);
  }
  const d = await dl;
  if (!d) return say('這個畫面不支援存檔。請在瀏覽器登入 claude.ai 後開啟此頁，或改用單機版。');
  try { await d.save({ filename, data }); say(`已存檔：${filename}`, 6000); }
  catch (e) { say(e.code === 'declined' ? '已取消存檔。' : e.code === 'rate_limited' ? '存檔視窗已經開啟，或剛才按太多次，請稍等再試。' : `線上試用版無法存檔（${e.code || '原因不明'}），請改用單機版。`); }
}

/* ---------- 縮圖 ---------- */
let queue = Promise.resolve();
const drawPage = (pdf, n, box, turn = 0, px = 150) => queue = queue.then(async () => {
  if (!box.isConnected) return;
  const p = await pdf.getPage(n), rotation = (p.rotate + turn) % 360, v = p.getViewport({ scale: 1, rotation });
  const viewport = p.getViewport({ scale: px * 1.5 / Math.max(v.width, v.height), rotation }), [c, g] = canvas(viewport.width, viewport.height);
  await p.render({ canvasContext: g, viewport }).promise; box.prepend(c);
}).catch(e => console.warn(e));
const seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); e.target.draw(); } }, { rootMargin: '200px' });
const lazy = (box, draw) => { box.draw = draw; seen.observe(box); };
function thumb(it) {
  const box = el('div', { className: 'pic' });
  if (it.state === 'ok') lazy(box, () => {
    if (it.kind === 'pdf') return drawPage(it.pdf, 1, box, it.turn, 84);
    const { width: w, height: h } = it.bmp, k = 168 / Math.max(w, h), side = it.turn % 180 !== 0, [c, g] = canvas((side ? h : w) * k, (side ? w : h) * k);
    g.translate(c.width / 2, c.height / 2); g.rotate(it.turn * Math.PI / 180); g.drawImage(it.bmp, -w * k / 2, -h * k / 2, w * k, h * k); box.append(c);
  });
  return box;
}


/* ---------- 在 PDF 頁面上加內容 ---------- */
const N = PDFName.of;
const png = c => new Promise(ok => c.toBlob(async b => ok(new Uint8Array(await b.arrayBuffer())), 'image/png'));
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC","WenQuanYi Zen Hei",sans-serif';
const viewOf = async (it, n) => (await it.pdf.getPage(n + 1)).getViewport({ scale: 1 });
/* r 是相對於畫面頁面的比例；旋轉過或裁切過的頁面也能對準 */
function stamp(page, vp, image, r) {
  const at = (x, y) => vp.convertToPdfPoint(x * vp.width, y * vp.height), o = at(r.x, r.y + r.h), b = at(r.x + r.w, r.y + r.h), t = at(r.x, r.y);
  const name = page.node.newXObject('Add', image.ref);
  page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(b[0] - o[0], b[1] - o[1], t[0] - o[0], t[1] - o[1], o[0], o[1]), PDFLib.drawObject(name), PDFLib.popGraphicsState());
}
function textCanvas(text, { size: pt = 14, color = '#000', bold = false, k = 4 }) {
  const rows = String(text).split('\n'), font = `${bold ? '700' : '400'} ${pt * k}px ${FONT}`, m = document.createElement('canvas').getContext('2d'); m.font = font;
  const w = Math.max(1, ...rows.map(s => m.measureText(s).width)) + pt * k * .2, h = rows.length * pt * k * 1.35;
  const c = el('canvas', { width: Math.ceil(w), height: Math.ceil(h) }), g = c.getContext('2d'); g.font = font; g.fillStyle = color; g.textBaseline = 'middle';
  rows.forEach((s, i) => g.fillText(s, pt * k * .1, (i + .5) * pt * k * 1.35));
  return { c, w: c.width / k, h: c.height / k };
}
/* 整頁轉成圖片；paint 可以在圖片上再畫東西 */
async function flatPage(it, n, px, q, paint) {
  const p = await it.pdf.getPage(n + 1), one = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: px / Math.max(one.width, one.height) }), [c, g] = canvas(viewport.width, viewport.height);
  await p.render({ canvasContext: g, viewport }).promise; paint?.(g, c.width, c.height);
  return { c, w: one.width, h: one.height, bytes: q && await jpeg(c, q) };
}
async function flatPdf(it, px, q, paint) {
  const out = await PDFDocument.create();
  for (let n = 0; n < it.pages; n++) {
    say(`處理中：第 ${n + 1} / ${it.pages} 頁`);
    const s = await flatPage(it, n, px, q, (g, w, h) => paint?.(g, w, h, n)); s.c.width = 0;
    out.addPage([s.w, s.h]).drawImage(await out.embedJpg(s.bytes), { x: 0, y: 0, width: s.w, height: s.h });
  }
  return finish(out);
}

/* ---------- 讀出文字與位置 ---------- */
const cjk = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
const glue = (a, b) => !a || !b || cjk.test(a.at(-1)) || cjk.test(b[0]) || /\s$/.test(a) ? a + b : a + ' ' + b;
async function linesOf(it, n) {
  const p = await it.pdf.getPage(n + 1), vp = p.getViewport({ scale: 1 }), tc = await p.getTextContent(), all = [];
  for (const i of tc.items) {
    if (!i.str?.trim()) continue;
    const t = pdfjs.Util.transform(vp.transform, i.transform), h = Math.hypot(t[2], t[3]);
    if (Math.abs(t[1]) > Math.abs(t[0])) continue;   // 直排或轉向的文字不處理
    all.push({ s: i.str, x: t[4], y: t[5], w: i.width, h });
  }
  all.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const i of all) { const r = rows.findLast(r => Math.abs(r.y - i.y) < Math.max(r.h, i.h) * .5); r ? (r.items.push(i), r.h = Math.max(r.h, i.h)) : rows.push({ y: i.y, h: i.h, items: [i] }); }
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x); r.segs = [];
    for (const i of r.items) i.s = i.s.replace(/[\u2e80-\u2fdf\uf900-\ufaff]/g, c => c.normalize('NFKC'));   // 有些 PDF 會把常用字存成部首字元
    for (const i of r.items) { const s = r.segs.at(-1), gap = s ? i.x - s.x1 : 1e9; if (s && gap < r.h * 1.1) { s.s = gap > r.h * .18 ? glue(s.s, i.s) : s.s + i.s; s.x1 = i.x + i.w; } else r.segs.push({ s: i.s, x0: i.x, x1: i.x + i.w }); }
    r.text = r.segs.map(s => s.s.trim()).reduce((a, b) => a + '  ' + b); r.x0 = r.segs[0].x0; r.x1 = r.segs.at(-1).x1;
  }
  return { rows, w: vp.width, h: vp.height };
}
const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 12;
const bullet = /^([•●○■□◆※▪–-]|[(（]?[0-9０-９一二三四五六七八九十]{1,3}[.、)）．])\s*/;
function paragraphs({ rows }, body) {
  const right = Math.max(0, ...rows.map(r => r.x1)), out = [];
  rows.forEach((r, i) => {
    const b = rows[i - 1], p = out.at(-1), head = r.h > body * 1.22 && r.text.length < 60;
    if (p && b && r.segs.length < 2 && b.segs.length < 2 && !head && !p.head && r.y - b.y < r.h * 2 && b.x1 > right - r.h * 3 && !bullet.test(r.text) && Math.abs(r.h - b.h) < 1.5) p.text = glue(p.text, r.text);
    else out.push({ text: r.text, h: r.h, head });
  });
  return out;
}
async function readAll(it) {
  const pages = []; for (let n = 0; n < it.pages; n++) { say(`讀取文字：第 ${n + 1} / ${it.pages} 頁`); pages.push(await linesOf(it, n)); }
  const body = median(pages.flatMap(p => p.rows.flatMap(r => Array(Math.ceil(r.text.length / 10)).fill(r.h))));
  return { pages, body, empty: pages.filter(p => !p.rows.length).length };
}
const scanned = t => t.empty ? [`有 ${t.empty} 頁沒有文字，可能是掃描檔。請先用「文字辨識 OCR」處理，再回來轉換。`] : [];

/* ---------- 轉成其他格式 ---------- */
async function toWord(it) {
  const t = await readAll(it), D = docxLib, kids = [];
  for (const [n, p] of t.pages.entries()) {
    const brk = n > 0;
    if (!p.rows.length) {
      const s = await flatPage(it, n, 1600, .8), k = Math.min(600 / s.w, 860 / s.h); s.c.width = 0;
      kids.push(new D.Paragraph({ pageBreakBefore: brk, children: [new D.ImageRun({ type: 'jpg', data: s.bytes, transformation: { width: Math.round(s.w * k), height: Math.round(s.h * k) } })] }));
    } else paragraphs(p, t.body).forEach((x, i) => kids.push(new D.Paragraph({ pageBreakBefore: brk && !i, heading: x.head ? (x.h > t.body * 1.6 ? D.HeadingLevel.HEADING_1 : D.HeadingLevel.HEADING_2) : undefined, spacing: { after: 120, line: 320 }, children: [new D.TextRun({ text: x.text, bold: x.head || undefined, color: '000000', size: Math.max(16, Math.min(56, Math.round(x.h * 2))), font: { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: 'Microsoft JhengHei' } })] })));
  }
  const doc = new D.Document({ sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: kids }] });
  return { ext: 'docx', bytes: new Uint8Array(await (await D.Packer.toBlob(doc)).arrayBuffer()), notes: scanned(t) };
}
async function toSlides(it) {
  const deck = new PptxGenJS(), one = await viewOf(it, 0), W = 13.333, H = W * one.height / one.width;
  deck.defineLayout({ name: 'P', width: W, height: H }); deck.layout = 'P';
  for (let n = 0; n < it.pages; n++) {
    say(`轉換中：第 ${n + 1} / ${it.pages} 頁`);
    const s = await flatPage(it, n, 2200), k = Math.min(W / s.w, H / s.h), w = s.w * k, h = s.h * k, slide = deck.addSlide();
    slide.addImage({ data: s.c.toDataURL('image/jpeg', .86), x: (W - w) / 2, y: (H - h) / 2, w, h }); s.c.width = 0;
    const text = (await linesOf(it, n)).rows.map(r => r.text).join('\n'); if (text) slide.addNotes(text);
  }
  return { ext: 'pptx', bytes: new Uint8Array(await deck.write({ outputType: 'arraybuffer' })) };
}
const xml = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const colName = i => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
function workbook(sheets) {
  const e = s => fflate.strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s), R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const cell = (v, c, r) => v === '' ? '' : /^-?(0|[1-9]\d{0,2}(,\d{3})+|[1-9]\d{0,13})(\.\d+)?$/.test(v) ? `<c r="${colName(c)}${r}"><v>${v.replace(/,/g, '')}</v></c>` : `<c r="${colName(c)}${r}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  return fflate.zipSync({
    '[Content_Types].xml': e(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': e(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': e(`<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sheets.map((_, i) => `<sheet name="第${i + 1}頁" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': e(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
    ...Object.fromEntries(sheets.map((rows, i) => [`xl/worksheets/sheet${i + 1}.xml`, e(`<worksheet xmlns="${M}"><sheetFormatPr defaultRowHeight="16"/><cols><col min="1" max="40" width="18" customWidth="1"/></cols><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, c) => cell(v, c, y + 1)).join('')}</row>`).join('')}</sheetData></worksheet>`)]))
  });
}
function table({ rows }) {   // 用每列文字的左右範圍推測欄位
  const cols = [];
  for (const s of rows.filter(r => r.segs.length > 1).flatMap(r => r.segs)) {
    const hit = cols.filter(c => s.x0 < c[1] - 1 && s.x1 > c[0] + 1);
    if (hit.length) { hit[0][0] = Math.min(s.x0, ...hit.map(c => c[0])); hit[0][1] = Math.max(s.x1, ...hit.map(c => c[1])); hit.slice(1).forEach(c => cols.splice(cols.indexOf(c), 1)); } else cols.push([s.x0, s.x1]);
  }
  cols.sort((a, b) => a[0] - b[0]);
  return rows.map(r => {
    if (r.segs.length < 2 || !cols.length) { const c = Math.max(0, cols.findIndex(c => r.segs[0].x0 >= c[0] - 2 && r.segs[0].x1 <= c[1] + 2)); return [...Array(c).fill(''), r.text]; }
    const out = Array(cols.length).fill(''); for (const s of r.segs) { const c = cols.findIndex(c => s.x0 < c[1] && s.x1 > c[0]); out[c] = glue(out[c], s.s.trim()); } return out;
  });
}
async function toExcel(it) { const t = await readAll(it); return { ext: 'xlsx', bytes: workbook(t.pages.map(table)), notes: scanned(t) }; }
async function toMarkdown(it) {
  const t = await readAll(it);
  const text = t.pages.map(p => paragraphs(p, t.body).map(x => x.head ? (x.h > t.body * 1.6 ? '# ' : '## ') + x.text : x.text.replace(/^[•●○■□◆▪]\s*/, '- ')).join('\n\n')).join('\n\n---\n\n');
  return { ext: 'md', bytes: fflate.strToU8(text + '\n'), notes: scanned(t) };
}

/* ---------- 文字辨識 ---------- */
let reader = null, onRead = null;
function script(src) { return new Promise((ok, no) => document.head.append(el('script', { src, onload: ok, onerror: () => no(new Oops('辨識元件載入失敗，請重新整理後再試。')) }))); }
async function ocrWorker() {
  if (reader) return reader;
  say('準備文字辨識，第一次會比較久…');
  if (!globalThis.OCR) await script('ocr.js');
  const url = URL.createObjectURL(new Blob([OCR.core, '\n;', OCR.worker], { type: 'text/javascript' }));
  return reader = await Tesseract.createWorker([{ code: 'chi_tra', data: b64(OCR.chi_tra) }, { code: 'eng', data: b64(OCR.eng) }], 1, { workerPath: url, workerBlobURL: false, corePath: 'core.js', cacheMethod: 'none', logger: m => m.status === 'recognizing text' && onRead?.(m.progress) });
}
/* 看不見但可搜尋的文字層，字型採用 Tesseract 的無字形字型 */
function ghostFont(doc) {
  const x = doc.context, put = (d, b) => x.register(x.flateStream(b, d)), map = new Uint8Array(131072); for (let i = 1; i < map.length; i += 2) map[i] = 1;
  const file = put({ Length1: 572 }, b64(OCR.font)), gid = put({}, map);
  const uni = put({}, fflate.strToU8('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n1 beginbfrange\n<0000> <FFFF> <0000>\nendbfrange\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'));
  const desc = x.register(x.obj({ Type: 'FontDescriptor', FontName: 'GlyphLessFont', Flags: 5, FontBBox: [0, 0, 500, 1000], ItalicAngle: 0, Ascent: 1000, Descent: -1, CapHeight: 1000, StemV: 80, FontFile2: file }));
  const cid = x.register(x.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'GlyphLessFont', CIDToGIDMap: gid, CIDSystemInfo: { Registry: PDFLib.PDFString.of('Adobe'), Ordering: PDFLib.PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: desc, DW: 500 }));
  return x.register(x.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'GlyphLessFont', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: uni }));
}
async function ocr(it, { skip }) {
  const w = await ocrWorker(), doc = await whole(it), font = ghostFont(doc), O = PDFLib.PDFOperator, texts = []; let done = 0, old = 0;
  for (let n = 0; n < it.pages; n++) {
    if (skip && (await linesOf(it, n)).rows.reduce((s, r) => s + r.text.length, 0) > 30) { old++; texts.push(''); continue; }
    const s = await flatPage(it, n, 2600), vp = await viewOf(it, n), k = s.c.width / vp.width;
    onRead = p => say(`辨識中：第 ${n + 1} / ${it.pages} 頁，${Math.round(p * 100)}%`);
    const { data } = await w.recognize(s.c, {}, { blocks: true, text: true }); s.c.width = 0; done++;
    const page = doc.getPages()[n], name = page.node.newFontDictionary('Ocr', font), ops = [PDFLib.pushGraphicsState(), O.of('BT'), O.of('Tr', [PDFNumber.of(3)])], lines = [];
    for (const l of (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines)) {
      const run = [];
      for (const v of l.words) { const t = v.text.trim(); if (!t) continue; const r = run.at(-1); r && cjk.test(r.t.at(-1)) && cjk.test(t[0]) ? (r.t += t, r.x1 = v.bbox.x1) : run.push({ t, x0: v.bbox.x0, x1: v.bbox.x1 }); }
      lines.push(run.map(r => r.t).join(' '));
      const y1 = l.bbox.y1 / k, h = Math.max(4, (l.bbox.y1 - l.bbox.y0) / k * .9);
      run.forEach((r, i) => {
        const a = vp.convertToPdfPoint(r.x0 / k, y1), b = vp.convertToPdfPoint(r.x1 / k, y1), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, c = (b[0] - a[0]) / len, d = (b[1] - a[1]) / len;
        const t = r.t + (run[i + 1] ? ' ' : ''), hex = [...Array(t.length)].map((_, j) => t.charCodeAt(j).toString(16).padStart(4, '0')).join('');
        ops.push(O.of('Tf', [name, PDFNumber.of(h)]), O.of('Tz', [PDFNumber.of(100 * len / (r.t.length * h * .5))]), O.of('Tm', [c, d, -d, c, a[0], a[1]].map(v => PDFNumber.of(v))), O.of('Tj', [PDFHexString.of(hex)]));
      });
    }
    page.pushOperators(...ops, O.of('ET'), PDFLib.popGraphicsState()); texts.push(lines.join('\n'));
  }
  onRead = null;
  if (!done) throw new Oops('每一頁都已經有文字，不需要辨識。若仍要重做，請取消「略過已有文字的頁面」。');
  return { doc, text: texts.join('\n\n'), old };
}

/* ---------- 掃描效果 ---------- */
async function scanLook(it, look) {
  if (look === 'none') return it;
  const { width: W, height: H } = it.bmp, k = Math.min(1, 2400 / Math.max(W, H)), [c, g] = canvas(W * k, H * k); g.drawImage(it.bmp, 0, 0, c.width, c.height);
  const s = Math.max(c.width, c.height) / 48, [b, bg] = canvas(c.width / s, c.height / s); bg.imageSmoothingQuality = 'high'; bg.filter = 'blur(1.5px)'; bg.drawImage(c, 0, 0, b.width, b.height);
  const [u, ug] = canvas(c.width, c.height); ug.imageSmoothingQuality = 'high'; ug.drawImage(b, 0, 0, u.width, u.height);
  const im = g.getImageData(0, 0, c.width, c.height), a = im.data, l = ug.getImageData(0, 0, c.width, c.height).data;
  for (let i = 0; i < a.length; i += 4) {
    let v = [0, 1, 2].map(j => Math.min(255, a[i + j] / Math.max(40, l[i + j]) * 255));
    if (look !== 'color') { const y = v[0] * .3 + v[1] * .59 + v[2] * .11; v = [y, y, y]; }
    for (let j = 0; j < 3; j++) a[i + j] = look === 'bw' ? (v[j] < 205 ? 0 : 255) : Math.max(0, Math.min(255, (v[j] - 60) * 1.45));
  }
  g.putImageData(im, 0, 0); u.width = b.width = 0;
  const bytes = await jpeg(c, .9), bmp = await createImageBitmap(c); c.width = 0;
  return { ...it, bytes, bmp };
}

/* ---------- 頁面編輯器：左側工具列、上方設定列、中間頁面 ---------- */
const MARKS = {   // 名稱、快捷鍵、圖示、滑鼠移過去的說明
  select: ['選取', 'V', 'M6 3l12 9-5.500 1.200L16 20l-2.600 1.100-3.400-6.700L6 18z', '移動、縮放或刪除已加上的東西'],
  text: ['加入文字', 'T', 'M5 7V4h14v3M12 4v16M9 20h6', '在頁面上點一下就能打字'],
  mark: ['螢光筆', 'H', 'M8 14l8-10 4 3-7 10H9zM9 17l-2 3H4l2.500-4M13 21h7', '拖曳標出重點'],
  ink: ['手寫', 'D', 'M4 20l1.500-5L16 4.500l3.500 3.500L9 18.500zM14 6.500l3.500 3.500', '用滑鼠或手寫筆畫線'],
  rect: ['方框', 'R', 'M4 6h16v12H4z', '可選空心或實心'],
  oval: ['圓框', 'O', 'M12 5.500c5 0 8.500 3 8.500 6.500s-3.500 6.500-8.500 6.500S3.500 15.500 3.500 12 7 5.500 12 5.500z', '可選空心或實心'],
  line: ['直線', 'L', 'M5 19L19 5', '按住 Shift 可畫水平或垂直線'],
  arrow: ['箭頭', 'A', 'M5 19L19 5M10 5h9v9', '從起點拖曳到要指的地方'],
  check: ['打勾', 'C', 'M4 13l5 5L20 6', '在頁面上點一下放上勾號'],
  image: ['加入圖片', 'I', 'M4 5h16v14H4zM4 16l5-5 4 4 3-2 4 3M15 9h1', '從這台電腦選一張圖片'],
  sign: ['簽名', 'S', 'M3 18c4-9 7-12 8-9s-5 9-2 9 3-4 5-4 1 3 6 2M4 21h16', '手寫、打字或用簽名圖片'],
  mosaic: ['馬賽克', 'M', 'M4 4h16v16H4zM9.300 4v16M14.700 4v16M4 9.300h16M4 14.700h16M5 5l3 3M10.500 10.500l3 3M16 16l3 3M16 5l3 3M5 16l3 3', '遮住個資，存檔後無法還原'],
  black: ['塗黑', 'B', 'M4 7h16v10H4zM5 9h14M5 11h14M5 13h14M5 15h14', '用黑色蓋掉個資，存檔後無法還原'],
  crop: ['框選範圍', 'K', 'M7 3v14h14M3 7h14v14', '拖曳框出要保留的範圍']
};
const HIDE = ['mosaic', 'black'], SHAPE = ['rect', 'oval'], LINES = ['line', 'arrow'], SCALE = ['text', 'image'], SWATCH = ['#c2185b', '#d32f2f', '#1a5fb4', '#1b7f4b', '#ffd400', '#222222', '#ffffff'];
const seeded = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const canvasOf = (w, h) => el('canvas', { width: Math.round(w), height: Math.round(h) });
const secret = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
/* 只取每格的平均顏色，再把格子隨機打散並加雜訊，所以無法從馬賽克推回原本的字 */
function mosaic(src, x, y, w, h, cell, rnd) {
  const cols = Math.max(1, Math.round(w / cell)), rows = Math.max(1, Math.round(h / cell)), [s, g] = canvas(cols, rows); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, cols, rows); g.drawImage(src, x, y, w, h, 0, 0, cols, rows);
  const im = g.getImageData(0, 0, cols, rows), a = im.data, n = cols * rows;
  for (let i = n - 1; i >= 0; i--) { const j = Math.floor(rnd() * (i + 1)), dim = rnd() * 60; for (let c = 0; c < 3; c++) { const t = a[i * 4 + c]; a[i * 4 + c] = a[j * 4 + c] - dim; a[j * 4 + c] = t; } a[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); const [c, d] = canvas(Math.max(1, w), Math.max(1, h)); d.imageSmoothingEnabled = false; d.drawImage(s, 0, 0, c.width, c.height); return c;
}
function paintMark(o, W, H, k, base) {
  const w = Math.max(2, o.w * W * k), h = Math.max(2, o.h * H * k);
  if (o.type === 'mosaic') { const q = base.width / W; return mosaic(base, o.x * base.width, o.y * base.height, Math.max(1, o.w * base.width), Math.max(1, o.h * base.height), o.cell * q, seeded(o.seed)); }
  const c = el('canvas', { width: Math.ceil(w), height: Math.ceil(h) }), g = c.getContext('2d'), L = (o.line || 0) * k; g.strokeStyle = g.fillStyle = o.color || '#000'; g.lineWidth = L; g.lineCap = g.lineJoin = 'round';
  if (o.type === 'text') { const t = textCanvas(o.text, { ...o, k }); g.drawImage(t.c, 0, 0, w, h); }
  else if (o.type === 'image') g.drawImage(o.pic, 0, 0, w, h);
  else if (SHAPE.includes(o.type)) { const p = o.fill ? 0 : L / 2; g.lineJoin = 'miter'; g.globalAlpha = o.fill ? o.op : 1; g.beginPath(); if (o.type === 'rect') g.rect(p, p, Math.max(0, w - 2 * p), Math.max(0, h - 2 * p)); else g.ellipse(w / 2, h / 2, Math.max(0, w / 2 - p), Math.max(0, h / 2 - p), 0, 0, 7); o.fill ? g.fill() : g.stroke(); }
  else if (o.type === 'mark') { g.globalAlpha = .38; g.fillRect(0, 0, w, h); }
  else if (o.type === 'black') { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
  else if (o.type === 'ink') { g.beginPath(); o.pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * h)); g.stroke(); }
  else if (LINES.includes(o.type)) {
    const [x1, y1, x2, y2] = o.ends.map((v, i) => i % 2 ? (v - o.y) * H * k : (v - o.x) * W * k), a = Math.atan2(y2 - y1, x2 - x1), r = o.type === 'arrow' ? Math.min(head(o) * k, Math.hypot(x2 - x1, y2 - y1)) : 0;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(a) * r * .7, y2 - Math.sin(a) * r * .7); g.stroke();
    if (r) { g.beginPath(); g.moveTo(x2, y2); for (const d of [.42, -.42]) g.lineTo(x2 - Math.cos(a + d) * r, y2 - Math.sin(a + d) * r); g.fill(); }
  }
  return c;
}
const head = o => 6 + o.line * 3;
/* 把加上的東西直接畫進圖片；馬賽克和塗黑會換掉底下的像素 */
function paintAll(g, W, H, vp, list) {
  for (const b of list || []) {
    if (b.type === 'crop') continue;
    if (HIDE.includes(b.type)) { const x = Math.floor(b.x * W), y = Math.floor(b.y * H), w = Math.ceil((b.x + b.w) * W) - x, h = Math.ceil((b.y + b.h) * H) - y; if (b.type === 'black') { g.fillStyle = '#000'; g.fillRect(x, y, w, h); } else g.drawImage(mosaic(g.canvas, x, y, w, h, b.cell * W / vp.width, secret), x, y, w, h); }
    else g.drawImage(paintMark(b, vp.width, vp.height, W / vp.width), b.x * W, b.y * H, b.w * W, b.h * H);
  }
}
/* 有馬賽克或塗黑時，整份先轉成圖片再遮，原本的文字和影像不會留在新檔案裡 */
function editRun(tag, empty) {
  return async ([it], o, objs) => {
    const all = objs.flatMap(a => a || []); if (!all.length) throw new Oops(empty); const name = `${cleanName(it.name)}_${tag}.pdf`;
    if (all.some(b => HIDE.includes(b.type))) {
      const vps = []; for (let n = 0; n < it.pages; n++) vps.push(await viewOf(it, n));
      const bytes = await flatPdf(it, 2600, .9, (g, W, H, n) => paintAll(g, W, H, vps[n], objs[n]));
      return { files: [[name, bytes]], notes: ['整份已轉成圖片，馬賽克和塗黑底下的內容已經刪除，無法還原。文字也不能再選取，需要搜尋時可以再做「文字辨識 OCR」。', '請逐頁檢查，確認每一處個資都有遮到。檔名如果含有個資，也請一併修改。'] };
    }
    const doc = await whole(it);
    for (const [n, list] of objs.entries()) for (const b of list || []) { const vp = await viewOf(it, n); stamp(doc.getPages()[n], vp, await doc.embedPng(await png(paintMark(b, vp.width, vp.height, 3))), b); }
    return { files: [[name, await finish(doc)]], notes: all.some(b => SHAPE.includes(b.type) && b.fill) ? ['實心圖形只是蓋在上面，底下的文字仍可能被複製出來。如果是要遮個資，請改用「馬賽克」或「塗黑」。'] : [] };
  };
}
function toolIcon(id, d = MARKS[id][2]) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; }
function stage(it, tool, box, changed) {
  const objs = [], many = tool.marks.length > 1, first = tool.marks[0], cache = new WeakMap();
  const pen = { text: { size: 16, color: '#222222', bold: false }, check: { size: 20, color: '#c2185b' }, mark: { color: '#ffd400' }, ink: { color: '#1a5fb4', line: 2.5 }, rect: { color: '#c2185b', line: 2.5, fill: false, op: 1 }, oval: { color: '#c2185b', line: 2.5, fill: false, op: 1 }, line: { color: '#c2185b', line: 2.5 }, arrow: { color: '#c2185b', line: 2.5 }, mosaic: { cell: 10 }, black: {}, crop: { ratio: 0 } }; let zoomed = false;
  let n = 0, mode = tool.id === 'edit' || tool.id === 'image' || first === 'sign' ? 'select' : first, sel = null, vp, base, z = 1, run = 0, shown = '', typing = null, tap = {}, at = 0; const states = [{ l: [], src: it.src }], flat = tool.id === 'image', wide = tool.id === 'edit' || flat;
  const here = () => objs[n] ||= [], idle = () => mode === 'select';
  const props = el('div', { className: 'eprops' }), hint = el('div', { className: 'ehint' }), rail = el('div', { className: 'rail', role: 'toolbar', ariaLabel: '編輯工具', ariaOrientation: 'vertical' }), panel = el('div', { className: 'panel', hidden: true }), sheet = el('div', { className: 'sheet' }), desk = el('div', { className: 'desk' }, sheet), tag = el('div', { className: 'etag', role: 'tooltip', hidden: true });
  const small = (t, title, id, onclick) => { const b = el('button', { id, onclick, title }, t.length > 2 ? toolIcon(null, t) : t); b.setAttribute('aria-label', title); return b; };
  const pageNo = el('input', { type: 'number', min: 1, max: it.pages, id: 'pgn', ariaLabel: '頁碼' }), pct = el('span', { className: 'pct' });
  pageNo.onchange = () => go(Math.max(1, Math.min(it.pages, Math.round(+pageNo.value) || 1)) - 1);
  const acts = el('div', { className: 'eacts' }, small('M9 7L4 12l5 5M4 12h10a5.500 5.500 0 0 1 0 8h-2', '復原（Ctrl+Z）', 'eun', () => step(-1)), small('M15 7l5 5-5 5M20 12H10a5.500 5.500 0 0 0 0 8h2', '重做（Ctrl+Y）', 'ere', () => step(1)), small('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', '刪除選取的東西（Delete）', 'del', () => remove())), views = el('div', { className: 'eacts' }, el('span', { className: 'grp' }, small('−', '縮小', 'zo', () => zoom(z / 1.25)), pct, small('+', '放大', 'zi', () => zoom(z * 1.25)), small('M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3', '讓頁面符合視窗寬度', 'zf', () => zoom(fit()))), el('span', { className: 'grp' }, small('‹', '上一頁', 'pv', () => go(n - 1)), pageNo, `/ ${it.pages}`, small('›', '下一頁', 'nx', () => go(n + 1))));

  /* 復原與重做 */
  const snap = () => objs.map(l => (l || []).map(b => ({ ...b })));
  const commit = () => { states.length = at + 1; states.push({ l: snap(), src: it.src }); at++; trimStates(); changed(); paint(); };
  const trimStates = () => { const all = [...new Set(states.map(s => s.src))]; while (all.length > 6 && states[0].src === all[0] && at > 0) { while (states[0].src === all[0]) { states.shift(); at--; } all.shift(); } };
  const step = d => { if (typing) typing(); if (at + d < 0 || at + d >= states.length) return; at += d; objs.length = 0; for (const l of states[at].l) objs.push((l || []).map(b => ({ ...b }))); sel = null; changed(); if (it.src !== states[at].src) { it.src = states[at].src; reload(); } else paint(); };
  const noCrop = () => { const k = here().findIndex(b => b.type === 'crop'); if (k >= 0) here().splice(k, 1); };
  /* 圖片專用：換一張底圖，已加上的東西先畫進圖片 */
  const baked = () => { if (typing) typing(); noCrop(); const c = canvasOf(it.src.width, it.src.height), g = c.getContext('2d'); g.drawImage(it.src, 0, 0); paintAll(g, c.width, c.height, vp, here()); return c; };
  const swap = async c => { objs.length = 0; it.src = c; sel = null; states.length = at + 1; states.push({ l: [], src: c }); at++; trimStates(); mode = 'select'; changed(); await reload(); };
  const reload = async () => { zoomed = false; await go(0); };
  const keepRatio = (b, h = 'se') => { const q = +pen.crop.ratio; if (!flat || !q || b.type !== 'crop') return; let w = b.w * vp.width, H = w / q; const right = b.x + b.w, low = b.y + b.h, roomH = (h.includes('n') ? low : 1 - b.y) * vp.height; if (H > roomH) { H = roomH; w = H * q; } b.w = w / vp.width; b.h = H / vp.height; if (h.includes('w')) b.x = right - b.w; if (h.includes('n')) b.y = low - b.h; };
  const api = { baked, swap, panel };
  const add = b => { noCrop(); here().push(b); sel = b; commit(); };
  const remove = () => { if (!sel) return; here().splice(here().indexOf(sel), 1); sel = null; commit(); };
  const drop = (c, w, extra) => { const W = Math.min(w, vp.width * .8), H = W * c.height / c.width, d = desk.getBoundingClientRect(), s = sheet.getBoundingClientRect(), cy = Math.max(.1, Math.min(.9, (d.top + d.height / 2 - s.top) / s.height)); mode = 'select'; add({ type: 'image', pic: c, x: .5 - W / vp.width / 2, y: Math.max(0, cy - H / vp.height / 2), w: W / vp.width, h: H / vp.height, ...extra }); };
  const fitText = b => { const t = textCanvas(b.text || ' ', { ...b, k: 4 }); b.w = t.w / vp.width; b.h = t.h / vp.height; };
  const setEnds = (b, e) => { const m = (b.type === 'arrow' ? head(b) * .6 : 0) + b.line, mx = m / vp.width, my = m / vp.height; b.ends = e; b.x = Math.min(e[0], e[2]) - mx; b.y = Math.min(e[1], e[3]) - my; b.w = Math.abs(e[0] - e[2]) + 2 * mx; b.h = Math.abs(e[1] - e[3]) + 2 * my; };

  /* 左側工具列 */
  function pick(m) {
    if (typing) typing(); hideTag();
    if (m === 'image') { const f = el('input', { type: 'file', accept: 'image/*' }); f.onchange = async () => { if (!f.files[0]) return; try { drop(await createImageBitmap(f.files[0]), 200); } catch { say('無法讀取這張圖片。', 5000); } }; f.click(); return; }
    if (m === 'sign') return signPad();
    if (tool.acts?.[m]) return tool.acts[m](api);
    if (flat) noCrop(); mode = m; if (sel && m !== 'select') sel = null; paint();
  }
  const hideTag = () => tag.hidden = true;
  function showTag(b, m) { const r = b.getBoundingClientRect(); tag.replaceChildren(el('b', { textContent: `${MARKS[m][0]}（${MARKS[m][1]}）` }), MARKS[m][3]); tag.hidden = false; tag.style.left = r.right + 10 + 'px'; tag.style.top = r.top + r.height / 2 + 'px'; }
  for (const m of many ? ['select', ...tool.marks] : []) {
    const b = el('button', { id: 'mk-' + m, onclick: () => pick(m) }, toolIcon(m)); b.setAttribute('aria-label', MARKS[m][0]); b.setAttribute('aria-keyshortcuts', MARKS[m][1]); b.onpointerenter = e => { if (e.pointerType !== 'touch') showTag(b, m); }; b.onpointerleave = hideTag; b.onfocus = () => { try { if (b.matches(':focus-visible')) showTag(b, m); } catch {} }; b.onblur = hideTag;
    if (['rect', 'check', 'mosaic'].includes(m) && tool.id === 'edit') b.classList.add('gap'); if (m === 'text' && flat) b.classList.add('gap'); b.mark = m; rail.append(b);
  }

  /* 上方設定列：跟著目前的工具或選到的東西改變 */
  function props_() {
    const t = sel?.type === 'image' ? 'image' : sel?.type || mode, key = t + '|' + (sel ? here().indexOf(sel) + '/' + at : '-') + '|' + (sel || pen[t])?.fill; if (key === shown) return; shown = key;
    const src = sel || pen[t] || {}, put = (o, done = true) => { if (pen[t]) Object.assign(pen[t], o); if (sel) { Object.assign(sel, o); if (sel.type === 'text') fitText(sel); if (sel.ends) setEnds(sel, sel.ends); keepRatio(sel); done ? (states.length = at + 1, states.push({ l: snap(), src: it.src }), at++, changed()) : 0; shown = ''; if (!done) shown = key; } paint(); };
    const kids = [el('b', { textContent: tool.marks.length === 1 && !sel ? MARKS[first][0] : (MARKS[t] || MARKS.image)[0] })], choose = (label, id, k, list) => { const s = el('select', { id }, ...list.map(([v, n]) => new Option(n, v))); s.value = String(src[k]); if (s.selectedIndex < 0) { s.prepend(new Option(String(src[k]), src[k])); s.selectedIndex = 0; } s.onchange = () => put({ [k]: +s.value }); return el('label', {}, label, s); };
    if (first === 'sign' && !many) kids.push(el('button', { id: 'mk-sign', textContent: '加入簽名', onclick: signPad }));
    if (SHAPE.includes(t)) kids.push(el('span', { className: 'seg', role: 'group', ariaLabel: '填滿方式' }, ...[['空心', false], ['實心', true]].map(([n, v]) => { const b = el('button', { textContent: n, id: v ? 'solid' : 'hollow', onclick: () => { put({ fill: v }); shown = ''; props_(); } }); b.setAttribute('aria-pressed', !!src.fill === v); return b; })));
    if ('color' in src && t !== 'black') {
      const c = el('input', { type: 'color', value: src.color, id: 'pen', ariaLabel: '自訂顏色', title: '自訂顏色' }); c.oninput = () => put({ color: c.value }, false); c.onchange = () => put({ color: c.value });
      kids.push(el('span', { className: 'sw', role: 'group', ariaLabel: '顏色' }, ...SWATCH.map((v, i) => { const b = el('button', { onclick: () => { put({ color: v }); c.value = v; }, title: ['桃紅', '紅', '藍', '綠', '黃', '黑', '白'][i] }); b.setAttribute('aria-label', b.title); b.style.background = v; return b; }), c));
    }
    if (t === 'text' || t === 'check') { const s = el('input', { type: 'number', value: src.size, min: 6, max: 200, id: 'txts' }); s.onchange = () => put({ size: Math.max(6, Math.min(200, +s.value || 16)) }); kids.push(el('label', {}, '大小', s)); }
    if (t === 'text') { const b = el('button', { textContent: '粗體', id: 'txtb', onclick: () => { put({ bold: !(sel || pen.text).bold }); shown = ''; props_(); } }); b.setAttribute('aria-pressed', !!src.bold); kids.push(b); }
    if ('line' in src && !src.fill) kids.push(choose('粗細', 'pline', 'line', [['1', '細'], ['2.5', '中'], ['4', '粗'], ['7', '特粗']]));
    if (SHAPE.includes(t) && src.fill) kids.push(choose('濃度', 'pop', 'op', [['1', '不透明'], ['0.6', '半透明'], ['0.3', '淡']]));
    if (t === 'crop' && flat) {
      kids.push(choose('比例', 'pratio', 'ratio', [['0', '自由'], ['1', '1:1'], [String(4 / 3), '4:3'], [String(3 / 4), '3:4'], [String(16 / 9), '16:9'], [String(35 / 45), '證件照 3.5×4.5']]));
      if (sel) kids.push(el('button', { textContent: '套用裁切', id: 'cropok', onclick: () => { const { x, y, w, h } = sel, c = baked(), a = Math.round(x * c.width), b = Math.round(y * c.height), o = canvasOf(Math.max(1, Math.round(w * c.width)), Math.max(1, Math.round(h * c.height))); o.getContext('2d').drawImage(c, -a, -b); swap(o); } }));
    }
    if (t === 'mosaic') kids.push(choose('格子', 'pcell', 'cell', [['6', '小'], ['10', '中'], ['16', '大']]));
    props.replaceChildren(...kids);
    hint.textContent = HIDE.includes(t) && flat ? '遮住的內容在存檔時會真的刪除，不能還原。原本的照片檔不會改變。' : t === 'crop' && flat ? (sel ? '調整好範圍後，按「套用裁切」。' : '拖曳框出要保留的範圍。') : HIDE.includes(t) ? '存檔時整份會轉成圖片，遮住的內容會真的刪除，不能還原。' : SHAPE.includes(t) && src.fill && !flat ? '實心圖形只是蓋在上面，底下的字仍能被複製。遮個資請用「馬賽克」或「塗黑」。' : sel ? (t === 'text' ? '點兩下修改文字。' : '') + '拖曳可以移動，拉圓點改大小，按 Delete 刪除。' : t === 'select' ? (many ? '從左邊選工具，或點選頁面上已加的東西來移動、改大小。' : '簽名放上去之後，可以拖曳位置、拉圓點改大小。') : MARKS[t][3] + '。'; 
  }

  /* 直接在頁面上打字 */
  function type(b, fresh) {
    if (typing) typing(); sel = b; mode = 'select'; const s = sheet.clientWidth / vp.width, was = b.text, t = el('textarea', { className: 'tx', value: b.text, id: 'txt', ariaLabel: '文字內容', spellcheck: false, wrap: 'off' });
    const size = () => { b.text = t.value; fitText(b); t.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * vp.width * s + b.size * s * 1.5}px;height:${b.h * vp.height * s + 4}px;font:${b.bold ? 700 : 400} ${b.size * s}px/1.35 ${FONT};color:${b.color};padding:0 ${b.size * s * .1}px`; };
    typing = () => { typing = null; t.onblur = null; t.remove(); if (!b.text.trim()) { here().splice(here().indexOf(b), 1); if (sel === b) sel = null; if (!fresh) commit(); else paint(); } else if (fresh || b.text !== was) commit(); else paint(); };
    t.oninput = size; t.onblur = () => typing?.(); t.onpointerdown = e => e.stopPropagation(); t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); typing?.(); box.focus({ preventScroll: true }); } };
    sheet.append(t); size(); paint(); t.focus({ preventScroll: true }); t.select();
  }
  function signPad() {
    const pad = el('canvas', { width: 900, height: 300, className: 'pad' }), g = pad.getContext('2d'), name = el('input', { type: 'text', placeholder: '或在這裡打上姓名', ariaLabel: '用打字的簽名', id: 'sgname' }), pic = el('input', { type: 'file', accept: 'image/*', ariaLabel: '簽名圖片', id: 'sgpic' }); let on = false, used = false;
    g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1a2a6c'; const pt = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * 900 / r.width, (e.clientY - r.top) * 300 / r.height]; };
    pad.onpointerdown = e => { on = used = true; pad.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pt(e)); }; pad.onpointermove = e => { if (on) { g.lineTo(...pt(e)); g.stroke(); } }; pad.onpointerup = () => on = false;
    const use = async () => {
      let c = pad;
      if (pic.files[0]) { try { const b = await createImageBitmap(pic.files[0]), k = Math.min(1, 1200 / b.width); c = el('canvas', { width: b.width * k, height: b.height * k }); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), a = im.data; for (let i = 0; i < a.length; i += 4) { const y = (a[i] + a[i + 1] + a[i + 2]) / 3; a[i + 3] = Math.min(a[i + 3], Math.max(0, Math.min(255, (215 - y) * 4))); } x.putImageData(im, 0, 0); } catch { return say('無法讀取這張圖片。', 5000); } }
      else if (name.value.trim()) c = textCanvas(name.value.trim(), { size: 40, color: '#1a2a6c' }).c; else if (!used) return say('請先手寫、打字或選一張簽名圖片。', 5000);
      const t = trim(c); if (!t) return say('沒有讀到簽名，請再試一次。', 5000); panel.hidden = true; say(''); drop(t, 150);
    };
    panel.replaceChildren(el('p', { textContent: '用滑鼠或手指在框裡簽名' }), pad, el('div', { className: 'set' }, name, el('label', {}, '或選擇簽名圖片（白底會自動去除）', pic)), el('div', { className: 'bar' }, el('button', { className: 'go', textContent: '放到頁面上', id: 'sguse', onclick: use }), el('button', { textContent: '重寫', onclick: () => { g.clearRect(0, 0, 900, 300); used = false; } }), el('button', { textContent: '取消', onclick: () => panel.hidden = true }))); panel.hidden = false; panel.scrollIntoView({ block: 'nearest' });
  }

  function paint() {
    if (!base) return; sheet.querySelectorAll('.ob').forEach(x => x.remove()); const tx = sheet.querySelector('.tx');
    for (const b of here()) {
      if (typing && b === sel && tx) continue; const d = el('div', { className: 'ob' + (b === sel ? ' on' : '') + (b.type === 'crop' ? ' crop' : '') }); d.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`;
      if (b.type !== 'crop') { const { pic, ...rest } = b, key = JSON.stringify(b.type === 'mosaic' ? rest : { ...rest, x: 0, y: 0, ends: b.ends?.map((v, i) => +(v - (i % 2 ? b.y : b.x)).toFixed(6)) }); let c = cache.get(b); if (c?.key !== key) cache.set(b, c = { key, c: paintMark(b, vp.width, vp.height, 2, base) }); d.append(c.c); }
      if (b === sel) for (const h of LINES.includes(b.type) ? ['a', 'b'] : SCALE.includes(b.type) ? ['nw', 'ne', 'sw', 'se'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) { const i = el('i'); i.dataset.h = h; if (h.length === 1 && 'ab'.includes(h)) { const j = h === 'a' ? 0 : 2; i.style.left = (b.ends[j] - b.x) / b.w * 100 + '%'; i.style.top = (b.ends[j + 1] - b.y) / b.h * 100 + '%'; } d.append(i); }
      d.ob = b; sheet.append(d);
    }
    sheet.classList.toggle('draw', !idle()); for (const b of rail.children) b.setAttribute('aria-pressed', b.mark === mode); $('del') && ($('del').disabled = !sel, $('eun').disabled = !at, $('ere').disabled = at === states.length - 1); props_();
  }
  sheet.onpointerdown = e => {
    if (e.button) return; if (typing) typing(); const r = sheet.getBoundingClientRect(), C = v => Math.max(0, Math.min(1, v)), X = v => C((v - r.left) / r.width), Y = v => C((v - r.top) / r.height), x0 = X(e.clientX), y0 = Y(e.clientY), hit = e.target.closest('.ob')?.ob, h = e.target.dataset?.h;
    e.preventDefault(); box.focus({ preventScroll: true }); let move, moved = false, fresh = null;
    if (hit?.type === 'text' && idle() && !h && tap.b === hit && e.timeStamp - tap.t < 450) { tap = {}; return type(hit); } tap = { b: hit, t: e.timeStamp };
    if (hit && (idle() || hit === sel)) {
      sel = hit; const s = { ...hit }; paint();
      move = (x, y, v) => {
        if (!h) { const dx = x - x0, dy = y - y0; hit.x = s.x + dx; hit.y = s.y + dy; if (s.ends) hit.ends = s.ends.map((q, i) => q + (i % 2 ? dy : dx)); }
        else if (s.ends) setEnds(hit, h === 'a' ? [x, y, s.ends[2], s.ends[3]] : [s.ends[0], s.ends[1], x, y]);
        else if (SCALE.includes(hit.type)) { const k = Math.max(.08, (h.includes('e') ? x - s.x : s.x + s.w - x) / s.w); if (hit.type === 'text') { hit.size = Math.max(6, Math.min(200, Math.round(s.size * k))); fitText(hit); } else { hit.w = s.w * k; hit.h = s.h * k; } if (h.includes('w')) hit.x = s.x + s.w - hit.w; if (h.includes('n')) hit.y = s.y + s.h - hit.h; }
        else { if (h.includes('e')) hit.w = Math.max(.006, x - s.x); if (h.includes('s')) hit.h = Math.max(.004, y - s.y); if (h.includes('w')) { hit.x = Math.min(x, s.x + s.w - .006); hit.w = s.x + s.w - hit.x; } if (h.includes('n')) { hit.y = Math.min(y, s.y + s.h - .004); hit.h = s.y + s.h - hit.y; } keepRatio(hit, h); }
      };
    } else if (idle()) { sel = null; paint(); return; }
    else if (mode === 'text' || mode === 'check') { const b = { type: 'text', text: mode === 'check' ? '✓' : '', ...pen[mode], x: x0, y: y0 }; fitText(b); b.y = Math.max(0, y0 - b.h / 2); if (mode === 'check') { b.x = Math.max(0, x0 - b.w / 2); add(b); sel = null; paint(); } else { here().push(b); type(b, true); } return; }
    else {
      const b = fresh = { type: mode, ...pen[mode], x: x0, y: y0, w: 0, h: 0 }, raw = [[x0, y0]]; if (mode === 'mosaic') b.seed = secret() * 4294967296 | 0; noCrop(); if (LINES.includes(mode)) setEnds(b, [x0, y0, x0, y0]); if (mode === 'ink') b.pts = [[0, 0]]; here().push(b); sel = null;
      move = (x, y, v) => {
        if (mode === 'ink') { raw.push([x, y]); const m = b.line / vp.width, xs = raw.map(p => p[0]), ys = raw.map(p => p[1]); b.x = Math.min(...xs) - m; b.y = Math.min(...ys) - m; b.w = Math.max(...xs) - b.x + m; b.h = Math.max(...ys) - b.y + m; b.pts = raw.map(([p, q]) => [(p - b.x) / b.w, (q - b.y) / b.h]); return; }
        const dx = Math.abs(x - x0) * vp.width, dy = Math.abs(y - y0) * vp.height;
        if (LINES.includes(mode)) { if (v.shiftKey) dx > dy ? y = y0 : x = x0; setEnds(b, [x0, y0, x, y]); return; }
        if (v.shiftKey && SHAPE.includes(mode)) { const m = Math.min(dx, dy); x = x0 + Math.sign(x - x0) * m / vp.width; y = y0 + Math.sign(y - y0) * m / vp.height; }
        b.x = Math.min(x0, x); b.y = Math.min(y0, y); b.w = Math.abs(x - x0); b.h = Math.abs(y - y0); keepRatio(b, (y < y0 ? 'n' : 's') + (x < x0 ? 'w' : 'e'));
      };
    }
    sheet.setPointerCapture(e.pointerId);
    sheet.onpointermove = v => { if (!moved && Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 3) return; moved = true; move(X(v.clientX), Y(v.clientY), v); paint(); };
    sheet.onpointerup = sheet.onpointercancel = () => {
      sheet.onpointermove = sheet.onpointerup = sheet.onpointercancel = null;
      if (fresh) { const tiny = !moved || !fresh.ends && mode !== 'ink' && (fresh.w < .004 || fresh.h < .002); if (tiny) { here().splice(here().indexOf(fresh), 1); if (mode === 'crop') changed(); return paint(); } sel = mode === 'ink' ? null : fresh; }
      if (moved) commit(); else paint();
    };
  };
  box.onkeydown = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const c = e.ctrlKey || e.metaKey;
    if (c && e.code === 'KeyZ') { e.preventDefault(); return step(e.shiftKey ? 1 : -1); } if (c && e.code === 'KeyY') { e.preventDefault(); return step(1); }
    if (c || e.altKey) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); return remove(); }
    if (e.key === 'Enter' && sel?.type === 'text' && e.target.tagName !== 'BUTTON') { e.preventDefault(); return type(sel); }
    if (e.key === 'Escape') { if (flat) noCrop(); sel = null; if (many) mode = 'select'; return paint(); }
    if (sel && /^Arrow/.test(e.key) && !e.target.closest('.rail')) { e.preventDefault(); const d = e.shiftKey ? 10 : 1, dx = { ArrowLeft: -d, ArrowRight: d }[e.key] / vp.width || 0, dy = { ArrowUp: -d, ArrowDown: d }[e.key] / vp.height || 0; sel.x += dx; sel.y += dy; if (sel.ends) sel.ends = sel.ends.map((q, i) => q + (i % 2 ? dy : dx)); return commit(); }
    if (many) { const m = ['select', ...tool.marks].find(m => 'Key' + MARKS[m][1] === e.code); if (m) { e.preventDefault(); pick(m); } }
  };
  box.tabIndex = -1;
  const fit = () => Math.max(.2, (desk.clientWidth - 28) / vp.width);
  function zoom(v) { if (typing) typing(); const mx = (desk.scrollLeft + desk.clientWidth / 2) / desk.scrollWidth, my = (desk.scrollTop + desk.clientHeight / 2) / desk.scrollHeight; z = Math.max(.25, Math.min(5, v)); sheet.style.width = vp.width * z + 'px'; pct.textContent = Math.round(flat ? z * vp.width / it.src.width * 100 : z * 75) + '%'; desk.scrollLeft = mx * desk.scrollWidth - desk.clientWidth / 2; desk.scrollTop = my * desk.scrollHeight - desk.clientHeight / 2; }
  desk.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }, { passive: false });
  async function go(i) {
    pageNo.value = n + 1; if (i < 0 || i >= it.pages) return; if (typing) typing(); const me = ++run, v = await viewOf(it, i), s = await flatPage(it, i, 2400); if (me !== run) return; const start = !base;
    n = i; sel = null; vp = v; base = s.c; pageNo.value = n + 1; sheet.style.aspectRatio = `${vp.width} / ${vp.height}`; sheet.replaceChildren(base); $('pv').disabled = !n; $('nx').disabled = n === it.pages - 1; if (start || flat && !zoomed) { zoomed = true; if (flat) z = 1; zoom(flat ? vp.height > vp.width * 1.7 ? Math.min(fit(), it.src.width / vp.width) : Math.min(fit(), (desk.clientHeight - 28) / vp.height) : vp.width > vp.height ? fit() : Math.min(fit(), 1.4)); } else zoom(z); desk.scrollTop = 0; shown = ''; paint();
    if (start && wide) { frame.scrollIntoView({ block: 'start' }); box.focus({ preventScroll: true }); }
  }
  const frame = el('div', { className: 'ed' + (many ? '' : ' one') + (flat ? ' img' : '') }, el('div', { className: 'etop' }, props, acts), el('div', { className: 'ebar' }, hint, views), rail, desk);
  box.append(panel, frame, tag); go(0); return Object.assign(() => { if (typing) typing(); return objs; }, { api });
}

/* ---------- 工具清單：要改名稱、說明或分類，改這裡就好 ---------- */
const CATS = [['org', '整理 PDF'], ['opt', '最佳化 PDF'], ['to', '轉換成 PDF'], ['from', 'PDF 轉成其他格式'], ['edit', '編輯 PDF'], ['safe', 'PDF 安全性']];
const LIMIT = [['0', '不限制，保留原始畫質'], ['1', '1 MB 以下'], ['5', '5 MB 以下'], ['x', '自訂']];
const limitOf = o => { const mb = o.lim === 'x' ? +o.cus : +o.lim; if (o.lim === 'x' && !(mb > 0)) throw new Oops('請填入大於 0 的大小上限。'); return mb; };
const FIT = { k: 'fit', label: '照片的頁面', opts: [['a4', '放進 A4，四周留白'], ['full', '貼齊照片，不留白']] };
const NAME = v => ({ k: 'name', label: '輸出檔名', t: 'text', v });
const CUS = { k: 'cus', label: '自訂上限（MB）', t: 'number', v: 3, min: .1, step: .1, show: o => o.lim === 'x' };
const SIZE = (v = 14) => ({ k: 'size', label: '文字大小', t: 'number', v, min: 6, max: 200 });
const COLOR = v => ({ k: 'color', label: '顏色', t: 'color', v });
const each = (fn, tag) => async (list, o) => { const files = [], notes = []; for (const it of list) { say(`處理中：${it.name}`); const r = await fn(it, o); files.push(...(r.files || [[cleanName(it.name) + (tag ? '_' + tag : '') + '.' + (r.ext || 'pdf'), r.bytes]])); for (const n of r.notes || []) notes.push(list.length > 1 ? `${it.name}：${n}` : n); } return { files, notes }; };
const packed = (r, mb) => {
  const n = [];
  if (mb && r.bytes.length > mb * 1e6) n.push(`已經壓到最小，仍超過 ${mb} MB。請減少頁數，或分成兩個檔案。`);
  if (r.raster.length) n.push(`這些 PDF 的頁面已轉成圖片，文字不能再選取或搜尋：${r.raster.join('、')}。`);
  if (Math.max(r.img ?? 0, r.ras ?? 0, r.thin ?? 0) >= 3) n.push('壓縮幅度較大，存檔後請放大檢查小字、印章與簽名是否清楚。');
  return n;
};
const mergeAll = look => async (list, o) => {
  const mb = limitOf(o), ready = []; for (const it of list) ready.push(it.kind === 'img' && look ? await scanLook(it, o.look) : it);
  const r = await merge(ready, o.fit, mb * 1e6);
  return { files: [[cleanName(o.name) + '.pdf', r.bytes]], notes: packed(r, mb), mb, sort: true };
};
const TOOLS = [
  { id: 'merge', cat: 'org', name: '合併 PDF', desc: '把多個 PDF 和照片依順序合成一個檔案', take: 'both', multi: 1, order: 1, opts: [{ k: 'lim', label: '檔案大小上限', opts: LIMIT }, CUS, FIT, NAME('合併檔案')], go: '合併成一個 PDF', run: mergeAll() },
  { id: 'split', cat: 'org', name: '拆分 PDF', desc: '依頁碼切成幾份，或每一頁各存一個檔案', take: 'pdf', ui: 'pages', opts: [{ k: 'how', label: '要怎麼拆', opts: [['range', '依頁碼切成幾個 PDF'], ['each', '每一頁各存成一個 PDF']] }, { k: 'rs', label: '頁碼，用逗號分段，例如 1-3, 4, 5-8', t: 'text', v: '', wide: 1, show: o => o.how === 'range' }], go: '拆分',
    run: ([it], o) => { const parts = o.how === 'each' ? Array.from({ length: it.pages }, (_, i) => [i]) : ranges(o.rs, it.pages); if (!parts.length) throw new Oops('請先填入頁碼。'); return cut(it, parts); } },
  { id: 'extract', cat: 'org', name: '擷取頁面', desc: '點選想留的頁面，存成新的 PDF', take: 'pdf', ui: 'pick', go: '存成新的 PDF', run: ([it], o, pick) => { if (!pick.length) throw new Oops('請先點選至少一頁。'); return cut(it, [pick]); } },
  { id: 'remove', cat: 'org', name: '移除頁面', desc: '點選不要的頁面，其他頁面保留', take: 'pdf', ui: 'pick', go: '移除點選的頁面', run: ([it], o, pick) => { if (!pick.length) throw new Oops('請先點選要移除的頁面。'); if (pick.length === it.pages) throw new Oops('不能把所有頁面都移除。'); return cut(it, [Array.from({ length: it.pages }, (_, i) => i).filter(i => !pick.includes(i))], '移除頁面'); } },
  { id: 'organize', cat: 'org', name: '整理頁面', desc: '拖曳換順序，也能旋轉、刪除或插入空白頁', take: 'pdf', ui: 'organize', go: '存成新的 PDF', run: organize },
  { id: 'scan', cat: 'org', name: '照片變掃描檔', desc: '把手機拍的文件去陰影、變清楚，再存成 PDF', take: 'img', multi: 1, order: 1, opts: [{ k: 'look', label: '效果', opts: [['gray', '灰階，適合一般文件'], ['color', '彩色，保留印章顏色'], ['bw', '黑白，檔案最小'], ['none', '不調整']] }, { k: 'lim', label: '檔案大小上限', opts: LIMIT }, CUS, FIT, NAME('掃描文件')], go: '製作 PDF', run: mergeAll(true) },

  { id: 'compress', cat: 'opt', name: '壓縮 PDF', desc: '縮小檔案，可指定要壓到幾 MB 以下', take: 'both', multi: 1, opts: [{ k: 'lim', label: '壓縮目標', opts: [['1', '1 MB 以下'], ['5', '5 MB 以下'], ['x', '自訂大小'], ['a', '輕度，畫質較好'], ['b', '中度'], ['c', '高度，檔案較小']] }, CUS], go: '壓縮',
    run: each(async (it, o) => {
      const lv = { a: 0, b: 2, c: 4 }[o.lim]; let r, notes = [];
      if (lv == null) { const mb = limitOf(o); r = await merge([it], 'full', mb * 1e6); notes = packed(r, mb); } else { r = await build([it], 'full', lv, null, lv); notes = packed(r); }
      if (r.bytes.length >= it.bytes.length && it.kind === 'pdf' && !it.password) { r.bytes = it.bytes; notes = ['已經沒有可以再壓縮的照片，檔案維持原樣。']; }
      return { bytes: r.bytes, notes: [`${size(it.bytes.length)} 變成 ${size(r.bytes.length)}。`, ...notes] };
    }, '壓縮') },
  { id: 'repair', cat: 'opt', name: '修復 PDF', desc: '嘗試救回打不開或顯示異常的 PDF', take: 'pdf', multi: 1, broken: 1, go: '嘗試修復', run: each(async it => {
      try { const bytes = await finish(await PDFDocument.load(it.bytes, { password: it.password ?? '', updateMetadata: false })), n = (await view(bytes)).numPages; if (n) return { bytes, notes: [`已重建檔案結構，共 ${n} 頁。請逐頁檢查內容有沒有缺漏。`] }; } catch (e) { console.warn(e); }
      if (it.state === 'ok') return { bytes: await flatPdf(it, 2400, .85), notes: ['結構無法重建，已把看得到的頁面轉成圖片保存，文字不能再選取。'] };
      throw new Oops(`「${it.name}」損壞太嚴重，無法修復。請向原本提供檔案的人重新索取。`);
    }, '修復') },
  { id: 'ocr', cat: 'opt', name: '文字辨識 OCR', desc: '讓掃描檔的中文和英文可以搜尋、複製', take: 'pdf', multi: 1, opts: [{ k: 'skip', label: '略過已有文字的頁面', t: 'check', v: true }, { k: 'txt', label: '另外存一份純文字檔', t: 'check', v: false }], go: '開始辨識', tip: '每頁大約需要幾秒到半分鐘，請保持這個分頁開著。', run: each(async (it, o) => { const r = await ocr(it, o), base = cleanName(it.name); return { files: [[base + '_可搜尋.pdf', await finish(r.doc)], ...(o.txt ? [[base + '_文字.txt', fflate.strToU8('\ufeff' + r.text)]] : [])], notes: ['辨識結果可能有錯字。姓名、數字和日期請對照原稿。'] }; }) },

  { id: 'img2pdf', cat: 'to', name: 'JPG 轉 PDF', desc: '把 JPG、PNG 照片轉成 PDF', take: 'img', multi: 1, order: 1, opts: [{ k: 'lim', label: '檔案大小上限', opts: LIMIT }, CUS, FIT, NAME('照片')], go: '轉成 PDF', run: mergeAll() },

  { id: 'pdf2img', cat: 'from', name: 'PDF 轉 JPG', desc: '每一頁存成一張圖片', take: 'pdf', multi: 1, opts: [{ k: 'ext', label: '圖片格式', opts: [['jpg', 'JPG'], ['png', 'PNG，檔案較大']] }, { k: 'dpi', label: '清晰度', opts: [['150', '一般（150 dpi）'], ['300', '列印（300 dpi）'], ['96', '螢幕（96 dpi）']] }], go: '轉成圖片', run: each(async (it, o) => {
      const files = []; for (let n = 0; n < it.pages; n++) { say(`轉換中：第 ${n + 1} / ${it.pages} 頁`); const v = await viewOf(it, n), s = await flatPage(it, n, Math.min(8000, Math.max(v.width, v.height) * o.dpi / 72)); files.push([`${cleanName(it.name)}_第${n + 1}頁.${o.ext}`, o.ext === 'png' ? await png(s.c) : await jpeg(s.c, .92)]); s.c.width = 0; } return { files };
    }) },
  { id: 'pdf2word', cat: 'from', name: 'PDF 轉 Word', desc: '取出文字，變成可以編輯的 Word 檔', take: 'pdf', multi: 1, go: '轉成 Word', tip: '會保留文字、段落和標題，表格與圖片的位置不會保留。', run: each(toWord) },
  { id: 'pdf2ppt', cat: 'from', name: 'PDF 轉 PowerPoint', desc: '每一頁變成一張投影片', take: 'pdf', multi: 1, go: '轉成 PowerPoint', tip: '投影片是整頁圖片，外觀和原檔一樣，但不能直接改字。文字會放在備忘稿。', run: each(toSlides) },
  { id: 'pdf2excel', cat: 'from', name: 'PDF 轉 Excel', desc: '把 PDF 裡的表格放進試算表', take: 'pdf', multi: 1, go: '轉成 Excel', tip: '欄位是依文字位置推測的，合併儲存格可能會跑位，請對照原檔檢查。', run: each(toExcel) },
  { id: 'pdf2md', cat: 'from', name: 'PDF 轉 Markdown', desc: '取出文字和標題，方便做筆記', take: 'pdf', multi: 1, go: '轉成 Markdown', run: each(toMarkdown) },

  { id: 'edit', cat: 'edit', name: '編輯 PDF', desc: '加上文字、圖形、螢光筆、簽名和馬賽克', take: 'pdf', ui: 'stage', marks: ['text', 'mark', 'ink', 'rect', 'oval', 'line', 'arrow', 'check', 'image', 'sign', 'mosaic', 'black'], go: '儲存編輯結果', tip: '可以在頁面上加東西，不能修改 PDF 原本的文字。', run: editRun('編輯', '頁面上還沒有加任何東西。') },
  { id: 'rotate', cat: 'edit', name: '旋轉 PDF', desc: '把整份 PDF 轉正，可一次處理多個', take: 'pdf', multi: 1, opts: [{ k: 'deg', label: '旋轉角度', opts: [['90', '順時針 90 度'], ['270', '逆時針 90 度'], ['180', '180 度']] }, { k: 'rs', label: '只轉這些頁（空白代表全部）', t: 'text', v: '' }], go: '旋轉', run: each(async (it, o) => { const doc = await whole(it), ps = doc.getPages(); for (const n of new Set(picked({ ...it, range: o.rs }))) ps[n].setRotation(degrees((ps[n].getRotation().angle + +o.deg) % 360)); return { bytes: await finish(doc) }; }, '旋轉') },
  { id: 'number', cat: 'edit', name: '加入頁碼', desc: '在每一頁加上頁碼', take: 'pdf', multi: 1, opts: [{ k: 'fmt', label: '格式', opts: [['n', '1'], ['n / t', '1 / 10'], ['- n -', '- 1 -'], ['第 n 頁', '第 1 頁'], ['第 n 頁，共 t 頁', '第 1 頁，共 10 頁']] }, { k: 'pos', label: '位置', opts: [['b1', '下方置中'], ['b2', '右下'], ['b0', '左下'], ['t1', '上方置中'], ['t2', '右上'], ['t0', '左上']] }, { k: 'from', label: '從第幾頁開始加', t: 'number', v: 1, min: 1 }, { k: 'first', label: '起始號碼', t: 'number', v: 1, min: 0 }, SIZE(11), COLOR('#333333')], go: '加入頁碼', run: each(async (it, o) => {
      const doc = await whole(it), a = Math.max(1, +o.from) - 1, total = it.pages - a + +o.first - 1;
      if (a >= it.pages) throw new Oops(`這個檔案只有 ${it.pages} 頁，請調整開始的頁數。`);
      for (let n = a; n < it.pages; n++) { const t = textCanvas(o.fmt.replace(/[nt]/g, c => c === 'n' ? n - a + +o.first : total), { size: +o.size, color: o.color }), vp = await viewOf(it, n), x = [36, (vp.width - t.w) / 2, vp.width - t.w - 36][o.pos[1]], y = o.pos[0] === 't' ? 22 : vp.height - t.h - 22; stamp(doc.getPages()[n], vp, await doc.embedPng(await png(t.c)), { x: x / vp.width, y: y / vp.height, w: t.w / vp.width, h: t.h / vp.height }); }
      return { bytes: await finish(doc) };
    }, '頁碼') },
  { id: 'water', cat: 'edit', name: '加入浮水印', desc: '在每一頁蓋上文字或圖片', take: 'pdf', multi: 1, opts: [{ k: 'text', label: '浮水印文字', t: 'text', v: '僅供報名使用' }, { k: 'pic', label: '或改用圖片（選填）', t: 'file' }, SIZE(48), COLOR('#b3264f'), { k: 'op', label: '濃度', opts: [['.18', '淡'], ['.3', '中'], ['.55', '濃']] }, { k: 'deg', label: '角度', opts: [['-35', '斜向'], ['0', '水平']] }, { k: 'lay', label: '排列', opts: [['one', '頁面中央一個'], ['tile', '鋪滿整頁']] }], go: '加入浮水印', run: each(async (it, o) => {
      const doc = await whole(it), made = new Map(); let pic, w, h;
      if (o.pic) { const b = await createImageBitmap(o.pic); pic = b; w = +o.size * 4; h = w * b.height / b.width; } else { if (!o.text.trim()) throw new Oops('請輸入浮水印文字，或選一張圖片。'); const t = textCanvas(o.text, { size: +o.size, color: o.color, bold: true, k: 2 }); pic = t.c; w = t.w; h = t.h; }
      for (let n = 0; n < it.pages; n++) {
        const vp = await viewOf(it, n), key = Math.round(vp.width) + 'x' + Math.round(vp.height);
        if (!made.has(key)) {
          const k = 2, c = el('canvas', { width: vp.width * k, height: vp.height * k }), g = c.getContext('2d'); g.scale(k, k); g.globalAlpha = +o.op;
          const put = (x, y) => { g.save(); g.translate(x, y); g.rotate(o.deg * Math.PI / 180); g.drawImage(pic, -w / 2, -h / 2, w, h); g.restore(); };
          if (o.lay === 'one') put(vp.width / 2, vp.height / 2); else for (let y = 0, r = 0; y < vp.height + h * 3; y += h + 110, r++) for (let x = r % 2 ? 0 : w * .6; x < vp.width + w; x += w + 60) put(x, y);
          made.set(key, await doc.embedPng(await png(c)));
        }
        stamp(doc.getPages()[n], vp, made.get(key), { x: 0, y: 0, w: 1, h: 1 });
      }
      return { bytes: await finish(doc), notes: ['浮水印是疊加上去的，熟悉 PDF 的人仍可能移除。需要更難移除時，可以再用「標記密文」把頁面轉成圖片。'] };
    }, '浮水印') },
  { id: 'crop', cat: 'edit', name: '裁剪 PDF', desc: '框出要保留的範圍，裁掉白邊', take: 'pdf', ui: 'stage', marks: ['crop'], opts: [{ k: 'all', label: '套用到每一頁', t: 'check', v: true }, { k: 'gone', label: '徹底刪除裁掉的內容（頁面會轉成圖片）', t: 'check', v: false }], go: '裁剪', run: cropRun },
  { id: 'form', cat: 'edit', name: '填寫 PDF 表單', desc: '填寫 PDF 裡原有的欄位', take: 'pdf', ui: 'form', go: '儲存填好的表單', tip: '適用本來就有欄位的 PDF。沒有欄位時，請用「編輯 PDF」直接加上文字。', run: formRun },

  { id: 'sign', cat: 'safe', name: '簽名', desc: '手寫、打字或用簽名圖片，放到頁面上', take: 'pdf', ui: 'stage', marks: ['sign'], go: '儲存簽名後的 PDF', tip: '這是把簽名圖案放上去，不是具憑證效力的電子簽章。', run: editRun('簽名', '頁面上還沒有加簽名。') },
  { id: 'redact', cat: 'safe', name: '標記密文', desc: '用塗黑或馬賽克遮住身分證字號、姓名等內容', take: 'pdf', ui: 'stage', marks: ['black', 'mosaic'], go: '遮住並存檔', tip: '在頁面上拖曳框出要遮住的地方。存檔時整份會轉成圖片，遮住的內容真的會被刪除，文字也不能再選取。', run: editRun('密文', '請先框出要遮住的地方。') },
  { id: 'lock', cat: 'safe', name: 'PDF 加密', desc: '加上開啟密碼', take: 'pdf', multi: 1, opts: [{ k: 'pw', label: '開啟密碼', t: 'password', v: '' }, { k: 'pw2', label: '再輸入一次', t: 'password', v: '' }], go: '加上密碼', tip: '忘記密碼就無法開啟，這個工具也救不回來，請先記好。', run: each(async (it, o) => {
      if (!o.pw) throw new Oops('請輸入密碼。'); if (o.pw !== o.pw2) throw new Oops('兩次輸入的密碼不一樣。'); if (!/^[\x21-\x7e]+$/.test(o.pw)) throw new Oops('密碼請只用英文、數字和半形符號，其他軟體才打得開。');
      const doc = await whole(it); doc.encrypt({ userPassword: o.pw, ownerPassword: o.pw, permissions: { printing: 'highResolution', copying: true, modifying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } }); return { bytes: await finish(doc) };
    }, '加密') },
  { id: 'unlock', cat: 'safe', name: 'PDF 解鎖', desc: '輸入密碼後，存成不用密碼的檔案', take: 'pdf', multi: 1, go: '移除密碼', tip: '必須先知道開啟密碼，不能破解密碼。', run: each(async it => ({ bytes: await finish(await whole(it)) }), '解鎖') },
  { id: 'compare', cat: 'safe', name: '比較 PDF', desc: '找出兩份文件的文字和畫面差異', take: 'pdf', multi: 1, max: 2, order: 1, go: '開始比較', tip: '第一個放舊版，第二個放新版。', run: compare }
];
const CANT = [
  ['Word、Excel、PowerPoint 轉 PDF', '瀏覽器無法忠實重現 Office 的字型和版面，公文容易跑版。', '請在 Office 按「檔案」、「另存新檔」，類型選 PDF。同樣在你的電腦上完成。'],
  ['HTML 網頁轉 PDF', '工具不連網，所以讀不到網址。', '在瀏覽器打開網頁，按 Ctrl+P，印表機選「另存為 PDF」。'],
  ['PDF/A 長期保存格式', '需要專業軟體驗證是否合格，本機無法保證轉出來的檔案合格。', '在 Word 另存 PDF 時，按「選項」並勾選 PDF/A。'],
  ['請別人線上簽署', '需要伺服器寄送和保存文件。', '自己的簽名可以用「簽名」。正式合約請用合格的電子簽章服務。'],
  ['自動偵測並建立表單欄位', '自動偵測常漏掉欄位，本機沒有可靠的做法。', '既有欄位用「填寫 PDF 表單」，沒有欄位用「編輯 PDF」加文字。'],
  ['手機連線掃描', 'iLovePDF 是用伺服器把手機照片傳到電腦。', '用傳輸線把照片放到電腦，再用「照片變掃描檔」。'],
  ['自訂連續流程', '這一版沒有做，要一個工具一個工具接著用。', '把上一步存好的檔案，放進下一個工具。']
];

/* ---------- 各工具的處理 ---------- */
async function cut(it, parts, tag) {
  const files = [], used = new Set(), base = cleanName(it.name); let flat = false;
  for (const [i, p] of parts.entries()) {
    say(`處理中：${i + 1} / ${parts.length}`);
    const job = { ...it, turn: 0, range: p.map(n => n + 1).join(',') }, r = await build([job], 'a4', null, null); it.doc = job.doc; it.broken = job.broken; flat ||= r.raster.length > 0;
    const label = tag || (p.length === 1 ? `第${p[0] + 1}頁` : p.every((n, k) => !k || n === p[k - 1] + 1) ? `第${p[0] + 1}-${p.at(-1) + 1}頁` : `擷取${p.length}頁`);
    let name = `${base}_${label}`; for (let k = 2; used.has(name); k++) name = `${base}_${label}_${k}`; used.add(name); files.push([name + '.pdf', r.bytes]);
  }
  return { files, zip: base + '_拆分.zip', notes: flat ? ['這個 PDF 的結構特殊，頁面已轉成圖片，文字不能再選取。'] : [] };
}
async function organize([it], o, plan) {
  if (!plan.length) throw new Oops('至少要保留一頁。');
  const src = await editable(it), out = await PDFDocument.create(), got = await out.copyPages(src, plan.map(p => p.n ?? 0));
  for (const [i, p] of plan.entries()) if (p.n == null) out.addPage([p.w, p.h]); else { if (p.turn) got[i].setRotation(degrees((got[i].getRotation().angle + p.turn) % 360)); out.addPage(got[i]); }
  return { files: [[cleanName(it.name) + '_整理.pdf', await finish(out)]] };
}
async function cropRun([it], o, objs) {
  const at = objs.findIndex(a => a?.length), r = objs[at]?.at(-1); if (!r) throw new Oops('請先在頁面上框出要保留的範圍。');
  const of = n => o.all ? r : objs[n]?.at(-1), name = cleanName(it.name) + '_裁剪.pdf';
  if (o.gone) {
    const out = await PDFDocument.create();
    for (let n = 0; n < it.pages; n++) { const s = await flatPage(it, n, 2600), b = of(n) || { x: 0, y: 0, w: 1, h: 1 }, [c, g] = canvas(b.w * s.c.width, b.h * s.c.height); g.drawImage(s.c, -b.x * s.c.width, -b.y * s.c.height); out.addPage([b.w * s.w, b.h * s.h]).drawImage(await out.embedJpg(await jpeg(c, .88)), { x: 0, y: 0, width: b.w * s.w, height: b.h * s.h }); s.c.width = c.width = 0; }
    return { files: [[name, await finish(out)]] };
  }
  const doc = await whole(it);
  for (let n = 0; n < it.pages; n++) { const b = of(n); if (!b) continue; const vp = await viewOf(it, n), p = vp.convertToPdfPoint(b.x * vp.width, b.y * vp.height), q = vp.convertToPdfPoint((b.x + b.w) * vp.width, (b.y + b.h) * vp.height); doc.getPages()[n].setCropBox(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); }
  return { files: [[name, await finish(doc)]], notes: ['裁掉的內容只是看不見，仍留在檔案裡。如果裁掉的部分有個資，請勾選「徹底刪除裁掉的內容」再做一次。'] };
}
async function formRun([it], o, vals) {
  const changed = Object.values(vals).filter(v => v.now !== v.was); if (!changed.length) throw new Oops('還沒有填寫任何欄位。');
  const doc = await whole(it), form = doc.getForm(), draw = [];
  for (const v of changed) try {
    if (v.type === 'check') { const f = form.getCheckBox(v.name); v.now ? f.check() : f.uncheck(); }
    else if (v.type === 'radio') { const g = form.getRadioGroup(v.name), all = g.getOptions(); g.select(all.includes(v.now) ? v.now : all[+v.now]); }
    else { v.type === 'pick' ? form.getDropdown(v.name).clear() : form.getTextField(v.name).setText(''); draw.push(v); }
  } catch (e) { console.warn(e); if (v.now) draw.push(v.type === 'text' || v.type === 'pick' ? v : { ...v, now: '✓', boxes: v.type === 'radio' ? v.boxes.filter(b => b.value === v.now) : v.boxes }); }
  try { form.flatten(); } catch (e) { console.warn(e); doc.catalog.delete(N('AcroForm')); }
  for (const v of draw) for (const b of v.boxes) {
    const vp = await viewOf(it, b.n), H = b.h * vp.height, W = b.w * vp.width, rows = v.multi ? String(v.now).split('\n') : [v.now]; let pt = v.multi ? 11 : Math.min(H * .68, 13), t = textCanvas(rows.join('\n'), { size: pt });
    const k = Math.min(1, W / t.w, H / t.h); stamp(doc.getPages()[b.n], vp, await doc.embedPng(await png(t.c)), { x: b.x, y: b.y + (v.multi ? 0 : (H - t.h * k) / 2 / vp.height), w: t.w * k / vp.width, h: t.h * k / vp.height });
  }
  return { files: [[cleanName(it.name) + '_已填寫.pdf', await finish(doc)]], notes: ['填好的內容已固定在頁面上，不能再改。原本的空白表單請另外保留。'] };
}
async function compare(list) {
  if (list.length !== 2) throw new Oops('請剛好放入兩個 PDF。');
  const [a, b] = list, seg = new Intl.Segmenter('zh-Hant', { granularity: 'word' }), words = async it => (await readAll(it)).pages.flatMap(p => p.rows.flatMap(r => [...[...seg.segment(r.text)].map(s => s.segment).filter(s => s.trim()), '\n']));
  const [wa, wb] = [await words(a), await words(b)], view = el('div', { className: 'diff' }), cut = wa.length + wb.length > 60000; let count = 0;
  if (!cut) for (const d of Diff.diffArrays(wa.filter(s => s !== '\n'), wb.filter(s => s !== '\n'))) {
    const t = d.value.reduce(glue, ''); if (d.added || d.removed) { count++; view.append(el(d.added ? 'ins' : 'del', { textContent: t })); } else view.append(el('span', { textContent: t.length > 90 ? t.slice(0, 40) + ' …… ' + t.slice(-40) : t }));
  }
  const grid = el('div', { className: 'pair' }), n = Math.max(a.pages, b.pages); let pages = 0;
  for (let i = 0; i < n; i++) {
    say(`比較畫面：第 ${i + 1} / ${n} 頁`);
    const A = i < a.pages && await flatPage(a, i, 1000), B = i < b.pages && await flatPage(b, i, 1000); let hit = !A || !B;
    if (A && B) {
      const w = Math.min(A.c.width, B.c.width), h = Math.min(A.c.height, B.c.height), ga = A.c.getContext('2d'), gb = B.c.getContext('2d'), da = ga.getImageData(0, 0, w, h).data, db = gb.getImageData(0, 0, w, h).data, S = 12, boxes = new Set();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y * w + x) * 4; if (Math.abs(da[p] - db[p]) + Math.abs(da[p + 1] - db[p + 1]) + Math.abs(da[p + 2] - db[p + 2]) > 150) boxes.add(Math.floor(y / S) * 1000 + Math.floor(x / S)); }
      hit = boxes.size > 0; for (const g of [ga, gb]) { g.fillStyle = '#e0115f44'; for (const k of boxes) g.fillRect(k % 1000 * S, Math.floor(k / 1000) * S, S, S); }
    }
    if (hit) { pages++; grid.append(...[[A, a], [B, b]].map(([s, it], j) => el('figure', {}, el('figcaption', { textContent: `${j ? '新版' : '舊版'}第 ${i + 1} 頁${s ? '' : '（沒有這一頁）'}` }), ...(s ? [s.c] : [])))); }
  }
  return { files: [], nodes: [el('div', { className: 'big', textContent: count || pages ? `文字有 ${count} 處不同，畫面有 ${pages} 頁不同` : '沒有找到差異' }), ...(cut ? [el('p', { textContent: '文件太長，只比較畫面。' })] : count ? [el('h3', { textContent: '文字差異（紅色是刪掉的，藍色是新增的）' }), view] : []), ...(pages ? [el('h3', { textContent: '畫面差異（粉紅色是不同的地方）' }), grid] : [])], notes: ['掃描檔要先做「文字辨識 OCR」才能比較文字。'] };
}

function trim(c) {
  const g = c.getContext('2d'), { width: w, height: h } = c, a = g.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 <= x0 || y1 <= y0) return null; const t = el('canvas', { width: x1 - x0 + 9, height: y1 - y0 + 9 }); t.getContext('2d').drawImage(c, 4 - x0, 4 - y0); return t;
}
function formView(it, box, changed) {
  const vals = {}, wrap = el('div', { className: 'forms' }); box.append(wrap);
  (async () => {
    for (let n = 0; n < it.pages; n++) {
      const p = await it.pdf.getPage(n + 1), an = (await p.getAnnotations()).filter(a => a.fieldType && a.fieldType !== 'Sig' && !a.pushButton && !a.readOnly); if (!an.length) continue;
      const vp = p.getViewport({ scale: 1 }), s = await flatPage(it, n, 1800), sheet = el('div', { className: 'sheet' }, s.c); sheet.style.aspectRatio = `${vp.width} / ${vp.height}`; sheet.style.maxWidth = vp.width > vp.height ? '100%' : '820px';
      for (const a of an) {
        const [x0, y0, x1, y1] = vp.convertToViewportRectangle(a.rect), b = { n, x: Math.min(x0, x1) / vp.width, y: Math.min(y0, y1) / vp.height, w: Math.abs(x1 - x0) / vp.width, h: Math.abs(y1 - y0) / vp.height, value: a.buttonValue }, kind = a.checkBox ? 'check' : a.radioButton ? 'radio' : a.fieldType === 'Ch' ? 'pick' : 'text';
        const v = vals[a.fieldName] ||= { name: a.fieldName, type: kind, multi: a.multiLine, boxes: [], now: kind === 'check' ? !!a.fieldValue && a.fieldValue !== 'Off' : (Array.isArray(a.fieldValue) ? a.fieldValue[0] : a.fieldValue) || '' }; v.was = v.now; v.boxes.push(b);
        const f = kind === 'pick' ? el('select', {}, new Option('', ''), ...(a.options || []).map(x => new Option(x.displayValue, x.exportValue))) : kind === 'text' && a.multiLine ? el('textarea') : el('input', { type: kind === 'check' ? 'checkbox' : kind === 'radio' ? 'radio' : 'text' });
        f.name = 'pdf_' + a.fieldName; f.autocomplete = 'off'; f.setAttribute('aria-label', a.alternativeText || a.fieldName); if (kind === 'check') f.checked = v.now; else if (kind === 'radio') f.checked = v.now === a.buttonValue; else f.value = v.now;
        f.addEventListener('input', () => { v.now = kind === 'check' ? f.checked : kind === 'radio' ? a.buttonValue : f.value; if (kind === 'text') document.getElementsByName(f.name).forEach(q => q.value = f.value); changed(); });
        f.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`; sheet.append(f);
      }
      wrap.append(el('div', { className: 'sm', textContent: `第 ${n + 1} 頁` }), sheet);
    }
    if (!Object.keys(vals).length) wrap.append(el('p', { className: 'er', textContent: '這個 PDF 沒有可以填寫的欄位。請改用「編輯 PDF」加上文字。' }));
  })().catch(e => { console.error(e); say('無法讀取這份表單的欄位。'); });
  return () => vals;
}

/* ---------- 畫面 ---------- */
let tool = null, items = [], o = {}, extra = null, busy = false, dragged = null;
const PIC = {
  sum: 'M10 8h20v24H10zM15 15h10M15 20h10M15 25h5M31 6v6M28 9h6', tr: 'M8 11h13M14.500 8v3M18 11c-1 5-5 9-10 11M11 15c2 4 5 6 8 7M20 32l6-14 6 14M22 28h8',
  merge: 'M9 13h9v6h6v11H9zM22 9h9v14h-4', split: 'M9 9h9v22H9zM22 9h9v9h-9zM22 22h9v9h-9z', extract: 'M10 9h12v22H10zM25 20h8M30 16l4 4-4 4', remove: 'M10 9h14l6 6v16H10zM15 23h10', organize: 'M9 9h9v9H9zM22 9h9v9h-9zM9 22h9v9H9zM22 22h9v9h-9z', scan: 'M9 14V9h5M26 9h5v5M31 26v5h-5M14 31H9v-5M9 20h22',
  compress: 'M20 8v9M16 13l4 4 4-4M20 32v-9M16 27l4-4 4 4M9 20h22', repair: 'M12 31l11-11a6 6 0 0 0 8-8l-4 4-4-4 4-4a6 6 0 0 0-8 8L8 27z', ocr: 'M9 14V9h5M26 9h5v5M31 26v5h-5M14 31H9v-5M15 16h10M20 16v10', img2pdf: 'M8 10h24v20H8zM8 26l7-7 6 6 4-4 7 6M25 15h1', pdf2img: 'M8 10h24v20H8zM8 26l7-7 6 6 4-4 7 6M14 15h1',
  pdf2word: 'M10 8h14l6 6v18H10zM14 18l2.500 9 3.500-8 3.500 8 2.500-9', pdf2ppt: 'M8 10h24v16H8zM20 26v6M14 32h12M17 21v-7h4a2 2 0 0 1 0 5h-4', pdf2excel: 'M9 9h22v22H9zM9 16h22M9 23h22M17 9v22', pdf2md: 'M8 12h24v16H8zM12 24v-8l4 4 4-4v8M26 16v8M23 21l3 3 3-3',
  edit: 'M10 30l2-7L26 9l5 5-14 14zM23 12l5 5', rotate: 'M30 20a10 10 0 1 1-3-7M27 7v6h-6', number: 'M10 8h20v24H10zM18 25l3-2v6M18 29h6', water: 'M20 8c6 8 8 11 8 15a8 8 0 0 1-16 0c0-4 2-7 8-15z', crop: 'M14 7v19h19M7 14h19v19', form: 'M9 10h22v7H9zM9 22h6v6H9zM19 25h12',
  sign: 'M8 28c6-14 11-18 12-13s-7 13-3 13 5-6 8-6 1 5 7 4', redact: 'M10 8h20v24H10zM14 15h12M14 20h12v3H14zM14 28h8', lock: 'M11 18h18v13H11zM15 18v-4a5 5 0 0 1 10 0v4', unlock: 'M11 18h18v13H11zM15 18v-4a5 5 0 0 1 9.500-2', compare: 'M8 10h10v20H8zM22 10h10v20H22zM11 16h4M25 16h4M25 21h4'
};
const icon = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 40 40'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PIC[id]); s.append(p); return s; };
function home() {
  $('cats').replaceChildren(...CATS.map(([id, name]) => el('section', { className: 'cat', id: 'cat-' + id }, el('h2', { textContent: name }), el('div', { className: 'cards' }, ...TOOLS.filter(t => t.cat === id).map(t => el('a', { href: '#' + t.id, className: 'card' }, icon(t.id), el('span', {}, el('b', { textContent: t.name }), el('small', { textContent: t.desc }))))))));
  const ai = (MODE === 'web' ? '' : 'https://orchidtea.github.io/pdf-tools/') + 'ai.html';
  $('cats').append(el('section', { className: 'cat', id: 'cat-ai' }, el('h2', { textContent: 'AI 智慧' }), el('p', { textContent: '這兩項需要網路和自己的 API 金鑰，會在另一個頁面開啟。文件的文字會送到你選的 AI 服務，送出前可以先檢查和遮住個資。' }), el('div', { className: 'cards' }, ...[['sum', 'AI 摘要', '整理長文件的重點，也能自己下指示'], ['tr', 'AI 翻譯', '翻譯成中文、英文、日文等語言']].map(([id, n, d]) => el('a', { href: ai + '#' + id, className: 'card', ...(MODE === 'web' ? {} : { target: '_blank', rel: 'noopener noreferrer' }) }, icon(id), el('span', {}, el('b', { textContent: n }), el('small', { textContent: d })))))));
  $('cant').replaceChildren(...CANT.map(([a, b, c]) => el('div', {}, el('b', { textContent: a }), el('p', { textContent: b }), el('p', {}, el('strong', { textContent: '可以這樣做：' }), c))));
}
function free() { for (const i of items) { i.pdf?.destroy(); i.bmp?.close(); } items = []; }
function route() {
  const t = TOOLS.find(t => '#' + t.id === location.hash) || null; if (t === tool && t) return; free(); tool = t; stale(); say('');
  document.body.classList.toggle('work', !!t); $('home').hidden = !!t; $('tool').hidden = !t; if (!t) { if (!location.hash.startsWith('#cat-')) scrollTo(0, 0); return; }
  $('tname').replaceChildren(icon(t.id), t.name); $('tdesc').textContent = t.desc + '。'; $('tip').textContent = t.tip || ''; $('tip').hidden = !t.tip;
  $('fm').accept = { pdf: '.pdf', img: '.jpg,.jpeg,.png,.webp,.bmp', both: '.pdf,.jpg,.jpeg,.png,.webp,.bmp' }[t.take]; $('fm').multiple = !!t.multi;
  $('dl').textContent = t.multi ? '選擇檔案，或拖到這裡' : '選擇一個 PDF，或拖到這裡'; $('ds').textContent = { pdf: '支援 PDF', img: '支援 JPG、PNG', both: '支援 PDF、JPG、PNG' }[t.take] + (t.multi ? '，可一次選多個' : ''); $('run').textContent = t.go;
  options(); draw(); scrollTo(0, 0);
}
function options() {
  o = {}; const boxes = []; const show = () => boxes.forEach(([f, b]) => b.hidden = f.show ? !f.show(o) : false);
  for (const f of tool.opts || []) {
    const id = 'o-' + f.k; let i;
    if (f.opts) i = el('select', { id }, ...f.opts.map(([v, t]) => new Option(t, v))); else i = el('input', { id, type: f.t === 'check' ? 'checkbox' : f.t, autocomplete: f.t === 'password' ? 'new-password' : 'off' }); if (f.t === 'file') i.accept = 'image/*';
    if (f.min != null) i.min = f.min; if (f.step) i.step = f.step; if (f.max) i.max = f.max; if (f.t === 'check') i.checked = f.v; else if (!f.opts && f.t !== 'file') { i.value = f.v; i.placeholder = f.k === 'rs' ? '例如 1-3, 5' : ''; }
    const get = () => o[f.k] = f.t === 'check' ? i.checked : f.t === 'file' ? i.files[0] : i.value; get(); i.addEventListener('input', () => { get(); show(); if (f.k === 'name' && !$('mo').hidden) return rename?.(); stale(); });
    boxes.push([f, el('label', { className: f.t === 'check' ? 'ck' : f.wide ? 'wide' : '' }, ...(f.t === 'check' ? [i, f.label] : [el('span', { textContent: f.label }), i]))]);
  }
  $('opts').replaceChildren(...boxes.map(b => b[1])); show();
}
let rename = null, ran = 0;
function stale() { $('mo').hidden = true; $('mo').replaceChildren(); $('happy').hidden = true; rename = null; ran++; }
function lockBox(it, done) { const pw = el('input', { type: 'password', autocomplete: 'off', ariaLabel: '開啟密碼' }), go = async () => { it.password = pw.value; await openPdf(it); done(); }; pw.onkeydown = e => { if (e.key === 'Enter') go(); }; return el('div', { className: 'rg' }, pw, el('button', { textContent: '解鎖', onclick: go })); }
const ready = () => items.length && items.every(i => i.state === 'ok' || tool.broken && i.state === 'bad');
function draw() {
  const many = tool.multi; $('barr').hidden = !items.length; $('cnt').textContent = many ? `${items.length} 個檔案${tool.order && items.length > 1 ? '，由上到下排列，可以拖曳' : ''}` : ''; $('sort').hidden = !tool.order || items.length < 2; $('opts').hidden = !items.length; $('run').hidden = !items.length; $('run').disabled = busy || !ready();
  $('list').replaceChildren(...items.map((it, i) => {
    const info = el('div', {}, el('div', { className: 'nm', textContent: it.name }));
    if (it.state === 'ok') {
      info.append(el('div', { className: 'sm', textContent: `${it.kind === 'pdf' ? `PDF，${it.pages} 頁` : `照片，${it.bmp.width}×${it.bmp.height}`}，${size(it.bytes.length)}` }));
      if (tool.id === 'merge' && it.kind === 'pdf' && it.pages > 1) { const r = el('input', { type: 'text', value: it.range || '', placeholder: '全部，或 1-3, 5', id: 'r' + it.id }); r.oninput = () => { it.range = r.value; stale(); }; info.append(el('label', { className: 'rg' }, '頁碼', r)); }
    } else { info.append(el('div', { className: 'er', textContent: it.error })); if (it.state === 'locked') info.append(lockBox(it, () => { draw(); body(); })); }
    const btn = (t, title, onclick, disabled = false) => { const b = el('button', { textContent: t, title, onclick, disabled }); b.setAttribute('aria-label', `${title}：${it.name}`); return b; }, move = d => { items.splice(i, 1); items.splice(i + d, 0, it); stale(); draw(); };
    const li = el('li', { className: 'it', draggable: !!tool.order }, thumb(it), info, el('div', { className: 'bar' }, ...(tool.order ? [btn('↑', '上移', () => move(-1), !i), btn('↓', '下移', () => move(1), i === items.length - 1)] : []), ...(tool.order && tool.id !== 'compare' ? [btn('旋轉', '順時針轉 90 度', () => { it.turn = (it.turn + 90) % 360; stale(); draw(); }, it.state !== 'ok')] : []), btn('移除', '移除', () => { it.pdf?.destroy(); it.bmp?.close(); items.splice(i, 1); stale(); draw(); body(); })));
    if (tool.order) {
      li.ondragstart = e => { if (e.target.closest?.('input')) return e.preventDefault(); dragged = it; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); li.classList.add('drag'); }; li.ondragend = () => { dragged = null; li.classList.remove('drag'); }; li.ondragover = e => { if (dragged) e.preventDefault(); };
      li.ondrop = e => { if (!dragged || dragged === it) return; e.preventDefault(); const to = items.indexOf(it); items.splice(items.indexOf(dragged), 1); items.splice(to, 0, dragged); dragged = null; stale(); draw(); };
    }
    return li;
  }));
}
function body() {   // 需要看頁面的工具：選頁、整理、在頁面上標記、填表單
  const b = $('body'); b.replaceChildren(); b.onkeydown = null; extra = null; const it = items[0]; if (!tool.ui || it?.state !== 'ok') return;
  if (tool.ui === 'stage') return void (extra = stage(it, tool, b, stale)); if (tool.ui === 'form') return void (extra = formView(it, b, stale));
  const grid = el('div', { className: 'grid' }); 
  if (tool.ui === 'pages') { pagesInto(grid, it.pdf); b.append(grid); return; }
  if (tool.ui === 'pick') {
    const set = new Set(), cnt = el('span', { className: 'grow' }), mark = () => { [...grid.children].forEach((c, i) => c.setAttribute('aria-pressed', set.has(i))); cnt.textContent = set.size ? `已選 ${set.size} 頁` : '點選頁面'; stale(); };
    pagesInto(grid, it.pdf, i => { set.has(i) ? set.delete(i) : set.add(i); mark(); }); b.append(el('div', { className: 'bar' }, cnt, el('button', { textContent: '全選', onclick: () => { for (let i = 0; i < it.pages; i++) set.add(i); mark(); } }), el('button', { textContent: '取消選取', onclick: () => { set.clear(); mark(); } })), grid); mark(); extra = () => [...set].sort((a, c) => a - c); return;
  }
  const label = () => [...grid.children].forEach((c, i) => c.querySelector('span').textContent = `第 ${i + 1} 頁`), done = () => { label(); stale(); };
  const card = (p, blank) => {
    const c = el('div', { className: 'pg' }, el('span')), hold = el('div', { className: 'th' }); c.plan = p; c.prepend(hold); if (blank) hold.append(el('div', { className: 'blank' })); else lazy(hold, () => drawPage(it.pdf, p.n + 1, hold, p.turn));
    c.append(el('div', { className: 'mini' }, ...(blank ? [] : [el('button', { textContent: '旋轉', onclick: () => { p.turn = (p.turn + 90) % 360; hold.replaceChildren(); drawPage(it.pdf, p.n + 1, hold, p.turn); stale(); } })]), el('button', { textContent: '刪除', onclick: () => { c.remove(); done(); } }))); return c;
  };
  for (let n = 0; n < it.pages; n++) grid.append(card({ n, turn: 0 }));
  const pad = el('button', { textContent: '在最後插入空白頁', onclick: async () => { const v = await viewOf(it, 0), c = card({ w: v.width, h: v.height }, true); grid.append(c); movable(c, grid, done); done(); } });
  b.append(el('div', { className: 'bar' }, el('span', { className: 'grow', textContent: '用滑鼠拖曳頁面就能換順序' }), pad, el('button', { textContent: '全部復原', onclick: body })), grid); [...grid.children].forEach(c => movable(c, grid, done)); label(); extra = () => [...grid.children].map(c => c.plan);
}
async function add(files) {
  if (busy) return; const bad = []; files = [...files]; if (!tool.multi) { free(); files = files.slice(0, 1); } if (tool.max) files = files.slice(0, Math.max(0, tool.max - items.length));
  for (const f of files) {
    const kind = isPdf(f) ? 'pdf' : /\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(f.name) || f.type.startsWith('image/') ? 'img' : null;
    if (!kind || tool.take !== 'both' && tool.take !== kind) { bad.push(f.name); continue; } say(`讀取中：${f.name}`);
    try { const it = await read(f, kind); await (kind === 'pdf' ? openPdf : openImage)(it); items.push(it); } catch { bad.push(f.name); }
  }
  stale(); draw(); body(); say(bad.length ? `這個工具不能使用，已略過：${bad.join('、')}` : '');
}
const isPdf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
const read = async (f, kind) => ({ id: ++uid, name: f.name, kind, turn: 0, bytes: new Uint8Array(await f.arrayBuffer()) });
function pagesInto(grid, pdf, click) { for (let n = 1; n <= pdf.numPages; n++) { const b = el(click ? 'button' : 'div', { className: 'pg' }, el('span', { textContent: `第 ${n} 頁` })); if (click) b.onclick = () => click(n - 1); grid.append(b); lazy(b, () => drawPage(pdf, n, b)); } }

/* 拖曳換位置，滑鼠和左右方向鍵都可以 */
let held = null, before = null, dropped = false;
function movable(b, grid, commit) {
  b.draggable = true; b.tabIndex = 0; b.classList.add('mv'); b.title = '拖曳調整順序，也可以按左右方向鍵移動';
  b.ondragstart = e => { held = b; before = [...grid.children]; dropped = false; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); setTimeout(() => b.classList.add('drag')); };
  b.ondragenter = () => { if (held && held !== b && held.parentNode === grid) { const all = [...grid.children]; all.indexOf(held) < all.indexOf(b) ? b.after(held) : b.before(held); } };
  b.ondragend = () => { b.classList.remove('drag'); if (!dropped) grid.replaceChildren(...before); held = null; };
  b.onkeydown = e => { if (e.target !== b) return; const to = e.key === 'ArrowLeft' ? b.previousElementSibling : e.key === 'ArrowRight' ? b.nextElementSibling : null; if (!to) return; e.preventDefault(); e.key === 'ArrowLeft' ? to.before(b) : to.after(b); b.focus(); commit(); };
  grid.ondragover = e => { if (held) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }; grid.ondrop = e => { if (held) { e.preventDefault(); e.stopPropagation(); dropped = true; commit(); } };
}
let sorting = Promise.resolve();
function sortable(grid, file, undo, sizeBox) {
  const first = [...grid.children], original = file[1], mine = ran, number = () => [...grid.children].forEach((b, i) => b.querySelector('span').textContent = `第 ${i + 1} 頁`);
  const commit = () => {
    const order = [...grid.children].map(b => first.indexOf(b)), same = order.every((n, i) => n === i); number(); undo.disabled = same;
    sorting = sorting.then(async () => { if (mine !== ran) return; if (same) file[1] = original; else { const out = await PDFDocument.create(); for (const p of await out.copyPages(await PDFDocument.load(original, { updateMetadata: false }), order)) out.addPage(p); file[1] = await finish(out); } sizeBox.textContent = size(file[1].length); })
      .catch(e => { console.error(e); grid.replaceChildren(...first); file[1] = original; number(); say('無法調整這份 PDF 的順序，已恢復原本順序。'); });
  };
  first.forEach(b => movable(b, grid, commit)); undo.onclick = () => { grid.replaceChildren(...first); commit(); };
}
async function results(r) {
  const out = $('mo'), one = r.files.length === 1 ? r.files[0] : null, kids = [];
  if (r.nodes) kids.push(...r.nodes);
  if (one) {
    const big = el('div', { className: 'big', textContent: size(one[1].length), id: 'osz' }), btn = el('button', { className: 'go', id: 'save', textContent: '存檔：' + one[0], onclick: async () => { await sorting; save(one[0], one[1]); } }), over = r.mb && one[1].length > r.mb * 1e6;
    if (over) big.classList.add('er'); kids.push(big); if (r.sort) rename = () => { one[0] = cleanName(o.name) + '.pdf'; btn.textContent = '存檔：' + one[0]; };
    let pdf = null; if (one[0].endsWith('.pdf') && tool.id !== 'lock') pdf = await view(one[1]);
    if (pdf) kids.push(el('div', { textContent: `共 ${pdf.numPages} 頁` + (r.mb && !over ? `，符合 ${r.mb} MB 上限` : '') })); kids.push(...(r.notes || []).map(t => el('p', { textContent: t })), el('div', {}, btn));
    if (pdf) { const grid = el('div', { className: 'grid' }); pagesInto(grid, pdf); if (r.sort && pdf.numPages > 1) { const undo = el('button', { id: 'undo', textContent: '恢復原本順序', disabled: true }); kids.push(el('div', { className: 'bar' }, el('span', { className: 'grow', textContent: '拖曳頁面可以調整順序，存檔會照下面的順序。之後若改了上面的檔案或設定，要重新製作並重排。' }), undo)); sortable(grid, one, undo, big); } kids.push(grid); }
  } else if (r.files.length) {
    kids.push(el('div', { className: 'big', textContent: `${r.files.length} 個檔案` }), ...(r.notes || []).map(t => el('p', { textContent: t })), el('div', {}, el('button', { className: 'go', id: 'savez', textContent: '全部存成一個 ZIP', onclick: () => save(r.zip || tool.name.replace(/\s/g, '') + '.zip', fflate.zipSync(unique(r.files), { level: 0 })) })), ...r.files.map(([n, b]) => el('div', { className: 'fl' }, el('div', {}, el('div', { className: 'nm', textContent: n }), el('div', { className: 'sm', textContent: size(b.length) })), el('button', { textContent: '存檔', onclick: () => save(n, b) }))));
  } else kids.push(...(r.notes || []).map(t => el('p', { textContent: t })));
  out.replaceChildren(...kids); out.hidden = false; $('happy').hidden = false; out.scrollIntoView({ block: 'nearest' });
}
const unique = files => { const z = {}; for (const [n, b] of files) { const [, a, x] = /^(.*)(\.[^.]+)$/.exec(n); let m = n; for (let k = 2; z[m]; k++) m = `${a}_${k}${x}`; z[m] = b; } return z; };
$('run').onclick = async () => {
  if (busy) return; busy = true; document.body.classList.add('busy'); $('run').disabled = true; stale(); say('處理中…'); const me = tool, mine = ran, list = items.slice(); await tick();
  try { const r = await me.run(list, { ...o }, extra?.()); if (me === tool && mine === ran) { say(''); await results(r); } }
  catch (e) { console.error(e); if (me === tool) say(e instanceof Oops ? e.message : '處理失敗，這個檔案的結構可能有問題。可以先用「修復 PDF」處理，再試一次。'); }
  busy = false; document.body.classList.remove('busy'); if (tool) $('run').disabled = !ready();
};
$('fm').onchange = e => { add([...e.target.files]).then(() => e.target.value = ''); };
$('sort').onclick = () => { items.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true })); stale(); draw(); };
$('clear').onclick = () => { free(); stale(); draw(); body(); say(''); };
addEventListener('dragover', e => { if (tool && e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('over'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { document.body.classList.remove('over'); const f = [...e.dataTransfer.files]; if (!f.length) return; e.preventDefault(); if (tool) add(f); });
addEventListener('hashchange', route);
home(); route();
