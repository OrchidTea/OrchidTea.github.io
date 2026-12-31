(() => {
  const $ = id => document.getElementById(id);
  const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
  const QUIET = 4; /* 四周留白 4 格，是 QR code 規範的最低要求 */
  const LOGO = { s: .18, m: .22, l: .26 }; /* logo 寬度占 QR code 的比例 */
  let logo = null, shown = null, turn = 0, wait = 0, quiet = 0;

  const say = (t, ms) => { clearTimeout(quiet); $('msg').textContent = t || ''; $('msg').hidden = !t; if (ms) quiet = setTimeout(say, ms); };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  function matrix(text, level) {
    const q = qrcode(0, level); q.addData(text); q.make(); return q;
  }
  /* 每一格都對齊整數像素，邊緣才不會糊；除不盡的部分留在四周 */
  function plan(q, size) {
    const n = q.getModuleCount(), cell = Math.floor(size / (n + QUIET * 2));
    return { n, cell, at: Math.floor((size - n * cell) / 2) };
  }
  function logoBox({ n, cell, at }) {
    const side = n * cell * LOGO[$('lsize').value], k = side / Math.max(logo.width, logo.height), w = logo.width * k, h = logo.height * k, mid = at + n * cell / 2;
    return { x: mid - w / 2, y: mid - h / 2, w, h, pad: Math.max(cell * .6, side * .06) };
  }
  function draw(q, size, o) {
    const p = plan(q, size), c = canvas(size, size), g = c.getContext('2d');
    g.fillStyle = o.back; g.fillRect(0, 0, size, size); g.fillStyle = o.fore;
    for (let y = 0; y < p.n; y++) for (let x = 0; x < p.n; x++) if (q.isDark(y, x)) g.fillRect(p.at + x * p.cell, p.at + y * p.cell, p.cell, p.cell);
    if (logo) {
      const b = logoBox(p);
      g.fillStyle = o.back; g.fillRect(b.x - b.pad, b.y - b.pad, b.w + b.pad * 2, b.h + b.pad * 2);
      g.imageSmoothingQuality = 'high'; g.drawImage(logo, b.x, b.y, b.w, b.h);
    }
    return c;
  }
  function svg(q, size, o) {
    const p = plan(q, size), f = v => +v.toFixed(2);
    let d = '';
    for (let y = 0; y < p.n; y++) for (let x = 0; x < p.n; x++) if (q.isDark(y, x)) {
      let w = 1; while (x + w < p.n && q.isDark(y, x + w)) w++;
      d += `M${p.at + x * p.cell} ${p.at + y * p.cell}h${w * p.cell}v${p.cell}h${-w * p.cell}z`; x += w - 1;
    }
    let s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><path fill="${o.back}" d="M0 0h${size}v${size}H0z"/><path fill="${o.fore}" shape-rendering="crispEdges" d="${d}"/>`;
    if (logo) {
      const b = logoBox(p), u = logo.toDataURL('image/png');
      s += `<path fill="${o.back}" d="M${f(b.x - b.pad)} ${f(b.y - b.pad)}h${f(b.w + b.pad * 2)}v${f(b.h + b.pad * 2)}h${f(-b.w - b.pad * 2)}z"/><image x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" href="${u}" xlink:href="${u}"/>`;
    }
    return s + '</svg>';
  }
  /* 把畫好的圖縮到一般掃描大小再讀一次，讀回來的內容要和輸入的一樣 */
  function readsBack(c, text) {
    const side = Math.min(c.width, 640), t = canvas(side, side), g = t.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, side, side);
    const r = jsQR(g.getImageData(0, 0, side, side).data, side, side, { inversionAttempts: 'dontInvert' });
    return !!r && r.data === text;
  }
  const lum = h => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };

  const sizeOf = () => $('size').value === 'c' ? Math.round(+$('custom').value) : +$('size').value;
  function status(kind, t) { $('state').className = kind; $('state').textContent = t; }
  function clear(kind, t) { shown = null; $('view').hidden = true; $('acts').hidden = true; status(kind, t); }

  function make() {
    const text = $('text').value.trim(), size = sizeOf(), o = { fore: $('fore').value, back: $('back').value };
    if (!text) return clear('sm', '輸入網址或文字，QR code 會直接出現在這裡。');
    if (!(size >= 128 && size <= 4096)) return clear('er', '圖片大小請填 128 到 4096 之間的數字。');
    const level = logo ? 'H' : $('level').value;
    let q;
    try { q = matrix(text, level); } catch { return clear('er', logo ? '內容太長，加了 logo 就放不下。請縮短內容，或拿掉 logo。' : '內容太長，一個 QR code 放不下。請縮短內容，或把容錯等級調低。'); }
    const p = plan(q, size);
    if (p.cell < 2) return clear('er', '內容比較長，這個圖片大小畫不清楚，請選大一點的尺寸。');
    const c = draw(q, size, o), v = $('view');
    v.width = v.height = size; v.getContext('2d').drawImage(c, 0, 0); v.hidden = false;
    v.setAttribute('aria-label', 'QR code 預覽，內容是：' + text.slice(0, 80));
    $('acts').hidden = false; shown = { q, c, size, o };
    const a = lum(o.fore), b = lum(o.back), gap = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    if (a >= b) return status('er', '圖案要比背景深，很多手機掃不到反過來的配色，請換顏色。');
    if (gap < 3) return status('er', '圖案和背景的顏色太接近，手機可能掃不到，請換顏色。');
    if (!readsBack(c, text)) return status('er', logo ? '試讀失敗，這樣可能掃不到。請把 logo 改小，或縮短內容。' : '試讀失敗，這樣可能掃不到。請把圖片放大，或縮短內容。');
    status('ok', '試讀成功，讀出來的內容和你輸入的一樣。');
  }
  const later = () => { clearTimeout(wait); wait = setTimeout(make, 180); };

  async function pickLogo(file) {
    if (!file) return;
    const mine = ++turn, url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode();
      if (mine !== turn) return;
      /* 沒有寫尺寸的 SVG 會是 0，當成正方形處理 */
      const w = im.naturalWidth || 512, h = im.naturalHeight || 512, k = Math.min(im.naturalWidth && file.type !== MIME.svg ? 1 : 9, 1024 / Math.max(w, h)), c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
      logo = c; $('lname').textContent = file.name; say();
    } catch { if (mine === turn) say('這個檔案讀不到，請換成 PNG、JPG、WebP 或 SVG 圖片。', 6e3); }
    finally { URL.revokeObjectURL(url); }
    showLogo(); make();
  }
  function showLogo() {
    $('logorow').hidden = !logo; $('drop').hidden = !!logo; $('level').disabled = !!logo; $('lvnote').hidden = !logo;
    if (logo) $('level').value = 'H'; else $('level').value = $('level').dataset.was || 'M';
  }

  const toBlob = (c, type) => new Promise((ok, no) => c.toBlob(b => b && b.type === type ? ok(b) : no(new Error(type)), type, .95));
  async function save(name, blob) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    say(`已送到瀏覽器的下載項目：${name}`, 6e3);
  }
  const saver = () => window.saveFile || save;

  $('save').onclick = async () => {
    clearTimeout(wait); make(); if (!shown) return;
    const { q, c, size, o } = shown, f = $('fmt').value, name = `QRcode_${size}.${f}`;
    try { await saver()(name, f === 'svg' ? new Blob([svg(q, size, o)], { type: MIME.svg }) : await toBlob(c, MIME[f])); }
    catch (e) { console.warn(e); say(f === 'webp' ? '這個瀏覽器不能存成 WebP，請改選 PNG。' : '存檔沒有成功，請再試一次。', 6e3); }
  };
  $('copy').onclick = async () => {
    clearTimeout(wait); make(); if (!shown) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(shown.c, MIME.png) })]); say('已複製，可以直接貼到 Word、信件或通訊軟體。', 6e3); }
    catch (e) { console.warn(e); say('這個瀏覽器不允許複製圖片，請改用「下載」。', 6e3); }
  };
  $('level').onchange = () => { $('level').dataset.was = $('level').value; make(); };
  $('size').onchange = () => { $('cbox').hidden = $('size').value !== 'c'; make(); };
  for (const id of ['text', 'custom', 'fore', 'back']) $(id).oninput = later;
  $('lsize').onchange = make;
  $('logo').onchange = e => { pickLogo(e.target.files[0]); e.target.value = ''; };
  $('nologo').onclick = () => { turn++; logo = null; showLogo(); make(); };
  addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('over'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', e => { document.body.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); pickLogo(e.dataTransfer.files[0]); } });
  showLogo(); make();
})();
