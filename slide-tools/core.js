// 影像與文字處理：不碰網頁元件，瀏覽器和 node 都能跑。圖片一律是 {d:RGBA, w, h}。
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const CJK = /[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/;
const med = a => { if (!a.length) return 0; const s = Float32Array.from(a).sort(); return s[s.length >> 1]; };
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const MARK = /notebook\s*l\s*m|gemini\s*notebook/i;

// ---- 文字偵測 ----
function toTensor(img, tw, th, pw = tw) {            // 雙線性縮放，BGR，-1..1；右側補 0
  const out = new Float32Array(3 * th * pw), n = th * pw, { d, w, h } = img;
  for (let y = 0; y < th; y++) {
    const fy = clamp((y + .5) * h / th - .5, 0, h - 1), y0 = fy | 0, y1 = Math.min(y0 + 1, h - 1), b = fy - y0;
    for (let x = 0; x < tw; x++) {
      const fx = clamp((x + .5) * w / tw - .5, 0, w - 1), x0 = fx | 0, x1 = Math.min(x0 + 1, w - 1), a = fx - x0;
      const p = (y0 * w + x0) * 4, q = (y0 * w + x1) * 4, r = (y1 * w + x0) * 4, s = (y1 * w + x1) * 4;
      for (let c = 0; c < 3; c++) {
        const v = (d[p + c] * (1 - a) + d[q + c] * a) * (1 - b) + (d[r + c] * (1 - a) + d[s + c] * a) * b;
        out[(2 - c) * n + y * pw + x] = v / 127.5 - 1;
      }
    }
  }
  return out;
}
function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = list => { const s = []; for (const p of list) { while (s.length > 1 && (s.at(-1)[0] - s.at(-2)[0]) * (p[1] - s.at(-2)[1]) - (s.at(-1)[1] - s.at(-2)[1]) * (p[0] - s.at(-2)[0]) <= 0) s.pop(); s.push(p); } s.pop(); return s; };
  return pts.length < 3 ? pts : half(pts).concat(half([...pts].reverse()));
}
function minRect(pts) {                              // 最小外接矩形：{cx,cy,w,h,a}，a 在 ±45° 內
  const H = hull(pts); let best = null;
  for (let i = 0; i < H.length; i++) {
    const p = H[i], q = H[(i + 1) % H.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const s of H) { const u = s[0] * ux + s[1] * uy, v = -s[0] * uy + s[1] * ux; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    if (!best || (a1 - a0) * (b1 - b0) < best.area) best = { area: (a1 - a0) * (b1 - b0), w: a1 - a0, h: b1 - b0, cx: (a0 + a1) / 2 * ux - (b0 + b1) / 2 * uy, cy: (a0 + a1) / 2 * uy + (b0 + b1) / 2 * ux, a: Math.atan2(uy, ux) };
  }
  while (best.a > Math.PI / 4) { best.a -= Math.PI / 2; [best.w, best.h] = [best.h, best.w]; }
  while (best.a < -Math.PI / 4) { best.a += Math.PI / 2; [best.w, best.h] = [best.h, best.w]; }
  return best;
}
function components(m, w, h) {                       // 8 連通；回傳標籤和每塊的範圍
  const lab = new Int32Array(w * h), st = new Int32Array(w * h), box = [null]; let n = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || lab[i]) continue;
    let top = 0; st[top++] = i; lab[i] = ++n; const b = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    while (top) {
      const p = st[--top], x = p % w, y = (p / w) | 0; b.n++;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const q = yy * w + xx; if (m[q] && !lab[q]) { lab[q] = n; st[top++] = q; } }
    }
    box.push(b);
  }
  return { lab, box };
}
function boxes(prob, w, h, sx, sy) {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; m[i] = prob[i] > .3 || (x && prob[i - 1] > .3) || (y && (prob[i - w] > .3 || (x && prob[i - w - 1] > .3))) ? 1 : 0; }
  const { lab, box } = components(m, w, h), out = [];
  for (let k = 1; k < box.length; k++) {
    const b = box[k], pts = [];
    for (let y = b.y0; y <= b.y1; y++) { let a = -1, z = -1; for (let x = b.x0; x <= b.x1; x++) if (lab[y * w + x] === k) { if (a < 0) a = x; z = x; } if (a >= 0) { pts.push([a, y]); if (z > a) pts.push([z, y]); } }
    if (pts.length < 3) continue;
    const r = minRect(pts); if (Math.min(r.w, r.h) < 3) continue;
    const c = Math.cos(r.a), s = Math.sin(r.a); let sum = 0, n = 0;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const dx = x - r.cx, dy = y - r.cy; if (Math.abs(dx * c + dy * s) <= r.w / 2 && Math.abs(dy * c - dx * s) <= r.h / 2) { sum += prob[y * w + x]; n++; } }
    if (!n || sum / n < .5) continue;
    const e = r.w * r.h * 1.6 / (2 * (r.w + r.h));
    out.push({ cx: r.cx * sx, cy: r.cy * sy, w: (r.w + 2 * e) * sx, h: (r.h + 2 * e) * sy, a: r.a });
  }
  return out.filter(r => r.w > 3 && r.h > 3);
}
function patch(img, r, pad) {                        // 沿文字方向取出一塊；a=0 時就是原圖像素
  const c = Math.cos(r.a), s = Math.sin(r.a), w = Math.ceil(r.w) + 2 * pad, h = Math.ceil(r.h) + 2 * pad;
  let ox = r.cx - c * w / 2 + s * h / 2, oy = r.cy - s * w / 2 - c * h / 2; if (!r.a) { ox = Math.round(ox); oy = Math.round(oy); }
  const d = new Uint8ClampedArray(w * h * 4), W = img.w, H = img.h, D = img.d;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = clamp(ox + x * c - y * s, 0, W - 1), fy = clamp(oy + x * s + y * c, 0, H - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1), a = fx - x0, b = fy - y0, o = (y * w + x) * 4;
    const p = (y0 * W + x0) * 4, q = (y0 * W + x1) * 4, t = (y1 * W + x0) * 4, u = (y1 * W + x1) * 4;
    for (let k = 0; k < 3; k++) d[o + k] = (D[p + k] * (1 - a) + D[q + k] * a) * (1 - b) + (D[t + k] * (1 - a) + D[u + k] * a) * b;
    d[o + 3] = 255;
  }
  return { d, w, h, ox, oy, c, s };
}
const turn = p => { const o = { d: new Uint8ClampedArray(p.d.length), w: p.h, h: p.w }; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) for (let k = 0; k < 4; k++) o.d[((o.h - 1 - x) * o.w + y) * 4 + k] = p.d[(y * p.w + x) * 4 + k]; return o; };

export async function recognise(img, net, tick = () => {}) {
  const f = Math.min(1, 1536 / Math.max(img.w, img.h)), w = Math.max(32, Math.round(img.w * f / 32) * 32), h = Math.max(32, Math.round(img.h * f / 32) * 32);
  const prob = await net.det(toTensor(img, w, h), h, w), R = boxes(prob, w, h, img.w / w, img.h / h), out = [];
  tick(.4);
  for (let i = 0; i < R.length; i++) {
    const r = R[i]; if (Math.abs(r.a) < .02 || r.w < 2.2 * r.h || (r.w < 3.2 * r.h && Math.abs(r.a) < .09)) { const c = Math.abs(Math.cos(r.a)), s = Math.abs(Math.sin(r.a)), [a, b] = [r.w, r.h]; r.w = a * c + b * s; r.h = a * s + b * c; r.a = 0; }
    let p = patch(img, r, 0); const tall = p.h >= p.w * 1.5; if (tall) p = turn(p);
    const tw = Math.max(8, Math.ceil(48 * p.w / p.h)), pw = Math.max(320, tw), { data, T, C } = await net.rec(toTensor(p, tw, 48, pw), 48, pw), ch = []; let prev = 0, sc = 0;
    for (let t = 0; t < T; t++) { let b = 0, v = -1; for (let k = 0, o = t * C; k < C; k++) if (data[o + k] > v) { v = data[o + k]; b = k; } if (b && b !== prev) { ch.push({ c: net.dict[b], x: (t + .5) / T * pw / tw * r.w }); sc += v; } prev = b; }
    while (ch.length && !ch[0].c.trim()) ch.shift(); while (ch.length && !ch.at(-1).c.trim()) ch.pop();
    widen(ch); if (ch.length && sc / ch.length > .4) out.push({ text: ch.map(c => c.c).join(''), ch, score: Math.min(1, sc / ch.length), r, tall });
    tick(.4 + .4 * (i + 1) / R.length);
  }
  return out.sort((a, b) => Math.abs(a.r.cy - b.r.cy) < 10 * img.w / 1376 ? a.r.cx - b.r.cx : a.r.cy - b.r.cy);
}

// ---- 每行字的顏色、粗細、實際範圍，以及要擦掉的像素 ----
function dilate(m, w, h, r) {                        // 方形膨脹，兩趟滑動
  const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (m[y * w + x]) last = x; if (x - last <= r) t[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) last = x; if (last - x <= r) t[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (t[y * w + x]) last = y; if (y - last <= r) o[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (t[y * w + x]) last = y; if (last - y <= r) o[y * w + x] = 1; } }
  return o;
}
const FULL = { '(': '（', ')': '）', ',': '，', ':': '：', ';': '；', '!': '！', '?': '？' };
const widen = ch => ch.forEach((c, i) => { const n = q => q && CJK.test(q.c); if (FULL[c.c] && (n(ch[i - 1]) || (c.c === '(' && n(ch[i + 1])))) c.c = FULL[c.c]; });   // 夾在國字裡的半形標點換成全形
const PUNC = /[\s，。、：；！？「」『』（）【】《》〈〉,.:;!?()\[\]"'“”‘’…·・\-–—~～&+/%]/;
export const units = t => [...t].reduce((a, c) => a + (CJK.test(c) ? 1 : /[ilI.,:;'!|\s]/.test(c) ? .3 : /[mwMW@%]/.test(c) ? .85 : /[A-Z0-9&]/.test(c) ? .6 : .53), 0) || .5;
const inkUnits = t => Math.max(.3, units(t) - (/^[「『（【《〈]/.test(t) ? .45 : 0) - (/[，。、：；！？」』）】》〉]$/.test(t) ? .45 : 0));
function study(img, l, scale, mask) {
  const pad = Math.round(3 * scale), p = patch(img, l.r, pad), { w, h, d } = p, n = w * h, ring = [], at = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
  for (let x = 0; x < w; x++) ring.push(at(x), at((h - 1) * w + x)); for (let y = 1; y < h - 1; y++) ring.push(at(y * w), at(y * w + w - 1));
  let bg = [0, 1, 2].map(k => med(ring.map(c => c[k]))), rd = ring.map(c => dist3(c, bg)).sort((a, b) => a - b);
  l.rough = rd.filter(v => v > 26).length / rd.length;
  if (l.rough > .3) {                                // 邊緣壓到標籤框或插圖：改用這一塊裡最多的顏色當底色
    const q = new Map(); for (let i = 0; i < n; i += 2) { const c = at(i), k = (c[0] >> 4) * 256 + (c[1] >> 4) * 16 + (c[2] >> 4); (q.get(k) || q.set(k, []).get(k)).push(c); }
    const top = [...q.values()].sort((a, b) => b.length - a.length)[0], b2 = [0, 1, 2].map(k => med(top.map(c => c[k]))); let same = 0; for (let i = 0; i < n; i += 2) if (dist3(at(i), b2) < 26) same++;
    if (same / (n / 2) > .38) { bg = b2; l.rough = .3; rd = ring.map(c => dist3(c, bg)).filter(v => v < 26).sort((a, b) => a - b); if (!rd.length) rd = [6]; }
  }
  const noise = rd[rd.length * .8 | 0]; l.bg = bg;
  const D = new Float32Array(n), H = new Float64Array(256); for (let i = 0; i < n; i++) { D[i] = dist3(at(i), bg); H[Math.min(255, D[i] | 0)]++; }
  let sT = 0; for (let i = 0; i < 256; i++) sT += i * H[i]; let wB = 0, sB = 0, bv = -1, ot = 0; for (let i = 0; i < 256; i++) { wB += H[i]; if (!wB || wB === n) continue; sB += i * H[i]; const v = wB * (n - wB) * (sB / wB - (sT - sB) / (n - wB)) ** 2; if (v > bv) { bv = v; ot = i; } }
  const th = Math.max(ot * .55, noise * 1.15, 14), loose = new Uint8Array(n); for (let i = 0; i < n; i++) loose[i] = D[i] > th ? 1 : 0;
  // 字下面的底線、上下框線不是字，先挑出來保留
  const bar = new Uint8Array(n); if (!l.tall && !/[—_－]/.test(l.text)) { const { lab, box } = components(loose, w, h), flat = box.map(b => b && b.x1 - b.x0 > h * 1.1 && b.y1 - b.y0 < h * .2 && ((b.y0 + b.y1) / 2 > h * .78 || (b.y0 + b.y1) / 2 < h * .14)); if (flat.some(v => v)) for (let i = 0; i < n; i++) if (lab[i] && flat[lab[i]]) { bar[i] = 1; loose[i] = 0; } }
  const colour = (a, b) => { const c = []; for (let x = clamp(Math.floor(a), 0, w); x < clamp(Math.ceil(b), 0, w); x++) for (let y = 0; y < h; y++) if (loose[y * w + x]) c.push(y * w + x); if (c.length < 6) return null; const q = c.map(i => D[i]).sort((x, y) => x - y)[c.length * .7 | 0], k = c.filter(i => D[i] >= q); return [0, 1, 2].map(z => med(k.map(i => d[i * 4 + z]))); };
  const whole = colour(0, w) || bg, em = Math.min(l.r.h, l.r.w / inkUnits(l.text)) * .9, C = l.ch.map(c => l.tall || PUNC.test(c.c) ? null : colour(c.x + pad - em * .4, c.x + pad + em * .4));
  const runs = []; let cur = null;                   // 同一行有兩種顏色就分段；要連續兩個字都不同才算
  C.forEach((c, i) => { if (!c) return; const nx = C.slice(i + 1).find(v => v); if (!cur) runs.push(cur = { i: 0, c: [c] }); else { const m = [0, 1, 2].map(k => med(cur.c.map(v => v[k]))); if (dist3(c, m) > 62 && nx && dist3(nx, m) > 62 && dist3(nx, c) < 50) runs.push(cur = { i, c: [c] }); else cur.c.push(c); } });
  l.runs = runs.length > 1 ? runs.map(r => ({ i: r.i, color: [0, 1, 2].map(k => Math.round(med(r.c.map(v => v[k])))) })) : [{ i: 0, color: whole.map(Math.round) }];
  const edge = l.runs.map((r, k) => k ? (l.ch[r.i].x + l.ch[r.i - 1].x) / 2 + pad : 0), al = new Float32Array(n), ink = new Uint8Array(n);
  for (let x = 0, k = 0; x < w; x++) { while (k + 1 < edge.length && x >= edge[k + 1]) k++; const c = l.runs[k].color, v = c.map((q, z) => q - bg[z]), vv = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 || 1; for (let y = 0; y < h; y++) { const i = y * w + x, a = ((d[i * 4] - bg[0]) * v[0] + (d[i * 4 + 1] - bg[1]) * v[1] + (d[i * 4 + 2] - bg[2]) * v[2]) / vv; al[i] = clamp(a, 0, 1); ink[i] = loose[i] && a > .38 ? 1 : 0; } }
  let u0 = w, u1 = 0, v0 = h, v1 = 0, A = 0, P = 0, any = 0;
  const cs = new Int32Array(w), rs = new Int32Array(h); for (let i = 0; i < n; i++) if (ink[i]) { cs[i % w]++; rs[i / w | 0]++; any = 1; }
  if (any) { u0 = cs.findIndex(v => v > 1); u1 = cs.findLastIndex(v => v > 1) + 1; v0 = rs.findIndex(v => v > 1); v1 = rs.findLastIndex(v => v > 1) + 1; } if (!any || u1 <= u0 || v1 <= v0) { u0 = v0 = pad; u1 = w - pad; v1 = h - pad; }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; A += al[i]; P += Math.hypot(al[i + 1] - al[i - 1], al[i + w] - al[i - w]) / 2; }
  // 項目符號有時認不出來，但前面確實有一小點
  if (any && !l.tall && l.ch.length > 2 && CJK.test(l.ch[0].c) && !PUNC.test(l.ch[0].c)) { const e = l.r.w / units(l.text), a = l.ch[0].x + pad - e * .5 - u0; if (a > e * .5 && a < e * 1.8) { let k = u0; while (k < w && cs[k] > 1) k++; if (k - u0 < e * .45) { l.text = '・' + l.text; for (const q of l.runs) if (q.i) q.i++; l.ch.unshift({ c: '・', x: u0 - pad }); } } }
  const iw = u1 - u0, ih = v1 - v0, cx = p.ox + (u0 + u1) / 2 * p.c - (v0 + v1) / 2 * p.s, cy = p.oy + (u0 + u1) / 2 * p.s + (v0 + v1) / 2 * p.c;
  l.ink = { cx, cy, w: iw, h: ih, a: l.r.a }; const u = inkUnits(l.text), cjk = CJK.test(l.text);
  l.px = l.tall ? iw * 1.05 : cjk ? (units(l.text) > 2 ? Math.min(iw / u, ih * 1.15) : ih * 1.1) : Math.min(ih * 1.33, units(l.text) > 2.4 ? iw / u * 1.05 : 1e9);
  l.thick = P ? 2 * A / P / l.px : 0;
  // 要擦掉的範圍：字的本體往外擴一點，加上緊貼著字的外框或陰影
  const R = Math.max(2, Math.round(Math.max(2.2 * scale, l.px * .05))), body = dilate(ink, w, h, R), other = new Uint8Array(n); for (let i = 0; i < n; i++) other[i] = loose[i] && !body[i] ? 1 : 0;
  const { lab, box } = components(other, w, h), keep = box.map(b => b && b.x0 > 0 && b.y0 > 0 && b.x1 < w - 1 && b.y1 < h - 1 && Math.min(b.x1 - b.x0, b.y1 - b.y0) < l.px * .5 && !(b.x1 - b.x0 > l.px * 1.5 && b.y1 - b.y0 < l.px * .3));
  const extra = new Uint8Array(n); for (let i = 0; i < n; i++) extra[i] = lab[i] && keep[lab[i]] ? 1 : 0; const ex = dilate(extra, w, h, Math.max(1, R >> 1)); for (let i = 0; i < n; i++) if (ex[i]) body[i] = 1; const soft = dilate(bar, w, h, 1); for (let i = 0; i < n; i++) if (soft[i]) body[i] = 0;
  const W = img.w, HH = img.h, rx = (Math.abs(p.c) * w + Math.abs(p.s) * h) / 2 + 1, ry = (Math.abs(p.s) * w + Math.abs(p.c) * h) / 2 + 1, mx = p.ox + p.c * w / 2 - p.s * h / 2, my = p.oy + p.s * w / 2 + p.c * h / 2;
  for (let y = Math.max(0, Math.floor(my - ry)); y < Math.min(HH, my + ry); y++) for (let x = Math.max(0, Math.floor(mx - rx)); x < Math.min(W, mx + rx); x++) { const a = Math.round((x - p.ox) * p.c + (y - p.oy) * p.s), b = Math.round((y - p.oy) * p.c - (x - p.ox) * p.s); if (a >= 0 && b >= 0 && a < w && b < h && body[b * w + a]) mask[y * W + x] = 1; }
  l.area = { cx: mx, cy: my, w, h, a: l.r.a };
  // 相鄰兩個國字中間空太大，可能漏認標點
  const g = []; for (let i = 1; i < l.ch.length; i++) if (CJK.test(l.ch[i].c) && CJK.test(l.ch[i - 1].c) && !PUNC.test(l.ch[i].c + '') && !PUNC.test(l.ch[i - 1].c)) g.push([l.ch[i].x - l.ch[i - 1].x, i]);
  const gm = med(g.map(v => v[0])); l.gap = g.length > 3 ? g.filter(v => v[0] > gm * 1.6).map(v => v[1]) : [];
}

// ---- 補底：由周圍顏色平順接過去，再疊上附近的紙紋 ----
function lowpass(img, mask, r) {                     // 只平均沒被遮住的像素
  const { w, h, d } = img, out = new Float32Array(w * h * 3), acc = new Float64Array((w + 1) * 4), rows = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) { acc.fill(0, 0, 4); for (let x = 0; x < w; x++) { const i = y * w + x, k = mask[i] ? 0 : 1; acc[x * 4 + 4] = acc[x * 4] + k * d[i * 4]; acc[x * 4 + 5] = acc[x * 4 + 1] + k * d[i * 4 + 1]; acc[x * 4 + 6] = acc[x * 4 + 2] + k * d[i * 4 + 2]; acc[x * 4 + 7] = acc[x * 4 + 3] + k; } for (let x = 0; x < w; x++) { const a = Math.max(0, x - r) * 4, b = Math.min(w, x + r + 1) * 4, o = (y * w + x) * 4; for (let k = 0; k < 4; k++) rows[o + k] = acc[b + k] - acc[a + k]; } }
  const s = new Float64Array(4); for (let x = 0; x < w; x++) { s.fill(0); for (let y = 0; y < Math.min(r, h); y++) for (let k = 0; k < 4; k++) s[k] += rows[(y * w + x) * 4 + k]; for (let y = 0; y < h; y++) { if (y + r < h) for (let k = 0; k < 4; k++) s[k] += rows[((y + r) * w + x) * 4 + k]; if (y - r > 0) for (let k = 0; k < 4; k++) s[k] -= rows[((y - r - 1) * w + x) * 4 + k]; const i = y * w + x, n = s[3]; for (let k = 0; k < 3; k++) out[i * 3 + k] = n > .5 ? s[k] / n : d[i * 4 + k]; } }
  return out;
}
export function fill(img, mask, scale) {
  const { w, h } = img, out = { d: new Uint8ClampedArray(img.d), w, h }, low = lowpass(img, mask, Math.max(1, Math.round(1.5 * scale))), wide = dilate(mask, w, h, Math.round(4 * scale)), { lab, box } = components(wide, w, h);
  for (let k = 1; k < box.length; k++) {
    const b = box[k], bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, V = new Float32Array(bw * bh * 3), M = new Uint8Array(bw * bh), idx = [];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (b.y0 + y) * w + b.x0 + x, j = y * bw + x; M[j] = lab[i] === k && mask[i] ? 1 : 0; if (M[j]) idx.push(j); V[j * 3] = low[i * 3]; V[j * 3 + 1] = low[i * 3 + 1]; V[j * 3 + 2] = low[i * 3 + 2]; }
    if (!idx.length) continue; solve(V, M, bw, bh);
    // 紙紋：找一塊沒有字、變化小的鄰近區域借過來
    let best = null; const step = Math.max(2, Math.round(3 * scale)), sub = idx.filter((_, i) => i % Math.max(1, idx.length / 400 | 0) === 0);
    for (let s = 1; s <= 14; s++) for (const [ux, uy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) {
      const sx = Math.round(ux * s * step * 1.7), sy = Math.round(uy * s * step * 1.7); let bad = 0, e = 0, top = 0;
      for (const j of sub) { const x = b.x0 + j % bw + sx, y = b.y0 + (j / bw | 0) + sy; if (x < 0 || y < 0 || x >= w || y >= h || mask[y * w + x]) { bad++; continue; } const i = y * w + x; const q = Math.abs(img.d[i * 4] - low[i * 3]) + Math.abs(img.d[i * 4 + 1] - low[i * 3 + 1]); e += q; if (q > top) top = q; }
      if (bad > sub.length * .25) continue; const v = e / (sub.length - bad) + top * .6 + bad / sub.length * 8 + s * .05; if (!best || v < best.v) best = { v, sx, sy, e: e / (sub.length - bad) };
    }
    const lim = best ? Math.min(30, best.e * 1.8) : 0;
    for (const j of idx) { const x = b.x0 + j % bw, y = b.y0 + (j / bw | 0), i = y * w + x; let g = null; if (best) { const xx = x + best.sx, yy = y + best.sy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && !mask[yy * w + xx]) g = yy * w + xx; } for (let c = 0; c < 3; c++) out.d[i * 4 + c] = V[j * 3 + c] + (g === null ? 0 : clamp(img.d[g * 4 + c] - low[g * 3 + c], -lim, lim)) + .5; }
  }
  return out;
}
function solve(V, M, w, h) {                         // 拉普拉斯內插：先由縮小版求初值，再逐點鬆弛
  if (Math.min(w, h) > 6 && M.some(v => v)) {
    const W = (w + 1) >> 1, H = (h + 1) >> 1, v = new Float32Array(W * H * 3), m = new Uint8Array(W * H); let known = 0, un = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let n = 0; const s = [0, 0, 0]; for (let q = 0; q < 4; q++) { const xx = x * 2 + (q & 1), yy = y * 2 + (q >> 1); if (xx < w && yy < h && !M[yy * w + xx]) { n++; const j = (yy * w + xx) * 3; s[0] += V[j]; s[1] += V[j + 1]; s[2] += V[j + 2]; } } const j = y * W + x; if (n) { v[j * 3] = s[0] / n; v[j * 3 + 1] = s[1] / n; v[j * 3 + 2] = s[2] / n; known++; } else { m[j] = 1; un++; } }
    if (known) { if (un) solve(v, m, W, H); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (M[j]) { const q = ((y >> 1) * W + (x >> 1)) * 3; V[j * 3] = v[q]; V[j * 3 + 1] = v[q + 1]; V[j * 3 + 2] = v[q + 2]; } } }
  }
  const L = []; for (let j = 0; j < M.length; j++) if (M[j]) L.push(j);
  for (let it = 0; it < 24; it++) for (const j of L) { const x = j % w, y = j / w | 0; for (let c = 0; c < 3; c++) { let s = 0, n = 0; if (x) { s += V[(j - 1) * 3 + c]; n++; } if (x < w - 1) { s += V[(j + 1) * 3 + c]; n++; } if (y) { s += V[(j - w) * 3 + c]; n++; } if (y < h - 1) { s += V[(j + w) * 3 + c]; n++; } const o = V[j * 3 + c]; V[j * 3 + c] = o + 1.5 * (s / n - o); } }
}

// ---- 一頁 ----
export async function page(img, net, tick) {
  const scale = img.w / 1376, W = img.w, H = img.h, all = await recognise(img, net, tick), marks = [], lines = [];
  for (const l of all) (MARK.test(l.text) && l.r.cx > W * .7 && l.r.cy > H * .88 ? marks : lines).push(l);
  const mask = new Uint8Array(W * H); for (const l of lines) study(img, l, scale, mask);
  for (const l of lines) {
    l.on = !l.tall && l.score >= .75 && l.rough < .45 && !/^[口囗回十一丨〇○●oOxX×＋+\-—_|·.。]{1,3}$/.test(l.text) && !/^[^\p{L}\p{N}]+$/u.test(l.text);
    if (/^\d{1,2}[.．、]?$/.test(l.text) && badge(img, l)) l.on = false;   // 圓圈裡的編號：留著圖片，樣子最準
    l.check = l.score < .93 || l.gap.length > 0 || /[\ue000-\uf8ff]/.test(l.text); l.bold = l.thick > .092 + .35 / Math.max(3, l.px - 12); delete l.ch;
  }
  for (const l of lines) if (units(l.text) <= 4) {   // 字太少時粗細量不準，跟著同一段的長句
    const e = q => q.ink.cx - q.ink.w / 2, n = lines.filter(q => units(q.text) > 4 && Math.abs(q.px / l.px - 1) < .28 && Math.abs(q.ink.cy - l.ink.cy) < l.px * 2 && Math.abs(e(q) - e(l)) < l.px * .5 && dist3(q.runs[0].color, l.runs[0].color) < 60).sort((a, b) => Math.abs(a.ink.cy - l.ink.cy) - Math.abs(b.ink.cy - l.ink.cy))[0]; if (n) { l.bold = n.bold; l.px = n.px; }
  }
  // 同一頁差不多大、同顏色同粗細的字，原本就是同一級：用同一個字級
  const size = lines.map(l => { const n = lines.filter(q => q.on && q.bold === l.bold && Math.abs(q.px / l.px - 1) < .11 && dist3(q.runs[0].color, l.runs[0].color) < 40).sort((a, b) => a.px - b.px); let k = n.reduce((t, q) => t + units(q.text), 0) / 2; for (const q of n) if ((k -= units(q.text)) <= 0) return q.px; return l.px; });
  lines.forEach((l, i) => l.px = size[i]);
  const mark = marks[0] ? markBox(marks[0].r, W, H) : null;
  return { lines, mark, mask, scale };
}
function badge(img, l) {                             // 左右不遠處顏色就變了，表示字在小圓圈或小色塊裡
  const e = Math.max(l.ink.h, l.ink.w) * 1.45, y = clamp(Math.round(l.ink.cy), 0, img.h - 1);
  return [-e, e].every(q => { const i = (y * img.w + clamp(Math.round(l.ink.cx + q), 0, img.w - 1)) * 4; return dist3([img.d[i], img.d[i + 1], img.d[i + 2]], l.bg) > 25; });
}
function markBox(r, W, H) { return { x0: Math.max(0, Math.round(r.cx - r.w / 2 - r.h * 2.2)), y0: Math.max(0, Math.round(r.cy - r.h * 1.15)), x1: Math.min(W, Math.round(r.cx + r.w / 2 + r.h)), y1: Math.min(H, Math.round(r.cy + r.h * 1.15)) }; }
export function clean(img, res, mark = res.mark) {   // 字和標記都擦掉；要保留的行之後再從原圖貼回來
  const m = res.mask.slice(); if (mark) for (let y = mark.y0; y < mark.y1; y++) m.fill(1, y * img.w + mark.x0, y * img.w + mark.x1);
  return fill(img, m, res.scale);
}

// ---- 把同一段的幾行合成一個文字框 ----
export function group(lines, merge = true) {
  const L = lines.filter(l => l.on && l.text.trim()), left = l => l.ink.cx - l.ink.w / 2, used = new Set(), out = [];
  const num = t => /^(\d{1,2})[.．、]\s*(?=\S)/.exec(t);
  for (const l of L) {
    if (used.has(l)) continue; used.add(l); const g = [l]; let ind = 0;
    if (merge) for (;;) {
      const p = g.at(-1), px = l.px, c = Math.cos(l.ink.a), s = Math.sin(l.ink.a);
      const pos = q => { const dx = q.ink.cx - p.ink.cx, dy = q.ink.cy - p.ink.cy; return { v: dy * c - dx * s, x: dx * c + dy * s - q.ink.w / 2 + p.ink.w / 2 }; };
      const nx = L.filter(q => !used.has(q) && Math.abs(q.ink.a - l.ink.a) < .035 && Math.abs(q.px / px - 1) < .16 && dist3(q.runs[0].color, p.runs.at(-1).color) < 60 && !num(q.text) && q.bold === l.bold).map(q => ({ q, ...pos(q) })).filter(o => o.v > px * .8 && o.v < px * 2 && !(g.length > 2 && Math.abs(o.v - pitch(g)) > px * .3)).sort((a, b) => a.v - b.v)
        .find(o => { const x = o.x + (/^[「『（【]/.test(o.q.text) ? -.45 : 0) * px + (/^[「『（【]/.test(p.text) ? .45 : 0) * px; if (g.length === 1 && num(p.text)) { const e = units(num(p.text)[0].trim()) * px; if (x > .3 * px && x < 2.4 * px) { ind = Math.max(x, e); return true; } return Math.abs(x) < .4 * px; } return Math.abs(x) < .45 * px; });
      if (!nx) break; used.add(nx.q); g.push(nx.q);
    }
    out.push(block(g, ind));
  }
  return out;
}
const pitch = g => { const a = g[0].ink, b = g.at(-1).ink, c = Math.cos(a.a), s = Math.sin(a.a); return ((b.cy - a.cy) * c - (b.cx - a.cx) * s) / (g.length - 1); };
function block(g, ind) {
  const px = med(g.map(l => l.px)), a = g[0].ink.a, c = Math.cos(a), s = Math.sin(a), o = g[0].ink; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; const right = [];
  for (const l of g) { const du = (l.ink.cx - o.cx) * c + (l.ink.cy - o.cy) * s, dv = (l.ink.cy - o.cy) * c - (l.ink.cx - o.cx) * s, lead = /^[「『（【《]/.test(l.text) ? .45 * px : 0, tail = /[，。、：；！？」』）】]$/.test(l.text) ? .45 * px : 0; u0 = Math.min(u0, du - l.ink.w / 2 - lead); const r = du + l.ink.w / 2 + tail; right.push(r); u1 = Math.max(u1, r); v0 = Math.min(v0, dv); v1 = Math.max(v1, dv); }
  const paras = []; let cur = null, m = ind ? /^(\d{1,2})[.．、]\s*/.exec(g[0].text) : null;
  g.forEach((l, i) => { const full = i && right[i - 1] > u1 - 2.6 * px && !/[。！？：；」』）)】]$/.test(g[i - 1].text); if (!cur || !full) paras.push(cur = { runs: [] }); let t = l.text, rs = l.runs; const cut = !i && m ? m[0].length : 0;
    if (cur.runs.length && /[A-Za-z0-9]$/.test(cur.runs.at(-1).t) && /^[A-Za-z]/.test(t)) cur.runs.at(-1).t += ' ';
    rs.forEach((r, k) => { const e = k + 1 < rs.length ? rs[k + 1].i : t.length, q = t.slice(Math.max(cut, r.i), e); if (!q) return; const z = cur.runs.at(-1); if (z && dist3(z.color, r.color) < 30) z.t += q; else cur.runs.push({ t: q, color: r.color }); }); });
  const single = g.length === 1, gap = single ? 0 : pitch(g), wide = u1 - u0, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, H = single ? px * 1.5 : gap * g.length;
  // 單行留寬一點避免字型差異被擠到第二行；多行留半個字，換行位置才會一樣
  const extra = single ? Math.max(px * .9, wide * .1) : px * .8, center = single && units(g[0].text) <= 6;
  const W = Math.max(wide + extra, single || paras.length === g.length ? Math.max(...g.map(l => units(l.text))) * px * 1.03 + px * .5 : Math.max(...g.map(l => units(l.text))) * px + px * .15), shift = center ? 0 : (W - wide) / 2; return { px, a, w: W, h: H, cx: o.cx + (cu + shift) * c - cv * s, cy: o.cy + (cu + shift) * s + cv * c, paras, gap, bold: g[0].bold, center, num: m ? +m[1] : 0, ind: m ? ind : 0, lines: g };
}

// ---- 底色單純的頁面：把插圖和色塊切成獨立圖片 ----
export function split(img, scale) {
  const { w, h, d } = img, s = Math.round(20 * scale), cols = new Float32Array(w * 3), sm = new Float32Array(w * 3);
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const a = []; for (let y = 0; y < s; y++) a.push(d[(y * w + x) * 4 + c], d[((h - 1 - y) * w + x) * 4 + c]); cols[x * 3 + c] = med(a); }
  const R = Math.round(w / 30); for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let q = 0, n = 0; for (let k = -R; k <= R; k += 2) { const z = clamp(x + k, 0, w - 1); q += cols[z * 3 + c]; n++; } sm[x * 3 + c] = q / n; }
  const diff = (x, y) => { const i = (y * w + x) * 4; return Math.max(Math.abs(d[i] - sm[x * 3]), Math.abs(d[i + 1] - sm[x * 3 + 1]), Math.abs(d[i + 2] - sm[x * 3 + 2])); };
  const e = []; for (let y = 0; y < s; y += 2) for (let x = 0; x < w; x += 3) e.push(diff(x, y), diff(x, h - 1 - y)); e.sort((a, b) => a - b); if (e[e.length * .95 | 0] > 9) return null;
  let m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = diff(x, y) > 9 ? 1 : 0;
  const r = Math.round(4.5 * scale), big = dilate(m, w, h, r), inv = big.map(v => 1 - v), back = dilate(inv, w, h, r); m = back.map(v => 1 - v);
  const { lab, box } = components(m, w, h), parts = [], rim = [];
  for (let k = 1; k < box.length; k++) {
    const b = box[k]; if (b.n < (18 * scale) ** 2) continue; const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, W = bw + 2, H = bh + 2, out = new Uint8Array(W * H).fill(1), st = [0]; out[0] = 2;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (lab[(b.y0 + y) * w + b.x0 + x] === k) out[(y + 1) * W + x + 1] = 0;
    while (st.length) { const p = st.pop(), x = p % W, y = p / W | 0; for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const q = yy * W + xx; if (xx >= 0 && yy >= 0 && xx < W && yy < H && out[q] === 1) { out[q] = 2; st.push(q); } } }
    const q = Math.max(2, Math.round(3 * scale)); for (let y = q; y < bh - q; y += 2) for (let x = q; x < bw - q; x += 2) { const i = (y + 1) * W + x + 1; if (out[i] !== 2 && (out[i - q] === 2 || out[i + q] === 2 || out[i - q * W] === 2 || out[i + q * W] === 2)) rim.push(diff(b.x0 + x, b.y0 + y)); }
    const px = new Uint8ClampedArray(bw * bh * 4); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const o = (y * bw + x) * 4, i = ((b.y0 + y) * w + b.x0 + x) * 4; px[o] = d[i]; px[o + 1] = d[i + 1]; px[o + 2] = d[i + 2]; let a = 0; for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 3; xx++) a += out[(y + yy) * W + x + xx] === 2 ? 0 : 1; px[o + 3] = out[(y + 1) * W + x + 1] === 2 ? 0 : a / 9 * 255; }
    parts.push({ x: b.x0, y: b.y0, w: bw, h: bh, d: px });
  }
  // 邊緣多半是慢慢淡掉的（水彩），切下來不自然：這種頁面整頁不拆
  rim.sort((a, b) => a - b); if (globalThis.DBG) console.log('rim', [.1,.2,.3,.4,.5].map(q => rim[rim.length * q | 0])); if (!parts.length || parts.length > 60 || rim[rim.length * .3 | 0] < 14) return null;
  const bg = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; bg[o] = sm[x * 3] + .5; bg[o + 1] = sm[x * 3 + 1] + .5; bg[o + 2] = sm[x * 3 + 2] + .5; bg[o + 3] = 255; }
  return { bg: { d: bg, w, h }, parts };
}

// ---- 模型 ----
export async function nets(ort, det, rec, dictText) {
  const o = { executionProviders: ['wasm'] }, D = await ort.InferenceSession.create(det, o), R = await ort.InferenceSession.create(rec, o), dict = ['', ...dictText.split('\n'), ' '];
  const run = async (s, t, h, w) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, h, w]) }))[s.outputNames[0]];
  return { dict, det: async (t, h, w) => (await run(D, t, h, w)).data, rec: async (t, h, w) => { const r = await run(R, t, h, w); return { data: r.data, T: r.dims[1], C: r.dims[2] }; } };
}

// ---- 輸出 PowerPoint ----
const hex = c => c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
export function addSlide(pres, pg) {                 // pg: {w,h,bg(dataURL),parts[{x,y,w,h,data}],blocks}
  const E = 13.333 / pg.w, s = pres.addSlide(); s.background = { data: pg.bg };
  for (const p of pg.parts || []) s.addImage({ data: p.data, x: p.x * E, y: p.y * E, w: p.w * E, h: p.h * E });
  for (const b of pg.blocks) {
    const pt = v => Math.round(v * E * 72 * 2) / 2, size = Math.max(5, pt(b.px)), runs = [];
    b.paras.forEach((q, i) => q.runs.forEach((r, k) => runs.push({ text: r.t, options: { color: hex(r.color), bold: b.bold, breakLine: k === q.runs.length - 1 && i < b.paras.length - 1, ...(b.num ? i ? { indent: 0 } : { bullet: { type: 'number', style: 'arabicPeriod', numberStartAt: b.num, indent: pt(b.ind) } } : {}) } })));
    s.addText(runs, { x: (b.cx - b.w / 2) * E, y: (b.cy - b.h / 2) * E, w: b.w * E, h: b.h * E, margin: 0, valign: 'middle', align: b.center ? 'center' : 'left', fontFace: 'Microsoft JhengHei', fontSize: size, lang: 'zh-TW', wrap: true, ...(b.gap ? { lineSpacing: pt(b.gap) } : {}), ...(Math.abs(b.a) > .012 ? { rotate: (b.a * 180 / Math.PI + 360) % 360 } : {}) });
  }
}
