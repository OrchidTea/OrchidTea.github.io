// 辨識引擎：在背景執行緒跑；瀏覽器不支援時，網頁會直接載入這個檔案。
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
import * as C from './core.js';
const FILES = [['vendor/ort-wasm-simd-threaded.wasm', 14848852], ['model/det.onnx', 9929594], ['model/rec.onnx', 21234383], ['model/dict.txt', 74946]];
export const TOTAL = FILES.reduce((a, f) => a + f[1], 0);
let net = null;

async function get(path, tick) {
  const r = await fetch(new URL(path, import.meta.url)); if (!r.ok) throw new Error('下載不到 ' + path.split('/').pop() + '（' + r.status + '）');
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); tick(b.length); return b; }
  const R = r.body.getReader(), list = []; let n = 0;
  for (;;) { const { done, value } = await R.read(); if (done) break; list.push(value); n += value.length; tick(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const v of list) { out.set(v, o); o += v.length; } return out;
}
export async function init(_, tell) {
  if (net) return;
  let n = 0, last = 0; const tick = k => { n += k; if (n - last > 3e5 || n >= TOTAL) { last = n; tell({ load: Math.min(1, n / TOTAL) }); } };
  const [wasm, det, rec, dict] = await Promise.all(FILES.map(f => get(f[0], tick)));
  tell({ load: 1, start: true });
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm;
  net = await C.nets(ort, det, rec, new TextDecoder().decode(dict));
}
export async function page({ img, mark }, tell) {    // mark：其他頁找到的標記位置，這頁沒認出來時用
  const r = await C.page(img, net, p => tell({ part: p })), m = r.mark || mark || null, c = C.clean(img, r, m);
  return { lines: r.lines, mark: m, found: !!r.mark, scale: r.scale, clean: c };
}
export const split = ({ img, scale }) => C.split(img, scale);
