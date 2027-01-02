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
  const job = r => ({ want: r.sound ? 'mp3' : $('want').value, base: +$('press').value, cap: +$('cap').value, audio: +$('audio').value, track: r.pick?.value ? +r.pick.value : undefined });
  const key = r => JSON.stringify(job(r));
  const left = () => rows.filter(r => r.key !== key(r));

  function paint() {
    const n = left().length, done = rows.filter(r => r.out);
    $('sets').hidden = $('foot').hidden = !rows.length;
    $('go').textContent = n && n < rows.length ? `開始轉檔（${n} 個）` : '開始轉檔'; $('go').disabled = !!busy || !n;
    $('stop').hidden = !busy; $('all').hidden = done.length < 2 || !!busy; $('clear').disabled = !!busy;
    const film = rows.some(r => !r.sound), mp4 = film && $('want').value === 'mp4';
    $('wantbox').hidden = !film; $('pressbox').hidden = $('capbox').hidden = !mp4; $('audiobox').hidden = mp4 && !rows.some(r => r.sound);
    for (const e of document.querySelectorAll('#sets select,#list select')) e.disabled = !!busy;
    for (const r of rows) r.x.disabled = busy === r;
  }
  function note(r, text, bad) { r.say.textContent = text; r.say.className = bad ? 'er' : 'sm'; r.row.classList.toggle('bad', !!bad); }

  async function add(files) {
    for (const file of files) {
      const r = { file, sound: SOUND.test(file.name) || file.type.startsWith('audio/') };
      r.say = el('p', { className: 'sm' }); r.say.setAttribute('role', 'status');
      r.bar = el('progress', { max: 1, value: 0, hidden: true }); r.bar.setAttribute('aria-label', file.name + ' 的進度');
      r.acts = el('div', { className: 'bar' }); r.opt = el('div'); r.view = el('div');
      r.x = el('button', { type: 'button', textContent: '移除', onclick: () => { drop(r); } }); r.x.setAttribute('aria-label', '移除 ' + file.name);
      r.row = el('li', { className: 'fl' }, el('div', { className: 'bar' }, el('div', { className: 'grow' }, el('span', { className: 'nm', textContent: file.name }), r.say), r.acts, r.x), r.opt, r.bar, r.view);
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
    const extra = x.way === 'copy' ? '影像原本就夠小，直接搬過去，畫質完全一樣。' : x.hdr ? 'HDR 畫面已轉成一般色彩。' : '';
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
      busy = r; const j = job(r), k = key(r), t0 = performance.now(); let t1 = 0, slow = false; wipe(r); n++;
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
  $('go').onclick = start; $('clear').onclick = () => { while (rows.length) drop(rows[0]); say(); };
  $('all').onclick = async () => { for (const a of document.querySelectorAll('#list a.btn')) { a.click(); await new Promise(r => setTimeout(r, 500)); } };
  paint();
})();
