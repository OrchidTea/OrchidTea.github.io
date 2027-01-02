(() => {
  const R = window.Roster, T = R.T, $ = id => document.getElementById(id), body = document.body;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k !== null && k !== undefined)); return e; };
  const say = (t, busy) => { $('msg').textContent = t || ''; $('msg').hidden = !t; body.classList.toggle('busy', !!busy); };
  const work = async (t, f) => { say(t, true); await new Promise(r => setTimeout(r, 40)); try { await f(); if (body.classList.contains('busy')) say(''); } catch (e) { say(e instanceof R.Oops ? e.message : '處理時出了問題，請再試一次。'); if (!(e instanceof R.Oops)) console.error(e); } };
  const L = [null, null], SHOW = 200, tip = [$('l1').textContent, $('l2').textContent];
  let res = null, said = new Map(), steps = [], tab = '', now = null, used = null;

  /* ───── 放檔案、選欄位 ───── */
  const bytesOf = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(new Uint8Array(r.result)); r.onerror = () => no(new R.Oops('這個檔案讀不到，請確認它沒有被其他程式鎖住。')); r.readAsArrayBuffer(f); });
  const put = (i, name, bytes) => {
    const sheets = R.read(bytes, name); let best = sheets.findIndex(s => !s.hidden && R.headRow(s.rows) >= 0); if (best < 0) best = Math.max(0, sheets.findIndex(s => !s.hidden));
    L[i] = { file: name, sheets, s: best }; look(i); pair(); fields(); drop();
  };
  const look = (i, head) => { const l = L[i], rows = l.sheets[l.s].rows; l.head = head ?? R.headRow(rows); l.cols = R.columns(rows, l.head); Object.assign(l, R.guess(rows, l.head, l.cols), { by: -1, want: new Set() }); };
  const pair = () => { const [a, b] = L; if (a && b && a.id >= 0 && b.id >= 0 && a.kind !== b.kind && a.kind && b.kind && a.name >= 0 && b.name >= 0) a.id = b.id = -1; }; // 員工編號和病歷號不能互比，改用姓名
  const take = (i, files) => { files = [...files]; if (!files.length) return; work('讀取檔案中', async () => { put(i, files[0].name, await bytesOf(files[0])); if (files[1]) put(i ? 0 : 1, files[1].name, await bytesOf(files[1])); }); };
  const drop = () => { res = now = null; said = new Map(); steps = []; $('result').replaceChildren(); $('result').hidden = true; };
  for (const i of [0, 1]) {
    const z = $('z' + (i + 1)), f = $('f' + (i + 1));
    f.onchange = () => { take(i, f.files); f.value = ''; };
    for (const k of ['dragenter', 'dragover']) z.addEventListener(k, e => { e.preventDefault(); z.classList.add('over1'); });
    for (const k of ['dragleave', 'drop']) z.addEventListener(k, e => { e.preventDefault(); z.classList.remove('over1'); });
    z.addEventListener('drop', e => take(i, e.dataTransfer.files));
  }
  for (const k of ['dragover', 'drop']) addEventListener(k, e => e.preventDefault()); // 掉在框外時，不讓瀏覽器直接打開檔案

  const pick = (label, value, list, f) => { const s = el('select', {}, ...list.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(v) === String(value) }))); s.onchange = () => { f(s.value); drop(); fields(s.dataset.k); }; s.dataset.k = label; return el('label', {}, el('span', { textContent: label }), s); };
  const cut = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;
  const rowsOf = l => l.sheets[l.s].rows.slice(l.head + 1);
  const values = l => { const m = new Map(); for (const r of rowsOf(l)) { const t = T(r.cells[l.by]).trim(); m.set(t, (m.get(t) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  function fields(focus) {
    $('setup').hidden = !L[0] && !L[1];
    L.forEach((l, i) => {
      $('l' + (i + 1)).textContent = l ? l.file : tip[i]; $('z' + (i + 1)).classList.toggle('has', !!l);
      const box = $('s' + (i + 1)); box.hidden = !l; if (!l) return;
      const sh = l.sheets[l.s], cols = [[-1, '沒有這一欄'], ...l.cols.map(x => [x.c, x.h + (x.ex ? `（例如 ${cut(x.ex, 14)}）` : '')])], n = (sh.rows.length - l.head - 1).toLocaleString();
      const twice = l.head >= 0 && l.cols.filter(x => x.raw && x.raw === l.cols.find(y => y.c === l.name)?.raw).length;
      const kids = [el('h2', { textContent: `第 ${i + 1} 份，共 ${n} 列` }), el('div', { className: 'set' },
        l.sheets.length > 1 ? pick('工作表', l.s, l.sheets.map((s, k) => [k, s.name + (s.hidden ? '（隱藏）' : '')]), v => { l.s = +v; look(i); pair(); }) : null,
        pick('標題在哪一列', l.head, [[-1, '沒有標題'], ...sh.rows.slice(0, 20).map((r, k) => [k, `第 ${r.no} 列：${cut(r.cells.map(T).map(x => x.trim()).filter(Boolean).join('、'), 18)}`])], v => look(i, +v)),
        pick('編號欄', l.id, cols, v => { l.id = +v; }), pick('姓名欄', l.name, cols, v => { l.name = +v; }),
        i ? pick('只算符合條件的列', l.by, [[-1, '全部都算'], ...l.cols.map(x => [x.c, '看「' + x.h + '」這一欄'])], v => { l.by = +v; l.want = new Set(); }) : null)];
      if (i && l.by >= 0) {
        const v = values(l);
        kids.push(el('fieldset', { className: 'want' }, el('legend', { textContent: '要算進來的內容，可以選很多個' }), ...v.slice(0, 40).map(([t, k]) => el('label', { className: 'ck' }, el('input', { type: 'checkbox', checked: l.want.has(t), onchange: e => { l.want[e.target.checked ? 'add' : 'delete'](t); drop(); } }), `${cut(t || '空白', 24)}（${k}）`)), v.length > 40 ? el('p', { className: 'sm', textContent: `這一欄有 ${v.length} 種內容，只列出最多的 40 種。` }) : null));
      }
      if (sh.hid) kids.push(el('p', { className: 'sm', textContent: `這張工作表有 ${sh.hid} 列被隱藏或篩選掉，也會一起比對。` }));
      if (twice > 1) kids.push(el('p', { className: 'er', textContent: `這張表有 ${twice} 個「${l.cols.find(y => y.c === l.name).raw}」欄，只會比對選的那一欄。左右並排的名單，請先在 Excel 接成一長條。` }));
      box.replaceChildren(...kids.filter(Boolean));
    });
    $('run').textContent = L[0] && L[1] ? '開始比對' : '找出重複的資料';
    $('how').textContent = how(); if (focus) [...document.querySelectorAll('#setup select')].find(s => s.dataset.k === focus)?.focus();
  }
  const how = () => { const [a, b] = L; if (!a || !b) return '只有一份名單，只會找裡面重複的資料。'; return a.id >= 0 && b.id >= 0 ? '會用編號比對，姓名用來核對。兩份的編號要是同一種，例如都是員工編號。' : a.name >= 0 && b.name >= 0 ? '會用姓名比對，同名的人要請你確認。兩份都有編號的話，用編號會更準。' : ''; };

  /* ───── 比對 ───── */
  $('run').onclick = () => work('比對中', () => {
    const list = L.filter(Boolean); for (const l of list) if (l.id < 0 && l.name < 0) throw new R.Oops('請先選編號欄或姓名欄，至少要選一個。');
    if (L[0] && L[1] && !(L[0].id >= 0 && L[1].id >= 0) && !(L[0].name >= 0 && L[1].name >= 0)) throw new R.Oops('兩份名單要有同一種欄位才能比對，例如都選編號，或都選姓名。');
    if (L[1]?.by >= 0 && !L[1].want.size) throw new R.Oops('請勾選要算進來的內容，或改回「全部都算」。');
    drop();
    used = list.map(l => { const v = l.by >= 0 && l.want.size; return { id: l.id, name: l.name, cols: l.cols, file: l.file, sheet: l.sheets[l.s].name, rows: v ? rowsOf(l).filter(r => l.want.has(T(r.cells[l.by]).trim())) : rowsOf(l), only: v ? `${l.cols.find(x => x.c === l.by).h}是 ${[...l.want].map(x => x || '空白').join('、')}` : '' }; });
    kept = ''; res = R.compare(used[0], used[1] || null); tab = used[1] ? 'miss' : 'dup'; draw(); $('result').hidden = false; $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  /* ───── 結果 ───── */
  const cells = (r, cols) => cols.map(x => T(r.cells[x.c]));
  const table = (head, rows) => el('div', {}, el('div', { className: 'scroll', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map(h => el('th', { textContent: h })))), el('tbody', {}, ...rows.slice(0, SHOW).map(r => el('tr', {}, ...r.map(c => el('td', { textContent: c }))))))), rows.length > SHOW ? el('p', { className: 'sm', textContent: `畫面先顯示前 ${SHOW} 筆，${rows.length.toLocaleString()} 筆都在下載的 Excel 裡。` }) : null);
  const facts = (r, cols) => cols.filter(x => T(r.cells[x.c]).trim()).map(x => `${x.h}：${T(r.cells[x.c]).trim()}`).join('　');
  const many = (q, cols) => q.rows.slice(0, 3).map(r => facts(r, cols)).join('\n') + (q.rows.length > 3 ? `\n共 ${q.rows.length} 列` : '');
  let kept = ''; const mark = () => res && [said.size, steps.length, [...said.values()].filter(Boolean).length, res.P.length].join();
  const decide = list => { const undo = list.map(([p]) => p); for (const [p, q] of list) said.set(p, q); steps.push(undo); window.touched?.(); draw(); };
  function draw() {
    const [A, B] = used; now = B ? R.settle(res, said) : null; const real = res.dup.filter(d => !d.twin), out = $('result'), n = x => x.length.toLocaleString();
    const tabs = B ? [['miss', '第二份沒有', n(now.miss)], ['hit', '兩份都有', now.hit.size.toLocaleString()], ['only', '只有第二份有', n(now.only)], ['dup', '資料重複', n(real)], ['ask', '要你確認', n(now.ask)]] : [];
    const note = []; if (B && now.ask.length && tab !== 'ask') note.push(el('p', { className: 'warn' }, `還有 ${n(now.ask)} 人分不出來，確認完人數才準。`, el('button', { type: 'button', textContent: '去確認', onclick: () => { tab = 'ask'; draw(); } })));
    if (B && res.mode === 'id' && ![...res.hit.values()].some(x => !x.how) && res.P.some(p => p.i) && res.Q.some(q => q.i)) note.push(el('p', { className: 'er', textContent: '兩份的編號一筆都對不上。請確認選的是同一種編號，或把編號欄改成「沒有這一欄」，用姓名比對。' }));
    const blank = [[1, res.blankA], [2, res.blankB]].filter(x => x[1].length); if (blank.length) note.push(el('p', { className: 'sm', textContent: blank.map(([i, r]) => `第 ${i} 份有 ${r.length} 列沒有編號也沒有姓名，沒有比對（原檔第 ${r.slice(0, 8).map(x => x.no).join('、')}${r.length > 8 ? '…' : ''} 列）。`).join('') }));
    const auto = B ? [...res.hit.values()].filter(x => x.how === 'zero').length : 0; if (auto) note.push(el('p', { className: 'sm', textContent: `有 ${auto} 人的編號只差開頭的 0，姓名也一樣，已經算成同一人。` }));
    const torn = used.map((l, i) => [i + 1, l.name < 0 ? 0 : l.rows.filter(r => R.broken(R.norm(T(r.cells[l.name])))).length]).filter(x => x[1]), by = B ? [...res.hit.values()].filter(x => x.how === 'bad').length : 0;
    if (torn.length) note.push(el('p', { className: 'sm', textContent: `${torn.map(([i, k]) => B ? `第 ${i} 份有 ${k.toLocaleString()} 列` : `有 ${k.toLocaleString()} 列`).join('，')}姓名有亂碼，例如「?」或方框。${by ? `其中 ${by.toLocaleString()} 人的編號一樣，已經算成同一人。` : ''}工具沒辦法把字救回來，請回原系統查正確的字。` }));
    let main;
    if (tab === 'miss') main = now.miss.length ? table(A.cols.map(x => x.h), now.miss.map(p => cells(p.rows[0], A.cols))) : el('p', { className: 'ok', textContent: '第 1 份的人，第 2 份都有。' + (now.ask.length ? '還沒確認的不算在內。' : '') });
    else if (tab === 'hit') main = now.hit.size ? table([...A.cols.map(x => x.h), ...B.cols.map(x => '第二份：' + x.h)], [...now.hit].slice(0, SHOW).map(([p, x]) => [...cells(p.rows[0], A.cols), ...cells(x.q.rows[0], B.cols)]).concat(Array(Math.max(0, now.hit.size - SHOW)))) : el('p', { className: 'ok', textContent: '沒有兩份都有的人。' });
    else if (tab === 'only') main = now.only.length ? table(B.cols.map(x => x.h), now.only.map(q => cells(q.rows[0], B.cols))) : el('p', { className: 'ok', textContent: '第 2 份沒有多出來的人。' });
    else if (tab === 'dup') {
      const part = (w, twin) => { const g = res.dup.filter(d => d.which === w && !!d.twin === twin), L = used[w - 1], of = B ? `第 ${w} 份有 ${n(g)} 組` : `有 ${n(g)} 組`; return g.length ? [el('h3', { textContent: twin ? `${of}同名的人，編號不一樣，可能是不同人` : `${of}重複` }), table(['組別', '原因', '第幾列', ...L.cols.map(x => x.h)], g.flatMap((d, k) => d.rows.map(r => [k + 1, d.why, r.no, ...cells(r, L.cols)])))] : []; };
      main = el('div', { className: 'stack' }, real.length ? null : el('p', { className: 'ok', textContent: '沒有重複的資料。' }), ...[1, 2].flatMap(w => part(w, false)), ...[1, 2].flatMap(w => part(w, true)));
    }
    else main = asks(A, B);
    out.replaceChildren(el('div', { className: 'box' }, el('h2', { textContent: '比對結果' }), ...note,
      B ? el('div', { className: 'tabs5', role: 'group', 'aria-label': '結果分類' }, ...tabs.map(([k, t, c]) => el('button', { type: 'button', ariaPressed: String(k === tab), onclick: () => { tab = k; draw(); out.querySelector('[aria-pressed=true]').focus(); } }, el('b', { textContent: c }), t))) : null, main,
      el('div', { className: 'bar' }, el('button', { type: 'button', id: 'save', className: 'go', textContent: '下載結果（Excel）', onclick: save }), steps.length ? el('button', { type: 'button', textContent: '取消上一個確認', onclick: () => { for (const p of steps.pop()) said.delete(p); tab = 'ask'; draw(); } }) : null)));
  }
  function asks(A, B) {
    if (!now.ask.length) return el('p', { className: 'ok', textContent: res.ask.length ? '都確認完了。' : '沒有需要確認的人。' });
    const box = el('div', { className: 'stack' }); let left = 60;
    for (const [why, title] of Object.entries(R.WHY)) {
      const g = now.ask.filter(x => x.why === why); if (!g.length) continue;
      const times = new Map(); for (const x of g) for (const q of x.to) times.set(q, (times.get(q) || 0) + 1); const sure = g.filter(x => x.to.length === 1 && times.get(x.to[0]) === 1);
      box.append(el('div', { className: 'bar' }, el('h3', { textContent: `${title}，${g.length} 人` }), sure.length > 1 && why !== 'names' ? el('button', { type: 'button', textContent: `這 ${sure.length} 人都算同一人`, onclick: () => decide(sure.map(x => [x.p, x.to[0]])) }) : null));
      for (const x of g.slice(0, Math.max(0, left))) { left--;
        box.append(el('div', { className: 'who' }, el('p', { className: 'nm pre', textContent: '第 1 份　' + many(x.p, A.cols) }), ...x.to.slice(0, 8).map(q => el('div', { className: 'bar' }, el('p', { className: 'grow pre', textContent: '第 2 份　' + many(q, B.cols) }), el('div', { className: 'pick' }, el('button', { type: 'button', textContent: x.to.length > 1 ? '是這一位' : '是同一人', onclick: () => decide([[x.p, q]]) }), x.to.length > 1 ? null : el('button', { type: 'button', textContent: '不是同一人', onclick: () => decide([[x.p, null]]) })))), x.to.length > 8 ? el('p', { className: 'sm', textContent: `另外還有 ${x.to.length - 8} 位可能的人。` }) : null, x.to.length > 1 ? el('div', { className: 'bar' }, el('button', { type: 'button', textContent: '都不是', onclick: () => decide([[x.p, null]]) })) : null));
      }
    }
    if (now.ask.length > 60) box.append(el('p', { className: 'sm', textContent: `先列出 60 人，確認完會再補上。全部 ${now.ask.length} 人也在下載的 Excel 裡。` }));
    return box;
  }
  const stamp = () => { const d = new Date(), p = x => String(x).padStart(2, '0'); return `${d.getFullYear() - 1911}${p(d.getMonth() + 1)}${p(d.getDate())}`; };
  const save = () => work('製作 Excel 中', () => {
    const b = R.report(res, now, used[0], used[1] || null), a = el('a', { href: URL.createObjectURL(new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: `名冊比對結果_${stamp()}.xlsx`, hidden: true });
    body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  });
  // 單機版沒有共用的離開提醒，這裡自己提醒
  addEventListener('click', e => { if (e.target.closest?.('a[download]')) kept = mark(); }, true);
  addEventListener('beforeunload', e => { if (!window.touched && res && kept !== mark()) { e.preventDefault(); e.returnValue = true; } });
  $('clear').onclick = () => { L[0] = L[1] = null; drop(); fields(); say(''); $('f1').focus(); };

  /* ───── 假名冊，讓人先試試看 ───── */
  $('demo').onclick = () => work('準備假名冊', () => {
    const d = v => ({ t: String(v), v, k: 'd' });
    const a = [['115 年感染管制課程應上課名單（全部都是假資料）'], ['員工編號', '姓名', '單位'], ['001201', '王測試', '內科病房'], ['001202', '陳範例', '內科病房'], ['001203', '林假名', '外科病房'], ['001204', '黃示範', '門診'], ['001205', '張虛構', '門診'], ['001206', '李樣本', '檢驗科'], ['001207', '吳練習', '藥劑科'], ['001208', '林假名', '行政室'], ['001205', '張虛構', '門診']];
    const b = [['員工編號', '姓名', '簽到日期'], ['001201', '王 測試', d(46052)], ['1202', '陳範例', d(46052)], ['001203', '林假名', d(46053)], ['1204', '', d(46053)], ['001299', '周外加', d(46053)], ['001260', '李樣本', d(46054)], ['001201', '王測試', d(46054)]];
    put(0, '範例_應上課名單.xlsx', R.write([{ name: '應上課', rows: a }])); put(1, '範例_簽到表.xlsx', R.write([{ name: '簽到', head: true, rows: b }])); window.touched?.();
    $('setup').scrollIntoView({ block: 'start' });
  });
})();
