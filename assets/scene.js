/* 主視覺：月下櫻花與湖面，全部由程式繪製 */
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
function paintScene(cv, moonAt = .7) {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  if (!w || !h) return;
  cv.width = w * d; cv.height = h * d;
  let n = 33; const R = () => { n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const g = cv.getContext('2d'), lake = h * .8; g.scale(d, d);
  const down = (y0, y1, ...s) => { const f = g.createLinearGradient(0, y0, 0, y1); s.forEach(([a, c]) => f.addColorStop(a, c)); return f; };
  const glow = (x, y, r, c) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, c); f.addColorStop(1, c.slice(0, 7) + '00'); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const dot = (x, y, rx, ry = rx) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  g.fillStyle = down(0, lake, [0, '#23143f'], [.4, '#553170'], [.72, '#a85f90'], [1, '#efaeb4']); g.fillRect(0, 0, w, h);
  for (let i = 0; i < w / 8; i++) { g.globalAlpha = R() * .8; g.fillStyle = '#fff3e0'; dot(R() * w, R() * R() * h * .55, .5 + R()); }
  g.globalAlpha = 1;
  const mx = w * moonAt, my = h * .42, mr = Math.min(w * .15, h * .27);
  glow(mx, my, mr * 3.2, '#ffd9c466'); glow(mx, my, mr * 1.7, '#fff0dc99');
  g.fillStyle = down(my - mr, my + mr, [0, '#fffdf4'], [.6, '#ffeed8'], [1, '#f9cdbf']); dot(mx, my, mr);
  for (const [a, b, r] of [[-.35, -.25, .34], [.25, .1, .26], [-.1, .45, .3]]) glow(mx + a * mr, my + b * mr, r * mr, '#e9b8ac77');
  for (const [base, amp, a, b, k] of [[.6, .1, '#b87ba6', '#e7a9b6', 1], [.68, .085, '#85528c', '#cf8fab', 2.2], [.75, .06, '#5a3570', '#a5688f', 3.7]]) {
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) { const t = x / Math.max(w, 700); g.lineTo(x, h * (base - amp * (Math.sin(t * 5.1 + k * 2) * .6 + Math.sin(t * 11.7 + k) * .3 + Math.sin(t * 27 + k * 3) * .1))); }
    g.lineTo(w, h); g.fillStyle = down(h * (base - amp), lake, [0, a], [1, b]); g.fill();
  }
  g.fillStyle = down(lake, h, [0, '#e3a0ae'], [.4, '#8f5587'], [1, '#4a2a63']); g.fillRect(0, lake, w, h);
  for (let i = 0; i < 34; i++) { const t = i / 34; g.globalAlpha = .6 - t * .45; g.fillStyle = '#fff0dc'; dot(mx + (R() - .5) * mr * .7, lake + 2 + t * (h - lake), mr * (.7 - t * .3) * (.4 + R() * .8), 1 + t); }
  g.globalAlpha = 1;
  const u = Math.min(w, 1400) / 1400 * .5 + .4, tips = [];
  const branch = (x, y, a, len, thick) => {
    if (len < 16 * u) return void tips.push([x, y]);
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.strokeStyle = '#4d2a4f'; g.lineWidth = thick; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x2) / 2 + (R() - .5) * len * .3, (y + y2) / 2 + (R() - .5) * len * .3, x2, y2); g.stroke();
    if (len < 80 * u) tips.push([(x + x2) / 2, (y + y2) / 2], [x2, y2]);
    branch(x2, y2, a + (R() - .5) * .5, len * .8, thick * .72); branch(x2, y2, a + (R() < .5 ? -1 : 1) * (.5 + R() * .5), len * .64, thick * .55);
  };
  branch(w + 14, -6, Math.PI * .92, 128 * u, 13 * u); branch(-14, -8, Math.PI * .05, 72 * u, 8 * u);
  for (const [x, y] of tips) for (let i = 0; i < 3; i++) {
    const a = R() * 7, r = R() * 30 * u, s = (9 + R() * 8) * u, c = [['#fff4f7', '#f7b9cd'], ['#ffe6ee', '#ee93b2'], ['#ffd3e0', '#dc6d95']][Math.floor(R() * 3)];
    g.save(); g.translate(x + Math.cos(a) * r, y + Math.sin(a) * r); g.rotate(R() * 7);
    for (let p = 0; p < 5; p++) { g.rotate(1.2566); petal(g, s); const f = g.createRadialGradient(0, 0, 1, 0, 0, s); f.addColorStop(0, c[1]); f.addColorStop(.55, c[0]); g.fillStyle = f; g.fill(); }
    g.fillStyle = '#e9a84f'; dot(0, 0, s * .13); g.restore();
  }
}
function petal(g, r) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * .75, -r * .3, -r * .6, -r * .95, -r * .18, -r); g.lineTo(0, -r * .82); g.lineTo(r * .18, -r); g.bezierCurveTo(r * .6, -r * .95, r * .75, -r * .3, 0, 0); }
{
  const cv = document.getElementById('scene'); let wait;
  const seeSize = new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => paintScene(cv, +cv.dataset.moon || .7), 60); });
  paintScene(cv, +cv.dataset.moon || .7); seeSize.observe(cv);
}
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
