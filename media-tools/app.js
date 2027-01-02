(() => {
  const $ = id => document.getElementById(id), el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
  const size = n => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const span = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const SOUND = /\.(mp3|m4a|aac|wav|flac|og[ga]|opus|wma|amr|aiff?|ape|ac3|dts|mka|caf|au|m4b|mp2|weba)$/i;
  const LANG = { chi: '中文', zho: '中文', zh: '中文', eng: '英文', en: '英文', jpn: '日文', ja: '日文', kor: '韓文', ko: '韓文' };
  const WHY = {
    none: '讀不出影像或聲音。檔案可能沒下載完整、已經損壞，或有加密保護。',
    silent: '這個影片裡沒有聲音，沒辦法轉成 MP3。',
    memory: '瀏覽器的記憶體不夠。請把「畫面大小」改小一點再試，或改用電腦上的 Chrome、Edge。',
    download: '備援核心下載失敗，請確認網路後再按一次「開始轉檔」。',
    bad: '這個檔案轉不過去。檔案可能有損壞，或用了很少見的格式。'
  };
  const rows = []; let busy = null, quiet = 0;
  const say = (t, ms) => { clearTimeout(quiet); $('msg').textContent = t || ''; $('msg').hidden = !t; if (ms) quiet = setTimeout(say, ms); };
  const job = r => ({ want: r.sound ? 'mp3' : $('want').value, base: +$('press').value, cap: +$('cap').value, audio: +$('audio').value, track: r.pick?.value ? +r.pick.value : undefined, cut: cutting(r) && r.bars && SIDES.some(([s]) => r.cut[s]) ? { ...r.cut, W: r.bars.W, H: r.bars.H } : undefined });
  const SIDES = [['t', '上'], ['b', '下'], ['l', '左'], ['r', '右']], cutting = r => !r.sound && $('want').value === 'mp4' && $('bars').value === 'cut';
  const key = r => JSON.stringify(job(r));
  const left = () => rows.filter(r => r.key !== key(r));

  function paint() {
    const n = left().length, done = rows.filter(r => r.out);
    $('sets').hidden = $('foot').hidden = !rows.length;
    $('go').textContent = n && n < rows.length ? `開始轉檔（${n} 個）` : '開始轉檔'; $('go').disabled = !!busy || !n;
    $('stop').hidden = !busy; $('all').hidden = done.length < 2 || !!busy; $('clear').disabled = !!busy;
    const film = rows.some(r => !r.sound), mp4 = film && $('want').value === 'mp4';
    $('wantbox').hidden = !film; $('pressbox').hidden = $('capbox').hidden = $('barsbox').hidden = !mp4; $('audiobox').hidden = mp4 && !rows.some(r => r.sound);
    for (const e of document.querySelectorAll('#sets select,#list select,.cut input,.cut button')) e.disabled = !!busy;
    for (const r of rows) { r.trim.hidden = !cutting(r); if (cutting(r)) find(r); }
    for (const r of rows) r.x.disabled = busy === r;
  }
  function note(r, text, bad) { r.say.textContent = text; r.say.className = bad ? 'er' : 'sm'; r.row.classList.toggle('bad', !!bad); }

  async function add(files) {
    for (const file of files) {
      const r = { file, sound: SOUND.test(file.name) || file.type.startsWith('audio/') };
      r.say = el('p', { className: 'sm' }); r.say.setAttribute('role', 'status');
      r.bar = el('progress', { max: 1, value: 0, hidden: true }); r.bar.setAttribute('aria-label', file.name + ' 的進度');
      r.acts = el('div', { className: 'bar' }); r.opt = el('div'); r.trim = el('div', { className: 'cut', hidden: true }); r.view = el('div');
      r.x = el('button', { type: 'button', textContent: '移除', onclick: () => { drop(r); } }); r.x.setAttribute('aria-label', '移除 ' + file.name);
      r.row = el('li', { className: 'fl' }, el('div', { className: 'bar' }, el('div', { className: 'grow' }, el('span', { className: 'nm', textContent: file.name }), r.say), r.acts, r.x), r.opt, r.trim, r.bar, r.view);
      rows.push(r); $('list').append(r.row); note(r, size(file.size)); peek(r);
    }
    window.touched?.(); paint();
  }
  // 先看一下檔案：長度、畫面大小、有幾條音軌
  async function peek(r) {
    const f = await Convert.look(r.file).catch(() => null); if (!f) return;
    if (!f.video && f.tracks.length) r.sound = true;
    r.long = f.long; r.about = [size(r.file.size), f.long ? span(f.long) : '', f.video && f.w ? `${f.w}×${f.h}` : ''].filter(Boolean).join('，');
    if (!r.key && busy !== r) note(r, r.about);
    if (f.tracks.length > 1) {
      r.pick = el('select', {}, ...f.tracks.map((t, i) => el('option', { value: t.n, textContent: [`音軌 ${i + 1}`, LANG[t.lang] || (t.lang && t.lang !== 'und' ? t.lang : ''), t.name || '', t.ch > 2 ? t.ch + ' 聲道' : ''].filter(Boolean).join('，') })));
      r.pick.onchange = paint; r.opt.append(el('label', { className: 'pen' }, el('span', { textContent: '要留下哪個聲音' }), r.pick));
    }
    paint();
  }
  // 找黑邊：一次只看一個檔案，找到後畫出來讓人調
  let line = Promise.resolve();
  function find(r) {
    if (r.find) return r.find;
    const p = el('p', { className: 'sm', textContent: '等一下找黑邊' }); p.setAttribute('role', 'status'); r.trim.replaceChildren(p);
    return r.find = line = line.then(async () => {
      if (!rows.includes(r)) return; p.textContent = '正在找黑邊';
      const b = await Convert.bars(r.file, d => { p.textContent = d.load !== undefined ? `這個格式要用備援核心，正在下載（約 12 MB，只需下載一次）${Math.round(d.load * 100)}%` : d.at ? `正在找黑邊 ${Math.round(d.at * 100)}%` : p.textContent; }).catch(e => { console.warn(e); if (e.code === 'download') r.find = null; return null; });
      if (!b) { p.textContent = r.find ? '讀不出畫面，沒辦法找黑邊，會照原樣轉檔。' : '備援核心下載失敗，所以還沒找黑邊。請確認網路後重新選一次「裁掉黑邊」。'; if (!r.find) { r.find = Promise.resolve(); r.again = true; } return; }
      r.bars = b; r.cut = { ...b.safe }; trimmer(r, p); paint();
    });
  }
  function trimmer(r, p) {
    const { W, H, safe, most, pics } = r.bars; let n = Math.floor(pics.length / 2);
    const pic = el('canvas', { width: pics[0].width, height: pics[0].height }), box = el('div', { className: 'in' }), show = el('div', { className: 'pic' }, pic, box), g = pic.getContext('2d'); pic.setAttribute('role', 'img'); pic.setAttribute('aria-label', '影片畫面，紅色的部分會被裁掉');
    const put = {}, turn = () => { g.drawImage(pics[n], 0, 0); }, other = { t: 'b', b: 't', l: 'r', r: 'l' }, full = s => s === 't' || s === 'b' ? H : W;
    const set = (s, x) => { r.cut[s] = Math.max(0, Math.min(Math.round(x / 2) * 2 || 0, full(s) - r.cut[other[s]] - Math.max(32, full(s) * .1 & ~1))); };
    const draw = () => {
      const c = r.cut, any = SIDES.some(([s]) => c[s]); for (const [s] of SIDES) { if (document.activeElement !== put[s]) put[s].value = c[s]; box.style[{ t: 'top', b: 'bottom', l: 'left', r: 'right' }[s]] = c[s] / full(s) * 100 + '%'; }
      const same = a => a && SIDES.every(([s]) => c[s] === a[s]), none = !SIDES.some(([s]) => safe[s]);
      p.textContent = any ? `裁完的畫面是 ${W - c.l - c.r}×${H - c.t - c.b}（原本 ${W}×${H}）。` + (same(safe) && most ? '有些畫面的內容比較滿，可能是片頭，或黑邊上有字幕，所以先少裁一點。' : '') : (none ? most ? '大部分畫面有黑邊，但有些畫面是滿的，可能是片頭，或黑邊上有字幕，所以先不裁。' : '沒有找到黑邊。需要的話可以自己拉框線，或填要裁的大小。' : '這個影片不裁。');
      auto.hidden = !!same(safe); more.hidden = !most || !!same(most); zero.hidden = !any;
    };
    const use = a => () => { Object.assign(r.cut, a); document.activeElement?.blur(); draw(); paint(); };
    const auto = el('button', { type: 'button', textContent: '回到自動', onclick: use(safe) }), more = el('button', { type: 'button', textContent: '照大部分畫面裁', onclick: use(most) }), zero = el('button', { type: 'button', textContent: '這個不裁', onclick: use({ t: 0, b: 0, l: 0, r: 0 }) });
    const next = el('button', { type: 'button', textContent: '換一個畫面看', hidden: pics.length < 2, onclick: () => { n = (n + 1) % pics.length; turn(); } });
    const nums = el('div', { className: 'nums' }, ...SIDES.map(([s, name]) => {
      put[s] = el('input', { type: 'number', min: 0, max: full(s), step: 2, inputMode: 'numeric', oninput: () => { set(s, +put[s].value); draw(); paint(); }, onblur: () => { put[s].value = r.cut[s]; } });
      const grip = el('b', { className: s }); box.append(grip);
      grip.onpointerdown = e => { if (busy) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); const a = r.cut[s], q = show.getBoundingClientRect(), k = s === 't' || s === 'b' ? H / q.height : W / q.width, sign = s === 't' || s === 'l' ? 1 : -1, at = e => s === 't' || s === 'b' ? e.clientY : e.clientX, z = at(e); grip.onpointermove = e => { set(s, a + (at(e) - z) * k * sign); draw(); }; grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; paint(); }; };
      return el('label', {}, el('span', { textContent: name }), put[s]);
    }));
    r.trim.replaceChildren(p, show, el('div', { className: 'side' }, el('p', { className: 'sm', textContent: '紅色的部分會裁掉。可以拉框線，或直接填要裁多少像素。' }), nums, el('div', { className: 'bar' }, auto, more, next, zero))); turn(); draw();
  }
  function drop(r) { if (busy === r) return; wipe(r); r.row.remove(); rows.splice(rows.indexOf(r), 1); paint(); }
  function wipe(r) { if (r.url) URL.revokeObjectURL(r.url); r.url = r.out = null; r.acts.replaceChildren(); r.view.replaceChildren(); }
  // 新檔名：同名就加字，不會蓋掉原檔
  function named(r, kind) {
    const base = r.file.name.replace(/\.[^.]{1,5}$/, '') || '影音', taken = new Set(rows.filter(x => x !== r && x.out).map(x => x.name)); let n = base + '.' + kind, i = 2;
    if (n.toLowerCase() === r.file.name.toLowerCase()) n = base + '_壓縮.' + kind;
    for (const stem = n.slice(0, -4); taken.has(n);) n = `${stem}_${i++}.${kind}`;
    return n;
  }
  function result(r, x, took) {
    wipe(r); r.out = x.blob; r.name = named(r, x.kind); r.url = URL.createObjectURL(x.blob);
    const a = r.file.size, b = x.blob.size, cut = Math.round((1 - b / a) * 100);
    const extra = (x.cut ? '黑邊已裁掉' + (x.dims ? `，畫面是 ${x.dims.join('×')}。` : '。') : '') + (x.way === 'copy' ? '影像原本就夠小，直接搬過去，畫質完全一樣。' : x.hdr ? 'HDR 畫面已轉成一般色彩。' : '');
    note(r, `完成：${size(a)} 變成 ${size(b)}` + (cut >= 1 ? `，小了 ${cut}%。` : '，沒有變小，但格式比較通用。') + extra);
    const play = el('button', { type: 'button', textContent: '播放看看' });
    play.onclick = () => { if (r.view.firstChild) { r.view.replaceChildren(); play.textContent = '播放看看'; return; } const m = el(x.kind === 'mp3' ? 'audio' : 'video', { src: r.url, controls: true, playsInline: true }); r.view.append(m); play.textContent = '收起來'; m.play().catch(() => {}); };
    r.acts.append(el('a', { className: 'btn', href: r.url, download: r.name, textContent: '下載 ' + x.kind.toUpperCase() }), play);
  }
  async function start() {
    const list = left(); if (!list.length || busy) return; busy = list[0]; paint(); document.body.classList.add('busy');
    const stop = new AbortController(); $('stop').onclick = () => stop.abort(); let lock, n = 0, good = 0;
    try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    for (const r of list) {
      if (stop.signal.aborted) break; if (!rows.includes(r)) continue;
      busy = r;
      if (cutting(r)) { paint(); note(r, '先找黑邊'); await Promise.race([find(r), new Promise(ok => stop.signal.addEventListener('abort', ok))]); if (stop.signal.aborted) { note(r, '已停止'); break; } }
      const j = job(r), k = key(r), t0 = performance.now(); let t1 = 0, slow = false; wipe(r); n++;
      r.bar.hidden = false; r.bar.value = 0; note(r, '準備中'); paint(); say(list.length > 1 ? `正在轉第 ${n} 個，共 ${list.length} 個` : '正在轉檔，請不要關掉這一頁');
      try {
        const x = await Convert.run(r.file, j, d => {
          if (d.slow) { slow = true; t1 = 0; }
          if (d.load !== undefined) { r.bar.value = d.load; return note(r, `這個格式要用備援核心，正在下載（約 12 MB，只需下載一次）${Math.round(d.load * 100)}%`); }
          if (d.at === undefined) return; r.bar.value = d.at; t1 ||= performance.now();
          const went = (performance.now() - t1) / 1e3, rest = d.at > .03 && went > 4 ? went / d.at * (1 - d.at) : 0;
          note(r, `轉檔中 ${Math.floor(d.at * 100)}%` + (rest > 5 ? `，大約還要 ${rest > 90 ? Math.round(rest / 60) + ' 分鐘' : Math.round(rest) + ' 秒'}` : '') + (slow ? '。這個格式比較少見，會慢一些' : ''));
        }, stop.signal);
        r.key = k; result(r, x, performance.now() - t0); good++;
      } catch (e) { if (e.code === 'stop') note(r, '已停止'); else { console.warn(e); if (e.code !== 'download' && e.code !== 'memory') r.key = k; note(r, WHY[e.code] || WHY.bad, true); } }
      r.bar.hidden = true;
    }
    busy = null; document.body.classList.remove('busy'); lock?.release?.().catch(() => {});
    say(stop.signal.aborted ? '已停止' : good === list.length ? '全部轉好了，記得下載' : good ? `轉好 ${good} 個，有 ${n - good} 個沒成功` : '沒有轉成功，原因寫在檔案下面', 6000); paint();
  }
  $('file').onchange = e => { add([...e.target.files]); e.target.value = ''; };
  const over = on => document.body.classList.toggle('over', on);
  addEventListener('dragover', e => { e.preventDefault(); over(true); }); addEventListener('dragleave', e => { if (!e.relatedTarget) over(false); });
  addEventListener('drop', e => { e.preventDefault(); over(false); if (e.dataTransfer?.files.length) add([...e.dataTransfer.files]); });
  for (const id of ['want', 'press', 'cap', 'audio']) $(id).onchange = paint;
  $('bars').onchange = () => { for (const r of rows) if (r.again) { r.again = false; r.find = null; } paint(); };
  $('go').onclick = start; $('clear').onclick = () => { while (rows.length) drop(rows[0]); say(); };
  $('all').onclick = async () => { for (const a of document.querySelectorAll('#list a.btn')) { a.click(); await new Promise(r => setTimeout(r, 500)); } };
  paint();
})();
