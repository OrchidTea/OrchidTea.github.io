// 把 PDF、整頁圖片的 PowerPoint 或一般圖片，變成一頁一頁的畫布。
const MAX = 2200;                                    // 每頁最寬幾個像素：夠清楚，手機記憶體也撐得住
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL(src, import.meta.url); s.onload = ok; s.onerror = () => no(new Error('下載不到 ' + src.split('/').pop())); document.head.append(s); });
let zip = null; export const needZip = () => zip ||= script('vendor/jszip.min.js');
let ppt = null; export const needPpt = () => ppt ||= needZip().then(() => script('vendor/pptxgen.min.js'));

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
async function drawn(blob) {
  const b = await createImageBitmap(blob), f = Math.min(1, MAX / Math.max(b.width, b.height)), c = canvas(Math.round(b.width * f), Math.round(b.height * f)), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close?.(); return c;
}
const ext = n => (/\.([a-z0-9]+)$/i.exec(n) || [])[1]?.toLowerCase() || '';

export async function open(files) {                  // 回傳 {name, pages:[()=>畫布], skipped:[沒有整頁圖片的頁碼]}
  const f = files[0], e = ext(f.name), name = f.name.replace(/\.[^.]+$/, '');
  if (e === 'pdf' || f.type === 'application/pdf') return { name, skipped: [], ...await pdf(f) };
  if (e === 'pptx') return { name, ...await slides(f) };
  if (e === 'ppt') throw new Error('舊版的 .ppt 讀不了，請先另存成 .pptx 或 PDF。');
  const pics = files.filter(x => /^image\/(png|jpe?g|webp)$/.test(x.type) || /^(png|jpe?g|webp)$/.test(ext(x.name)));
  if (!pics.length) throw new Error('這個格式讀不了，請選 PDF、PPTX、PNG 或 JPG。');
  pics.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW', { numeric: true }));
  return { name: pics[0].name.replace(/\.[^.]+$/, ''), skipped: [], pages: pics.map(p => () => drawn(p)) };
}
async function pdf(f) {
  const J = await import('./vendor/pdf.min.mjs'), at = p => new URL(p, import.meta.url).href; J.GlobalWorkerOptions.workerSrc = at('vendor/pdf.worker.min.mjs');
  let doc; try { doc = await J.getDocument({ data: new Uint8Array(await f.arrayBuffer()), wasmUrl: at('vendor/') }).promise; }
  catch (x) { throw new Error(x?.name === 'PasswordException' ? '這份 PDF 有設密碼，請先解除密碼再試。' : '這份 PDF 打不開：' + (x?.message || x)); }
  return { pages: Array.from({ length: doc.numPages }, (_, i) => async () => {
    const p = await doc.getPage(i + 1), v = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 1920 / Math.max(v.width, v.height) }), c = canvas(Math.round(vp.width), Math.round(vp.height));
    await p.render({ canvas: c, viewport: vp, background: '#fff' }).promise; p.cleanup(); return c;
  }), close: () => doc.loadingTask?.destroy?.() };
}
async function slides(f) {
  await needZip(); let z; try { z = await JSZip.loadAsync(f); } catch { throw new Error('這份 PowerPoint 打不開，檔案可能壞了或有設密碼。'); }
  const xml = async p => new DOMParser().parseFromString(await z.file(p).async('string'), 'application/xml'), all = (d, n) => [...d.getElementsByTagNameNS('*', n)];
  const rels = async p => { const q = p.replace(/([^/]+)$/, '_rels/$1.rels'); return z.file(q) ? all(await xml(q), 'Relationship') : []; };
  const full = (from, t) => t[0] === '/' ? t.slice(1) : new URL(t, 'http://x/' + from).pathname.slice(1);
  const R = Object.fromEntries((await rels('ppt/presentation.xml')).map(r => [r.getAttribute('Id'), full('ppt/presentation.xml', r.getAttribute('Target'))]));
  const list = all(await xml('ppt/presentation.xml'), 'sldId').map(s => R[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id')]).filter(Boolean), pages = [], skipped = [];
  for (const [i, s] of list.entries()) {
    let best = null;
    for (const r of await rels(s)) { const p = full(s, r.getAttribute('Target') || ''); if (!/\/image$/.test(r.getAttribute('Type') || '') || !/\.(png|jpe?g|webp)$/i.test(p) || !z.file(p)) continue; const b = await z.file(p).async('uint8array'); if (!best || b.length > best.n) best = { n: b.length, p }; }
    if (!best || best.n < 2e4) { skipped.push(i + 1); continue; }
    pages.push(async () => drawn(await z.file(best.p).async('blob')));
  }
  if (!pages.length) throw new Error('這份 PowerPoint 裡沒有整頁的圖片，看起來本來就可以編輯。');
  return { pages, skipped };
}
