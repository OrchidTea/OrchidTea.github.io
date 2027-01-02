(() => {
  const R = window.Roster, T = R.T, $ = id => document.getElementById(id), body = document.body;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k !== null && k !== undefined)); return e; };
  const say = (t, busy) => { $('msg').textContent = t || ''; $('msg').hidden = !t; body.classList.toggle('busy', !!busy); };
  const work = async (t, f) => { say(t, true); await new Promise(r => setTimeout(r, 40)); try { await f(); if (body.classList.contains('busy')) say(''); } catch (e) { say(e instanceof R.Oops ? e.message : '處理時出了問題，請再試一次。'); if (!(e instanceof R.Oops)) console.error(e); } };
  const L = [null, null], SHOW = 200, MAX = 6, tip = [$('l1').textContent, $('l2').textContent]; // L[0] 是完整的名單，後面都是紀錄
  let last = false, again = 0; const names = new Map(); // names：自己取的欄名
  let res = null, said = new Map(), steps = [], tab = '', now = null, used = null;

  /* ───── 放檔案、選欄位 ───── */
  const bytesOf = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(new Uint8Array(r.result)); r.onerror = () => no(new R.Oops('這個檔案讀不到，請確認它沒有被其他程式鎖住。')); r.readAsArrayBuffer(f); });
  const put = (i, name, bytes) => {
    const sheets = R.read(bytes, name); let best = sheets.findIndex(s => !s.hidden && R.headRow(s.rows) >= 0); if (best < 0) best = Math.max(0, sheets.findIndex(s => !s.hidden));
    L[i] = { file: name, sheets, s: best, label: name.replace(/\.[^.]+$/, '').trim() || name }; look(i); pair(); fields(); drop();
  };
  const recs = () => L.slice(1).filter(Boolean), kindOf = l => Object.keys(l.ids).find(k => l.ids[k] === l.id) || '', body1 = l => l.sheets[l.s].rows.slice(l.head + 1);
  const look = (i, head) => { const l = L[i], rows = l.sheets[l.s].rows; l.head = head ?? R.headRow(rows); l.cols = R.columns(rows, l.head); Object.assign(l, R.guess(rows, l.head, l.cols), { by: -1, want: new Set(), take: null, own: false, mine: false, split: null, date: R.dateCol(rows, l.head, l.cols) }); l.id0 = l.id; };
  const pair = () => { // 幾份都有同一種編號就用它；員工編號和身分證字號不能互比，完全沒有共同的編號就改用姓名
    const a = L[0], rs = recs(); for (const l of L) if (l && !l.mine) l.id = l.id0; if (!a || !rs.length) { if (a) a.take = null; return; }
    const many = k => a.ids[k] === undefined ? 0 : rs.filter(l => l.ids[k] !== undefined).length, k = a.mine ? kindOf(a) : R.kinds.reduce((m, x) => many(x) > many(m) ? x : m);
    if (!a.mine && many(k)) a.id = a.ids[k];
    if (rs.some(l => R.common(a, l))) { for (const l of rs) if (!l.mine) l.id = l.ids[k] !== undefined && a.ids[k] !== undefined ? l.ids[k] : l.ids[R.common(a, l)] ?? (l.kind && l.name >= 0 ? -1 : l.id0); }
    else if (a.kind && a.name >= 0 && !a.mine && rs.every(l => l.kind && l.name >= 0 && !l.mine)) for (const l of [a, ...rs]) l.id = -1;
    for (const l of rs) { l.can = R.splits(body1(l), l.cols, l); if (!l.own) l.take = new Set(R.carry(l.sheets[l.s].rows, l.head, l.cols, l, a)); }
  };
  const splitOf = l => l.split ?? R.splitCol(l.can, recs().length > 1 ? 1 : 2); // 沒有自己選過就自動猜
  const take = (i, files) => { files = [...files]; if (!files.length) return; work('讀取檔案中', async () => {
    for (const f of files) { const b = await bytesOf(f); if (i >= MAX) throw new R.Oops(`一次最多放 ${MAX - 1} 份紀錄。`); if (!$('z' + (i + 1))) zone(i); put(i, f.name, b); do i++; while (L[i]); }
  }); };
  const drop = () => { res = now = null; said = new Map(); steps = []; $('result').replaceChildren(); $('result').hidden = true; };
  const wire = i => {
    const z = $('z' + (i + 1)), f = $('f' + (i + 1));
    f.onchange = () => { const l = [...f.files]; f.value = ''; take(i, l); };
    for (const k of ['dragenter', 'dragover']) z.addEventListener(k, e => { e.preventDefault(); z.classList.add('over1'); });
    for (const k of ['dragleave', 'drop']) z.addEventListener(k, e => { e.preventDefault(); z.classList.remove('over1'); });
    z.addEventListener('drop', e => take(i, e.dataTransfer.files));
  };
  const zone = i => { // 再多放一份紀錄的框
    L[i] ??= null; tip[i] = '例如另一種疫苗的施打紀錄';
    $('z' + i).after(el('label', { className: 'drop', id: 'z' + (i + 1) }, el('b', { className: 'k', textContent: `${i + 1}. 另一份紀錄` }), el('span', { id: 'l' + (i + 1), textContent: tip[i] }), el('input', { type: 'file', id: 'f' + (i + 1), accept: $('f2').accept, multiple: true })));
    wire(i); $('add').hidden = L.length >= MAX;
  };
  const less = n => { while (L.length > n) { $('z' + L.length).remove(); L.pop(); } $('add').hidden = false; };
  wire(0); wire(1); $('add').onclick = () => { zone(L.length); $('f' + L.length).focus(); };
  for (const k of ['dragover', 'drop']) addEventListener(k, e => e.preventDefault()); // 掉在框外時，不讓瀏覽器直接打開檔案

  const pick = (label, value, list, f, at = '') => { const s = el('select', {}, ...list.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(v) === String(value) }))); s.onchange = () => { f(s.value); drop(); fields(s.dataset.k); }; s.dataset.k = at + label; return el('label', {}, el('span', { textContent: label }), s); };
  const cut = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;
  const rowsOf = body1;
  const values = l => { const m = new Map(); for (const r of rowsOf(l)) { const t = T(r.cells[l.by]).trim(); m.set(t, (m.get(t) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  function fields(focus) {
    $('setup').hidden = !L.some(Boolean); const rs = recs(), box = [];
    L.forEach((l, i) => {
      $('l' + (i + 1)).textContent = l ? l.file : tip[i]; $('z' + (i + 1)).classList.toggle('has', !!l); if (!l) return;
      const sh = l.sheets[l.s], cols = [[-1, '沒有這一欄'], ...l.cols.map(x => [x.c, x.h + (x.ex ? `（例如 ${cut(x.ex, 14)}）` : '')])], n = (sh.rows.length - l.head - 1).toLocaleString();
      const twice = l.head >= 0 && l.cols.filter(x => x.raw && x.raw === l.cols.find(y => y.c === l.name)?.raw).length, P = (a, b, c, d) => pick(a, b, c, d, i + '：');
      const kids = [el('div', { className: 'bar' }, el('h2', { className: 'grow', textContent: `第 ${i + 1} 份，共 ${n} 列` }), i > 1 ? el('button', { type: 'button', textContent: '拿掉這一份', onclick: () => { const keep = L.slice(); less(2); keep.splice(i, 1); keep.slice(2).forEach((x, k) => { zone(k + 2); L[k + 2] = x; }); pair(); drop(); fields(); $('add').focus(); } }) : null), el('div', { className: 'set' },
        l.sheets.length > 1 ? P('工作表', l.s, l.sheets.map((s, k) => [k, s.name + (s.hidden ? '（隱藏）' : '')]), v => { l.s = +v; look(i); pair(); }) : null,
        P('標題在哪一列', l.head, [[-1, '沒有標題'], ...sh.rows.slice(0, 20).map((r, k) => [k, `第 ${r.no} 列：${cut(r.cells.map(T).map(x => x.trim()).filter(Boolean).join('、'), 18)}`])], v => { look(i, +v); pair(); }),
        P('編號欄', l.id, cols, v => { l.id = +v; l.mine = true; pair(); }), P('姓名欄', l.name, cols, v => { l.name = +v; pair(); }),
        i ? P('只算符合條件的列', l.by, [[-1, '全部都算'], ...l.cols.map(x => [x.c, '看「' + x.h + '」這一欄'])], v => { l.by = +v; l.want = new Set(); }) : null)];
      if (i && l.by >= 0) {
        const v = values(l);
        kids.push(el('fieldset', { className: 'want' }, el('legend', { textContent: '要算進來的內容，可以選很多個' }), ...v.slice(0, 40).map(([t, k]) => el('label', { className: 'ck' }, el('input', { type: 'checkbox', checked: l.want.has(t), onchange: e => { l.want[e.target.checked ? 'add' : 'delete'](t); drop(); heads(); } }), `${cut(t || '空白', 24)}（${k}）`)), v.length > 40 ? el('p', { className: 'sm', textContent: `這一欄有 ${v.length} 種內容，只列出最多的 40 種。` }) : null));
      }
      if (i && L[0]) {
        const sp = splitOf(l), rest = l.cols.filter(x => x.c !== l.id && x.c !== l.name && x.c !== sp), whole = rs.length > 1 && sp < 0;
        if (l.can.length || whole) kids.push(el('div', { className: 'set' },
          l.can.length ? P('分成不同欄', sp, [[-1, rs.length > 1 ? '不分，整份算同一項' : '不分，每一筆往右排'], ...l.can.map(x => [x.c, `依「${x.h}」：${cut(x.v.join('、'), 20)}`])], v => { l.split = +v; }) : null,
          whole ? el('label', {}, el('span', { textContent: '這一份叫什麼' }), el('input', { type: 'text', value: l.label, maxLength: 30, oninput: e => { l.label = e.target.value.trim() || `第 ${i + 1} 份`; drop(); heads(); } })) : null));
        if (rest.length) kids.push(el('fieldset', { className: 'want' }, el('legend', { textContent: '要接到完整名單的欄位' }), ...rest.map(x => el('label', { className: 'ck' }, el('input', { type: 'checkbox', checked: l.take.has(x.c), onchange: e => { l.own = true; l.take[e.target.checked ? 'add' : 'delete'](x.c); drop(); heads(); } }), x.h))));
      }
      if (sh.hid) kids.push(el('p', { className: 'sm', textContent: `這張工作表有 ${sh.hid} 列被隱藏或篩選掉，也會一起比對。` }));
      if (twice > 1) kids.push(el('p', { className: 'er', textContent: `這張表有 ${twice} 個「${l.cols.find(y => y.c === l.name).raw}」欄，只會比對選的那一欄。左右並排的名單，請先在 Excel 接成一長條。` }));
      box.push(el('div', { id: 's' + (i + 1) }, ...kids.filter(Boolean)));
    });
    if (L[0] && rs.some(l => l.date >= 0)) box.push(el('div', { className: 'set' }, pick('同一人同一項有很多筆時', last ? 1 : 0, [[0, '每一筆都列出來'], [1, '只留日期最新的一筆']], v => { last = v === '1'; })));
    $('lists').replaceChildren(...box); heads();
    $('run').textContent = L[0] && rs.length ? '開始比對' : '找出重複的資料';
    $('how').textContent = how(); if (focus) [...document.querySelectorAll('#setup select')].find(s => s.dataset.k === focus)?.focus();
  }
  const how = () => {
    const a = L[0], rs = recs(); if (!a || !rs.length) return '只有一份名單，只會找裡面重複的資料。'; const ka = kindOf(a), say1 = (l, k) => k === 'idno' ? '身分證字號' : l.cols.find(x => x.c === l.id)?.raw || '編號';
    if (a.id < 0 || rs.every(l => l.id < 0)) return a.name >= 0 && rs.every(l => l.name >= 0) ? '會用姓名對人，同名的人要請你確認。都有身分證字號或員工編號的話，用編號會更準。' : '';
    return `會用${say1(a, ka)}對人，姓名只用來核對，再把紀錄接到完整名單後面。` + L.slice(1).map((l, i) => !l ? '' : l.id < 0 ? `第 ${i + 2} 份沒有選編號，用姓名對。` : ka && kindOf(l) && kindOf(l) !== ka ? a.ids[kindOf(l)] !== undefined ? `第 ${i + 2} 份用${say1(l, kindOf(l))}對。` : `第 ${i + 2} 份選的編號，完整名單裡沒有同一種。` : '').join('');
  };

  const plain = l => { const v = l.by >= 0 && l.want.size; return { id: l.id, name: l.name, kind: kindOf(l), ids: l.ids, take: [...(l.take || [])], split: L[0] && l !== L[0] ? splitOf(l) : -1, label: l.label, no: L.indexOf(l) + 1, date: l.date, cols: l.cols, file: l.file, sheet: l.sheets[l.s].name, rows: v ? rowsOf(l).filter(r => l.want.has(T(r.cells[l.by]).trim())) : rowsOf(l), only: v ? `${l.cols.find(x => x.c === l.by).h}是 ${[...l.want].map(x => x || '空白').join('、')}` : '' }; };
  const pile = (rs, brief) => { // brief：只要知道會有哪些欄，同一種各拿一列就夠
    const seen = new Map(), R2 = rs.map(plain); for (const l of R2) { const k = seen.get(l.label) || 0; seen.set(l.label, k + 1); if (k) l.label += `（${k + 1}）`; } // 兩份同名的檔案要分得開
    if (brief) for (const l of R2) { const m = new Map(); for (const r of l.rows) { const t = l.split < 0 ? '' : R.norm(T(r.cells[l.split])); if (!m.has(t)) m.set(t, r); } l.rows = [...m.values()]; }
    const A = plain(L[0]); if (brief) A.rows = []; return Object.assign(R.stack(A, R2), { names });
  };
  function heads() { // 帶回來的每一欄要叫什麼
    const box = $('heads'); if (!L[0] || !recs().length) return box.replaceChildren(); const B = pile(recs(), true);
    box.replaceChildren(el('h2', { textContent: '帶回來的欄名' }), el('p', { className: 'sm', textContent: '會照這個順序接在完整名單後面，欄名可以直接改。同一人有好幾筆時，後面會自動加上「（第 1 筆）」。' }), el('div', { className: 'set' }, ...R.titles(L[0], B).flatMap(g => [g.yes, ...g.cols].map(x => el('label', {}, el('span', { textContent: (g.label ? g.label + '，' : '') + x.of }), el('input', { type: 'text', value: x.h, maxLength: 40, oninput: e => { const t = e.target.value.trim(); t ? names.set(x.key, t) : names.delete(x.key); clearTimeout(again); again = setTimeout(() => res && draw(), 400); }, onblur: e => { if (!e.target.value.trim()) heads(); } }))))));
  }

  /* ───── 比對 ───── */
  $('run').onclick = () => work('比對中', () => {
    const a = L[0], rs = recs(), list = L.filter(Boolean); if (!a && rs.length > 1) throw new R.Oops('請先放第 1 份完整的名單。');
    for (const l of list) if (l.id < 0 && l.name < 0) throw new R.Oops('請先選編號欄或姓名欄，至少要選一個。');
    if (a) for (const l of rs) if (!(a.id >= 0 && l.id >= 0) && !(a.name >= 0 && l.name >= 0)) throw new R.Oops('每一份都要有同一種欄位才能比對，例如都選編號，或都選姓名。');
    if (rs.some(l => l.by >= 0 && !l.want.size)) throw new R.Oops('請勾選要算進來的內容，或改回「全部都算」。');
    drop();
    used = [plain(a || rs[0]), a ? pile(rs) : null];
    kept = ''; res = R.compare(used[0], used[1]); tab = used[1] ? 'all' : 'dup'; draw(); $('result').hidden = false; $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  /* ───── 結果 ───── */
  const cells = (r, cols) => cols.map(x => T(r.cells[x.c]));
  const table = (head, rows) => el('div', {}, el('div', { className: 'scroll', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map(h => el('th', { textContent: h })))), el('tbody', {}, ...rows.slice(0, SHOW).map(r => el('tr', {}, ...r.map(c => el('td', { textContent: c }))))))), rows.length > SHOW ? el('p', { className: 'sm', textContent: `畫面先顯示前 ${SHOW} 筆，${rows.length.toLocaleString()} 筆都在下載的 Excel 裡。` }) : null);
  const facts = (r, cols) => cols.filter(x => T(r.cells[x.c]).trim()).map(x => `${x.h}：${T(r.cells[x.c]).trim()}`).join('　');
  const many = (q, cols) => q.rows.slice(0, 3).map(r => facts(r, cols)).join('\n') + (q.rows.length > 3 ? `\n共 ${q.rows.length} 列` : '');
  let kept = ''; const mark = () => res && [said.size, steps.length, [...said.values()].filter(Boolean).length, res.P.length, ...names.values()].join();
  const decide = list => { const undo = list.map(([p]) => p); for (const [p, q] of list) said.set(p, q); steps.push(undo); window.touched?.(); draw(); };
  function draw() {
    const [A, B] = used; now = B ? R.settle(res, said) : null; const real = res.dup.filter(d => !d.twin && !d.more), out = $('result'), n = x => x.length.toLocaleString();
    const tabs = B ? [['all', '合併名單', n(A.rows)], ['miss', '沒有紀錄', n(now.miss)], ['hit', '有紀錄', now.hit.size.toLocaleString()], ['only', '只有紀錄裡有', n(now.only)], ['dup', '資料重複', n(real)], ['ask', '要你確認', n(now.ask)]] : [];
    const note = []; if (B && now.ask.length && tab !== 'ask') note.push(el('p', { className: 'warn' }, `還有 ${n(now.ask)} 人分不出來，確認完人數才準。`, el('button', { type: 'button', textContent: '去確認', onclick: () => { tab = 'ask'; draw(); } })));
    if (B && res.mode === 'id' && ![...res.hit.values()].some(x => x.how !== 'zero') && res.P.some(p => p.i) && res.Q.some(q => q.i)) note.push(el('p', { className: 'er', textContent: '編號一筆都對不上。請確認選的是同一種編號，或把編號欄改成「沒有這一欄」，用姓名比對。' }));
    const blank = [[B ? '完整名單' : '', res.blankA], ...(B ? B.lists.map((l, s) => [`第 ${l.no} 份`, res.blankB.filter(r => r.s === s)]) : [])].filter(x => x[1].length); if (blank.length) note.push(el('p', { className: 'sm', textContent: blank.map(([w, r]) => `${w}有 ${r.length} 列沒有編號也沒有姓名，沒有比對（原檔第 ${r.slice(0, 8).map(x => x.no).join('、')}${r.length > 8 ? '…' : ''} 列）。`).join('') }));
    const auto = B ? [...res.hit.values()].filter(x => x.how === 'zero').length : 0; if (auto) note.push(el('p', { className: 'sm', textContent: `有 ${auto} 人的編號只差開頭的 0，姓名也一樣，已經算成同一人。` }));
    const torn = used.filter(Boolean).map((l, i) => [i ? '紀錄' : '完整名單', l.name < 0 ? 0 : l.rows.filter(r => R.broken(R.norm(T(r.cells[l.name])))).length]).filter(x => x[1]), by = B ? [...res.hit.values()].filter(x => x.how === 'bad').length : 0;
    if (torn.length) note.push(el('p', { className: 'sm', textContent: `${torn.map(([i, k]) => B ? `${i}有 ${k.toLocaleString()} 列` : `有 ${k.toLocaleString()} 列`).join('，')}姓名有亂碼，例如「?」或方框。${by ? `其中 ${by.toLocaleString()} 人的編號一樣，已經算成同一人。` : ''}工具沒辦法把字救回來，請回原系統查正確的字。` }));
    const part = B ? [...res.hit.values()].filter(x => x.how === 'part').length : 0; if (part) note.push(el('p', { className: 'sm', textContent: `有 ${part.toLocaleString()} 人的身分證字號一樣，姓名有幾個字不同，已經算成同一人，合併名單最後一欄有註明。` }));
    const J = (limit, want) => R.join(res, now, A, B, last, limit, want), show = (j, total) => table(j.head, j.rows.map(r => r.map(T)).concat(Array(Math.max(0, total - SHOW))));
    const c = B ? J(0).count : []; if (c.length) note.push(el('p', { className: 'per' }, ...c.map(x => el('span', {}, el('b', { textContent: x.label }), `　有 ${x.got.toLocaleString()} 人，沒有 ${x.no.toLocaleString()} 人`))));
    let main;
    if (tab === 'all') main = show(J(SHOW), A.rows.length);
    else if (tab === 'miss') main = now.miss.length ? table(A.cols.map(x => x.h), now.miss.map(p => cells(p.rows[0], A.cols))) : el('p', { className: 'ok', textContent: '完整名單的人都有紀錄。' + (now.ask.length ? '還沒確認的不算在內。' : '') });
    else if (tab === 'hit') main = now.hit.size ? show(J(SHOW, (p, r) => now.hit.has(p) && p.rows[0] === r), now.hit.size) : el('p', { className: 'ok', textContent: '沒有人有紀錄。' });
    else if (tab === 'only') main = now.only.length ? table([...B.cols.map(x => x.h), '比對說明'], R.near(res, now.only).map(([r, t]) => [...cells(r, B.cols), t])) : el('p', { className: 'ok', textContent: '紀錄裡沒有多出來的人。' });
    else if (tab === 'dup') {
      const part = (w, twin) => { const g = res.dup.filter(d => d.which === w && !d.more && !!d.twin === twin), L = used[w - 1], of = B ? `${w === 1 ? '完整名單' : '紀錄'}有 ${n(g)} 組` : `有 ${n(g)} 組`; return g.length ? [el('h3', { textContent: twin ? `${of}同名的人，編號不一樣，可能是不同人` : `${of}重複` }), table(['組別', '原因', '第幾列', ...L.cols.map(x => x.h)], g.flatMap((d, k) => d.rows.map(r => [k + 1, d.why, r.no, ...cells(r, L.cols)])))] : []; };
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
      box.append(el('div', { className: 'bar' }, el('h3', { textContent: `${title}，${g.length} 人` }), sure.length > 1 && (why !== 'names' || A.kind === 'idno') ? el('button', { type: 'button', textContent: `這 ${sure.length} 人都算同一人`, onclick: () => decide(sure.map(x => [x.p, x.to[0]])) }) : null));
      for (const x of g.slice(0, Math.max(0, left))) { left--;
        box.append(el('div', { className: 'who' }, el('p', { className: 'nm pre', textContent: '完整名單　' + many(x.p, A.cols) }), ...x.to.slice(0, 8).map(q => el('div', { className: 'bar' }, el('p', { className: 'grow pre', textContent: '紀錄　' + many(q, B.cols) }), el('div', { className: 'pick' }, el('button', { type: 'button', textContent: x.to.length > 1 ? '是這一位' : '是同一人', onclick: () => decide([[x.p, q]]) }), x.to.length > 1 ? null : el('button', { type: 'button', textContent: '不是同一人', onclick: () => decide([[x.p, null]]) })))), x.to.length > 8 ? el('p', { className: 'sm', textContent: `另外還有 ${x.to.length - 8} 位可能的人。` }) : null, x.to.length > 1 ? el('div', { className: 'bar' }, el('button', { type: 'button', textContent: '都不是', onclick: () => decide([[x.p, null]]) })) : null));
      }
    }
    if (now.ask.length > 60) box.append(el('p', { className: 'sm', textContent: `先列出 60 人，確認完會再補上。全部 ${now.ask.length} 人也在下載的 Excel 裡。` }));
    return box;
  }
  const stamp = () => { const d = new Date(), p = x => String(x).padStart(2, '0'); return `${d.getFullYear() - 1911}${p(d.getMonth() + 1)}${p(d.getDate())}`; };
  const save = () => work('製作 Excel 中', () => {
    const b = R.report(res, now, used[0], used[1], last), a = el('a', { href: URL.createObjectURL(new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: `名冊比對結果_${stamp()}.xlsx`, hidden: true });
    body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  });
  // 單機版沒有共用的離開提醒，這裡自己提醒
  addEventListener('click', e => { if (e.target.closest?.('a[download]')) kept = mark(); }, true);
  addEventListener('beforeunload', e => { if (!window.touched && res && kept !== mark()) { e.preventDefault(); e.returnValue = true; } });
  $('clear').onclick = () => { less(2); L[0] = L[1] = null; last = false; names.clear(); drop(); fields(); say(''); $('f1').focus(); };

  /* ───── 假名冊，讓人先試試看 ───── */
  $('demo').onclick = () => work('準備假名冊', () => {
    const d = v => ({ t: String(v), v, k: 'd' });
    const a = [['全院同仁名單（全部都是假資料）'], ['員工編號', '姓名', '身分證字號', '生日', '單位'], ['001201', '王測試', 'A100000000', '070/01/02', '內科病房'], ['001202', '陳祿範', 'B200000001', '075/03/14', '內科病房'], ['001203', '林假名', 'C100000002', '080/05/06', '外科病房'], ['001204', '黃示範', 'D200000003', '082/07/08', '門診'], ['001205', '張虛構', 'E100000004', '078/09/10', '門診'], ['001206', '李樣本', 'F200000005', '085/11/12', '檢驗科'], ['001207', '吳練習', 'G100000006', '088/12/24', '藥劑科']];
    const b = [['身分證字號', '姓名', '疫苗', '施打日期'], ['A100000000', '王測試', '流感疫苗', d(46296)], ['A100000000', '王測試', '新冠疫苗', d(46310)], ['B200000001', '陳?範', '流感疫苗', d(46297)], ['D200000003', '黃示範', '流感疫苗', d(46300)], ['F200000095', '李樣本', '流感疫苗', d(46301)], ['H100000007', '周外加', '流感疫苗', d(46301)]];
    less(2); L[1] = null; names.clear(); put(0, '範例_全院同仁名單.xlsx', R.write([{ name: '全院', rows: a }])); put(1, '範例_施打紀錄.xlsx', R.write([{ name: '施打', head: true, rows: b }])); window.touched?.();
    $('setup').scrollIntoView({ block: 'start' });
  });
})();
