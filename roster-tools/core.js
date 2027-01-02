/* 名冊比對的核心：讀 Excel／csv／txt、比對兩份名單、寫出結果。不碰畫面，瀏覽器和 Node 都能跑。
   編號一律當文字處理，開頭的 0 不會不見。拿不準的一律列出來給人確認，不自動當成同一個人。 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./libs.js')); else root.Roster = make(root.fflate); })(typeof self !== 'undefined' ? self : this, function (fflate) {
  'use strict';
  class Oops extends Error {}
  const pad = (n, w = 2) => String(n).padStart(w, '0');

  /* ───── 讀檔 ───── */
  // 格子：文字直接放字串；數字和日期放 { t: 畫面上的字, v: 原本的數值, k: n 數字／d 日期／r 民國日期／h 時間 }
  const T = c => c === undefined ? '' : typeof c === 'string' ? c : c.t;
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const unesc = s => s.includes('&') ? s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (a, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] || a) : s;
  const esc = s => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const attr = (s, n) => { const m = new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? unesc(m[1] ?? m[2]) : null; };
  const colNo = ref => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0); if (k < 65) break; n = n * 26 + (k & 31); } return n - 1; };
  const colName = n => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const inner = s => { let o = '', m; const rx = /<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g; s = s.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''); while ((m = rx.exec(s))) o += unesc(m[1] || ''); return o.replace(/_x000D_/gi, ''); };

  // 每種儲存格格式：補零的碼數，或是哪一種日期
  function styles(s) {
    const custom = {}, out = []; let m, rx = /<(?:\w+:)?numFmt\s([^>]*)>/g;
    while ((m = rx.exec(s))) custom[attr(m[1], 'numFmtId')] = attr(m[1], 'formatCode') || '';
    const xfs = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(s); rx = /<(?:\w+:)?xf\s([^>]*)>/g;
    if (xfs) while ((m = rx.exec(xfs[0]))) {
      const id = +attr(m[1], 'numFmtId'), code = custom[id];
      if (code === undefined) { out.push([27, 28, 29, 36, 50, 51, 54, 57, 58].includes(id) ? 'r' : id >= 14 && id <= 17 || [22, 30, 31].includes(id) ? 'd' : id >= 18 && id <= 21 || id >= 45 && id <= 47 || id >= 32 && id <= 35 || [52, 53, 55, 56].includes(id) ? 'h' : 0); continue; }
      const c = code.split(';')[0].replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, '');
      out.push(/^0{2,}$/.test(c) ? c.length : /General|[#0?]/i.test(c) && !/[yd]/i.test(c) ? 0 : /e/i.test(c) ? 'r' : /[yd]/i.test(c) ? 'd' : /[hs]/i.test(c) ? 'h' : 0);
    }
    return out;
  }
  const numText = v => { const n = +v; return Number.isFinite(n) && (Math.abs(n) < 1e21) ? String(Number.isInteger(n) ? BigInt(n) : +n.toPrecision(15)) : String(v); };
  function dateCell(v, k) {
    const ms = Math.round((v - 25569) * 86400) * 1000, d = new Date(ms), hm = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()), y = d.getUTCFullYear();
    if (k === 'h' && v < 1) return { t: hm, v, k: 'h' };
    const time = Math.abs(v % 1) > 1e-6;
    return { t: (k === 'r' && y > 1911 ? y - 1911 : y) + '/' + pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate()) + (time ? ' ' + hm : ''), v, k: (k === 'r' ? 'r' : 'd') + (time ? 't' : '') };
  }
  function readXlsx(bytes) {
    let zip; try { zip = fflate.unzipSync(bytes, { filter: f => /^xl\/(workbook|styles|sharedStrings|_rels\/workbook|worksheets\/[^/]+$)/i.test(f.name) }); } catch { throw new Oops('這個檔案可能損壞了，打不開。'); }
    const part = n => { const k = zip[n] ? n : Object.keys(zip).find(x => x.toLowerCase() === n.toLowerCase()); return k ? new TextDecoder().decode(zip[k]) : ''; };
    const wb = part('xl/workbook.xml'); if (!wb) throw new Oops('這不是 Excel 的 .xlsx 檔。');
    const rels = {}, shared = [], shift = /date1904\s*=\s*"(1|true)"/.test(wb) ? 1462 : 0, style = styles(part('xl/styles.xml')); let m, rx = /<Relationship\s([^>]*)>/g;
    const rel = part('xl/_rels/workbook.xml.rels'); while ((m = rx.exec(rel))) rels[attr(m[1], 'Id')] = attr(m[1], 'Target').replace(/^\/?(xl\/)?/, 'xl/');
    const ss = part('xl/sharedStrings.xml'); rx = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g; while ((m = rx.exec(ss))) shared.push(inner(m[1] || ''));
    const sheets = []; rx = /<(?:\w+:)?sheet\s([^>]*)>/g;
    while ((m = rx.exec(wb))) {
      const p = rels[attr(m[1], 'r:id')], s = p && /worksheets\//i.test(p) ? part(p) : ''; if (!s) continue;
      const rows = [], rr = /<((?:\w+:)?)row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1row>)/g; let r, no = 0, hid = 0;
      while ((r = rr.exec(s))) {
        no = +(attr(r[2], 'r') || no + 1); if (!r[3]) continue;
        const cells = [], rc = /<((?:\w+:)?)c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g; let k, c = -1, any = false;
        while ((k = rc.exec(r[3]))) {
          const ref = attr(k[2], 'r'); c = ref ? colNo(ref) : c + 1; if (k[3] === undefined) continue;
          const t = attr(k[2], 't') || 'n', v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(k[3]), raw = v ? unesc(v[1]) : '';
          let x = '';
          if (t === 's') x = shared[+raw] || ''; else if (t === 'inlineStr') x = inner(k[3]); else if (t === 'str') x = raw; else if (t === 'b') x = raw === '1' ? 'TRUE' : 'FALSE'; else if (t === 'e') x = raw;
          else if (raw !== '') { const f = style[+attr(k[2], 's') || 0], n = +raw; x = typeof f === 'string' && n >= 0 && n < 2958466 ? dateCell(n + (f === 'h' && n < 1 ? 0 : shift), f) : f && Number.isInteger(n) && n >= 0 ? pad(numText(raw), f) : { t: numText(raw), v: n, k: 'n' }; }
          if (T(x).trim()) { cells[c] = x; any = true; }
        }
        if (any) { rows.push({ no, cells }); if (/\shidden\s*=\s*"(1|true)"/.test(r[2])) hid++; }
      }
      // 直向合併的格子（例如同一個單位合併成一格），往下補滿
      const at = new Map(rows.map(x => [x.no, x])), mg = /<(?:\w+:)?mergeCell\s[^>]*?ref\s*=\s*"([A-Z]+)(\d+):([A-Z]+)(\d+)"/g; let g;
      while ((g = mg.exec(s))) if (g[1] === g[3]) { const c = colNo(g[1]), x = at.get(+g[2])?.cells[c]; if (x !== undefined) for (let i = +g[2] + 1; i <= +g[4]; i++) { const y = at.get(i); if (y && y.cells[c] === undefined) y.cells[c] = x; } }
      sheets.push({ name: attr(m[1], 'name'), hidden: /state\s*=\s*"(hidden|veryHidden)"/.test(m[1]), rows, hid });
    }
    return sheets;
  }
  function decode(u) {
    if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u);
    if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch {}
    // 台灣的 Big5 沒有 81–A0、FA–FE 開頭的字，那是各單位自己的造字。瀏覽器會當成香港的字，變成看起來正常的錯字，所以先標成亂碼。
    const b = u.slice(); for (let i = 0; i < b.length; i++) if (b[i] > 0x80) { const two = b[i + 1] >= 0x40 && b[i + 1] !== 0x7f && b[i + 1] !== 0xff; if (two && (b[i] <= 0xa0 || b[i] >= 0xfa)) b[i] = b[i + 1] = 0x1a; if (two) i++; }
    const big = new TextDecoder('big5').decode(b).replace(/\x1a\x1a/g, '\ufffd'), utf = new TextDecoder('utf-8').decode(u), bad = x => x.split('\ufffd').length;
    return bad(utf) < bad(big) ? utf : big; // UTF-8 檔裡只壞了幾個字時，不要整份當成 Big5
  }
  const entity = s => s.replace(/&#(?:x([0-9a-f]{2,6})|(\d{2,7}));/gi, (m, h, d) => { const n = h ? parseInt(h, 16) : +d; return n > 31 && n < 0x110000 && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : m; }); // 有些系統把難字匯成 &#31103; 這種寫法
  function readText(bytes) {
    const s = decode(bytes), line = s.slice(0, 20000).split(/\r?\n/).filter(x => x.trim()).slice(0, 20), count = d => line.reduce((n, x) => n + x.split(d).length - 1, 0);
    const sep = ['\t', ',', ';', '|'].reduce((a, b) => count(b) > count(a) ? b : a), rows = [];
    let cells = [], cur = '', q = false, quoted = false, no = 1, at = 1;
    const cell = () => { let x = cur; const m = /^="(.*)"$/.exec(x); if (m) x = m[1]; if (x.trim()) cells[cells.n || 0] = x; cells.n = (cells.n || 0) + 1; cur = ''; quoted = false; };
    const row = () => { cell(); if (cells.length) { delete cells.n; rows.push({ no: at, cells }); } cells = []; at = no; };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c !== '"') { if (c === '\n') no++; cur += c; } else if (s[i + 1] === '"') { cur += c; i++; } else q = false; }
      else if (c === '"' && !cur && !quoted) q = quoted = true;
      else if (c === sep) cell();
      else if (c === '\n') { no++; row(); }
      else if (c !== '\r') cur += c;
    }
    if (cur || cells.n) row();
    return [{ name: '', hidden: false, rows, hid: 0 }];
  }
  function read(bytes, name) {
    if (!bytes.length) throw new Oops('這是空的檔案。');
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Oops('這是舊版的 .xls，或是設了開啟密碼。請先在 Excel 另存成沒有密碼的 .xlsx。');
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (!zip && /\.(xlsx|xlsm|xls|xlsb|ods|docx?|pdf|jpe?g|png|heic)$/i.test(name) || zip && !/\.(xlsx|xlsm|csv|txt)$/i.test(name)) throw new Oops('還讀不了這種檔案。請先在 Excel 另存成 .xlsx 或 csv。');
    const sheets = (zip ? readXlsx(bytes) : readText(bytes)).filter(s => s.rows.length);
    if (!sheets.length) throw new Oops('檔案裡沒有資料。');
    for (const s of sheets) for (const r of s.rows) r.cells.forEach((x, i) => { if (typeof x === 'string' && x.includes('&#')) r.cells[i] = entity(x); });
    return sheets;
  }

  /* ───── 看懂欄位 ───── */
  // 全形轉半形、英文轉大寫、拿掉所有空白和看不見的字
  const norm = s => s.normalize('NFKC').replace(/[\s\u200b-\u200f\u2060\ufeff\u00ad]+/g, '').toUpperCase();
  const KIND = [['staff', /員(工)?(編|代)|工號|職(工)?編|職號|人員(編號|代號)|STAFFID|EMP/], ['chart', /病歷/], ['idno', /身[分份]證|證號|居留/], ['id', /學號|卡號|帳號|會員|編號|代號|^ID$|^NO\.?$/]];
  const kindOf = h => (KIND.find(k => k[1].test(norm(h))) || [''])[0], isName = h => /姓名|名字|^(人員|員工|同仁|病患|病人|學員)(名稱)?$|^NAME$/.test(norm(h)) && !/單位|部門|課程|醫師|講師|講者|主管|承辦|填表|聯絡|緊急/.test(norm(h));
  function headRow(rows) { // 傳回標題在第幾筆（從 0 起），沒有標題傳回 -1
    const top = rows.slice(0, 20).map(r => r.cells.map(T).filter(x => x.trim())), known = x => x.length < 14 && (isName(x) || !!kindOf(x));
    const i = top.findIndex(t => t.length > 1 && (t.filter(known).length > 1 || t.some(x => known(x) && isName(x))));
    return i >= 0 ? i : top.findIndex((t, k) => t.length === 1 && t[0].length < 7 && known(t[0]) && top[k + 1]?.length === 1);
  }
  function columns(rows, head) {
    let n = 0; for (const r of rows) if (r.cells.length > n) n = r.cells.length;
    const seen = {}, body = rows.slice(head + 1), out = [];
    for (let c = 0; c < n; c++) {
      const ex = body.find(r => r.cells[c] !== undefined), h = head >= 0 ? T(rows[head].cells[c]).replace(/\s+/g, ' ').trim() : ''; if (!ex && !h) continue;
      seen[h] = (seen[h] || 0) + 1;
      out.push({ c, h: h ? seen[h] > 1 ? `${h}（${colName(c)} 欄）` : h : colName(c) + ' 欄', raw: h, ex: ex ? T(ex.cells[c]).trim() : '' });
    }
    return out;
  }
  const serial = (body, c) => { let ok = 0, n = 0; for (const r of body.slice(0, 50)) { const v = +T(r.cells[c]); if (!r.cells[c]) continue; n++; if (v === n || v === n - 1) ok++; } return n > 1 && ok >= n * .9; };
  function guess(rows, head, cols) { // 猜哪一欄是編號、哪一欄是姓名；猜不出來就是 -1
    const body = rows.slice(head + 1); let id = -1, kind = '', name = cols.find(x => x.raw && isName(x.raw))?.c ?? -1;
    for (const [k] of KIND) { const x = cols.find(x => x.raw && kindOf(x.raw) === k && !(k === 'id' && serial(body, x.c))); if (x) { id = x.c; kind = k; break; } }
    if (head < 0 || name < 0 && id < 0) { // 沒有標題就看內容
      const some = body.slice(0, 200), rate = (c, rx) => { const v = some.map(r => T(r.cells[c]).trim()).filter(Boolean); return v.length ? v.filter(x => rx.test(x)).length / v.length : 0; };
      if (name < 0) name = cols.find(x => x.c !== id && rate(x.c, /^[\u3400-\u9fff\uf900-\ufaff]\s*[\u3400-\u9fff\uf900-\ufaff]{1,3}\s*$/u) > .7)?.c ?? -1;
      if (id < 0) id = cols.find(x => x.c !== name && rate(x.c, /^[A-Za-z]{0,2}\d{4,10}$/) > .8 && !serial(body, x.c))?.c ?? -1;
    }
    return { id, name, kind };
  }

  /* ───── 比對 ───── */
  const ALIKE = '祿禄|臺台|峯峰|裏裡|爲為|衞衛|啓啟|羣群|着著|敍敘|煙菸|温溫|眞真|黄黃|吴呉吳|勲勳|鈎鉤|綉繡|强強|晋晉|彦彥|顔顏|産產|満滿|静靜|净淨|青靑|瑶瑤|遥遙|揺搖|鋭銳|悦悅|税稅|説說|脱脫|虚虛|郎郞|朗朖|凉涼|恒恆|姉姊|秘祕|寳寶宝|竜龍|戸户戶|册冊|别別|毎每|教敎|栢柏|碁棋|寧甯寗|线線綫|鉄鐵鐡|麪麵|哲喆|坤堃|竪豎|杰傑|于於|游遊|周週|鐘鍾|范範|余餘|升昇陞|布佈|佑祐|徳德|恵惠|栄榮|鳯鳳|綠緑|録錄|尙尚|吉𠮷|高髙|崎﨑|濱濵浜|榆楡|珮佩|歡懽|韵韻|俊儁|糸絲|志誌|俞兪|晃晄|晶皛|昭炤|珍珎|淵渊|壽寿|關関|廣広|國国|學学|萬万|劉刘|陳陈|張张|許许|鄭郑|謝谢|蔣蒋|賴赖|蕭萧肖|葉叶|蘇苏|呂吕|楊杨|趙赵|馮冯|鄧邓|盧卢|羅罗|簡简|鍾钟|莊庄|嚴严|齊齐|麗丽|華华|傑杰|偉伟|軍军|鳳凤|蘭兰|雲云';
  const fold = new Map(); for (const g of ALIKE.split('|')) { const a = [...g], to = fold.get(a.find(x => fold.has(x))) || a[a.length - 1]; for (const x of a) fold.set(x, to); }
  const HAN = /\p{Script=Han}/u;
  // 轉檔壞掉的字：問號、方框、自造字、半個字。姓名裡有這些，就用其他看得懂的字去找。
  const BAD = /[?\ufffd□■〓\ue000-\uf8ff\p{Cs}]/u, BADS = new RegExp(BAD.source + '+', 'gu'), broken = n => BAD.test(n) && !/[A-Z]{3}/.test(n);
  const memo = (f, m = new Map()) => l => { let x = m.get(l); if (x === undefined) { if (m.size > 9999) m.clear(); m.set(l, x = f(l)); } return x; };
  const wild = memo(l => new RegExp('^' + l.replace(/[.*+^${}()|[\]\\]/g, '\\$&').replace(BADS, x => `.{1,${x.length}}`) + '$', 'u'));
  const clear = l => [...l].filter(c => !BAD.test(c)).length, maybe = (x, y) => broken(x) && (!clear(x) || wild(x).test(y)) || broken(y) && (!clear(y) || wild(y).test(x));
  // 寬鬆的姓名：異體字算一樣，拿掉括號和後面多出來的數字、符號。只用來找「可能是同一人」，不直接當成一樣。
  const loose = n => { let s = n; if (HAN.test(n) || BAD.test(n)) { const t = [...n.replace(/[((【\[][^))】\]]*[))】\]]/g, '')].filter(c => HAN.test(c) || BAD.test(c)); if (t.length > 1) s = t.join(''); } return [...s].map(c => fold.get(c) || c).join(''); };

  function people(list, tag) { // 一列一列整理成「人」：同一個編號算一個人；沒有編號的，姓名一樣算一個人
    const map = new Map(), blank = [];
    for (const r of list.rows) {
      const id = list.id < 0 ? '' : T(r.cells[list.id]).trim(), name = list.name < 0 ? '' : T(r.cells[list.name]).trim(), i = norm(id), n = norm(name);
      if (!i && !n) { blank.push(r); continue; }
      const key = tag + (i ? 'i' + i : 'n' + n + (list.split || broken(n) ? '\u0001' + (broken(n) ? r.no + '\u0001' : '') + r.cells.map(T).map(norm).join('\u0001') : ''));
      let p = map.get(key); if (!p) map.set(key, p = { key, id, i, name, n, l: loose(n), all: new Set(), rows: [] });
      p.rows.push(r); if (n) { p.all.add(loose(n)); if (!p.n) Object.assign(p, { name, n, l: loose(n) }); }
    }
    return { all: [...map.values()], blank };
  }
  const index = (list, f) => { const m = new Map(); for (const x of list) { const k = f(x); if (!k) continue; const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); } return m; };
  const zero = i => i.replace(/^0+(?=.)/, '');
  const WHY = { same: '有同名的人', zero: '編號只差開頭的 0', names: '編號一樣，姓名不一樣', ids: '姓名一樣，編號對不上', like: '姓名很像，寫法不同', bad: '姓名有亂碼，其他字一樣' };

  function dupes(list, P, which) { // 同一份名單裡的重複
    const out = [], plain = list.id < 0;
    for (const p of P) if (p.rows.length > 1) out.push({ which, why: p.i ? p.all.size > 1 ? '編號重複，姓名不一樣' : '編號重複' : '姓名重複', rows: p.rows });
    if (list.split || !plain) for (const g of index(P, p => p.n).values()) if (g.length > 1) out.push({ which, why: broken(g[0].n) ? '姓名有亂碼，不一定是同一人' : plain ? '姓名重複，其他欄不一樣' : '同名，編號不一樣', rows: g.flatMap(p => p.rows), twin: !plain });
    return out;
  }
  // a、b：{ rows, id, name }，id 和 name 是欄的位置，-1 表示沒有。b 可以是 null（只找重複）。
  function compare(a, b) {
    a = { ...a, split: a.id < 0 }; const A = people(a, 'a'), res = { mode: b && a.id >= 0 && b.id >= 0 ? 'id' : 'name', P: A.all, Q: [], blankA: A.blank, blankB: [], ask: [], hit: new Map(), dup: dupes(a, A.all, 1) };
    if (!b) return res;
    const B = people(b, 'b'), P = A.all, Q = B.all, taken = new Set(); res.Q = Q; res.blankB = B.blank; res.dup.push(...dupes(b, Q, 2));
    // 剩下的人裡，只要有一邊的姓名是亂碼，就用第一個字或最後一個字找出可能的人
    const torn = (ps, qs) => {
      const ends = l => { const a = [...l]; return [!BAD.test(a[0]) && '^' + a[0], !BAD.test(a[a.length - 1]) && '$' + a[a.length - 1]].filter(Boolean); }, put = (m, k, x) => { const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); };
      const all = new Map(), bad = new Map(); for (const q of qs) if (q.l && clear(q.l)) for (const k of ends(q.l)) { put(all, k, q); if (broken(q.n)) put(bad, k, q); }
      for (const p of ps) if (p.l && clear(p.l)) { const to = new Set(ends(p.l).flatMap(k => (broken(p.n) ? all : bad).get(k) || []).filter(q => maybe(p.l, q.l))); if (to.size) asked(p, 'bad', [...to]); }
    };
    const hit = (p, q, how) => { res.hit.set(p, { q, how }); taken.add(q); }, left = [], asked = (p, why, to) => res.ask.push({ p, why, to });
    if (res.mode === 'id') {
      const qi = index(Q, q => q.i);
      for (const p of P) { const q = p.i && qi.get(p.i)?.[0]; if (!q) left.push(p); else if (!p.n || !q.n || [...p.all].some(n => q.all.has(n))) hit(p, q, ''); else if ([...p.all].some(x => [...q.all].some(y => maybe(x, y)))) hit(p, q, 'bad'); else { taken.add(q); asked(p, 'names', [q]); } }
      const free = Q.filter(q => !taken.has(q)), qz = index(free, q => q.i && zero(q.i)), ql = index(free, q => q.l), pz = index(left, p => p.i && zero(p.i)), rest = [], near = new Set(), last = [];
      for (const p of left) { const z = p.i && qz.get(zero(p.i)); if (!z) rest.push(p); else if (z.length === 1 && pz.get(zero(p.i)).length === 1 && p.n && z[0].all.has(p.l)) hit(p, z[0], 'zero'); else { z.forEach(q => taken.add(q)); asked(p, 'zero', z); } }
      for (const p of rest) { const l = p.l && ql.get(p.l)?.filter(q => !taken.has(q)); if (l?.length) { l.forEach(q => near.add(q)); asked(p, 'ids', l); } else last.push(p); }
      torn(last, Q.filter(q => !taken.has(q) && !near.has(q)));
    } else {
      const qn = index(Q, q => q.n), pn = index(P, p => p.n);
      for (const p of P) { const l = p.n && qn.get(p.n); if (!l || broken(p.n)) left.push(p); else if (l.length === 1 && pn.get(p.n).length === 1) hit(p, l[0], ''); else { l.forEach(q => taken.add(q)); asked(p, 'same', l); } }
      const ql = index(Q.filter(q => !taken.has(q)), q => q.l), near = new Set(), last = [];
      for (const p of left) { const l = !broken(p.n) && p.l && ql.get(p.l); if (l) { l.forEach(q => near.add(q)); asked(p, 'like', l); } else last.push(p); }
      torn(last, Q.filter(q => !taken.has(q) && !near.has(q)));
    }
    return res;
  }
  // 套用使用者的確認：said 的內容是 人 → 第二份的人，或 null（都不是）
  function settle(res, said) {
    const hit = new Map(res.hit), ask = [], busy = new Set();
    for (const x of res.ask) { if (!said.has(x.p)) { ask.push(x); x.to.forEach(q => busy.add(q)); } else if (said.get(x.p)) hit.set(x.p, { q: said.get(x.p), how: 'said' }); }
    const wait = new Set(ask.map(x => x.p)), got = new Set([...hit.values()].map(x => x.q));
    return { hit, ask, wait, miss: res.P.filter(p => !hit.has(p) && !wait.has(p)), only: res.Q.filter(q => !got.has(q) && !busy.has(q)) };
  }

  /* ───── 寫 Excel ───── */
  const wide = s => { let n = 0; for (const c of s) n += c.charCodeAt(0) > 255 ? 2 : 1; return n; };
  function write(sheets) { // [{ name, rows: [[格子…]], head: 有沒有標題列 }]
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', X = 'http://schemas.openxmlformats.org/', u8 = s => new TextEncoder().encode(s), files = {}, S = { n: 2, d: 3, dt: 4, r: 5, rt: 6, h: 7 };
    files['[Content_Types].xml'] = u8(H + `<Types xmlns="${X}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
    files['_rels/.rels'] = u8(H + `<Relationships xmlns="${X}package/2006/relationships"><Relationship Id="rId1" Type="${X}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    files['xl/workbook.xml'] = u8(H + `<workbook xmlns="${X}spreadsheetml/2006/main" xmlns:r="${X}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
    files['xl/_rels/workbook.xml.rels'] = u8(H + `<Relationships xmlns="${X}package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${X}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId999" Type="${X}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
    const font = '<name val="Microsoft JhengHei"/><family val="2"/>', xf = (f, b = 0) => `<xf numFmtId="${f}" fontId="${b}" fillId="${b ? 2 : 0}" borderId="0" xfId="0" applyNumberFormat="1"${b ? ' applyFont="1" applyFill="1"' : ''}/>`;
    files['xl/styles.xml'] = u8(H + `<styleSheet xmlns="${X}spreadsheetml/2006/main"><numFmts count="5"><numFmt numFmtId="170" formatCode="yyyy/mm/dd"/><numFmt numFmtId="171" formatCode="yyyy/mm/dd\\ hh:mm"/><numFmt numFmtId="172" formatCode="[$-404]e/mm/dd"/><numFmt numFmtId="173" formatCode="[$-404]e/mm/dd\\ hh:mm"/><numFmt numFmtId="174" formatCode="hh:mm"/></numFmts><fonts count="2"><font><sz val="12"/>${font}</font><font><b/><sz val="12"/>${font}</font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF8ECF3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">${xf(49)}${xf(49, 1)}${xf(0)}${xf(170)}${xf(171)}${xf(172)}${xf(173)}${xf(174)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
    sheets.forEach((s, i) => {
      const w = [], n = Math.max(1, ...s.rows.slice(0, 1).map(r => r.length)); s.rows.slice(0, 300).forEach(r => r.forEach((c, x) => { w[x] = Math.max(w[x] || 0, Math.min(44, wide(T(c)) + 3)); }));
      for (let x = 0; x < w.length; x++) w[x] = Math.max(9, w[x] || 0);
      const body = s.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => { const at = colName(x) + (y + 1), t = T(c); return t === '' ? '' : typeof c === 'object' && S[c.k] ? `<c r="${at}" s="${S[c.k]}"><v>${c.v}</v></c>` : `<c r="${at}" s="${s.head && !y ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(t.slice(0, 32767))}</t></is></c>`; }).join('')}</row>`);
      files[`xl/worksheets/sheet${i + 1}.xml`] = u8(H + `<worksheet xmlns="${X}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${i ? '' : ' tabSelected="1"'}>${s.head ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>${w.length ? `<cols>${w.map((v, x) => `<col min="${x + 1}" max="${x + 1}" width="${v}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${body.join('')}</sheetData>${s.head && s.rows.length > 1 ? `<autoFilter ref="A1:${colName(n - 1)}${s.rows.length}"/>` : ''}</worksheet>`);
    });
    return fflate.zipSync(files, { level: 6 });
  }
  const line = (r, cols) => cols.map(x => { const c = r.cells[x.c]; return c === undefined ? '' : x.text ? T(c) : c; });
  const merged = (rows, cols) => rows.length === 1 ? line(rows[0], cols) : cols.map(x => { const u = new Map(); for (const r of rows) { const c = r.cells[x.c]; if (T(c).trim()) u.set(T(c).trim(), c); } return u.size === 1 && !x.text ? [...u.values()][0] : [...u.keys()].join('、'); });
  // A、B：{ cols, id, name, file, sheet, rows }；編號和姓名欄一律存成文字
  function report(res, now, A, B) {
    const ca = A.cols.map(x => ({ ...x, text: x.c === A.id || x.c === A.name })), cb = B ? B.cols.map(x => ({ ...x, text: x.c === B.id || x.c === B.name })) : [], ha = ca.map(x => x.h), hb = cb.map(x => '第二份：' + x.h), out = [];
    const dup = which => { const c = which === 1 ? ca : cb, g = res.dup.filter(d => d.which === which); let k = 0; if (g.length) out.push({ name: B ? `第${which === 1 ? '一' : '二'}份重複` : '資料重複', head: true, rows: [['組別', '原因', '原檔第幾列', ...c.map(x => x.h)], ...g.flatMap(d => { k++; return d.rows.map(r => [String(k), d.why, String(r.no), ...line(r, c)]); })] }); };
    if (B) {
      const of = new Map(); for (const p of res.P) for (const r of p.rows) of.set(r, p); const why = new Map(now.ask.map(x => [x.p, x.why]));
      const HOW = { zero: '編號只差開頭的 0，姓名一樣', said: '你確認是同一人', bad: '編號一樣，姓名有亂碼' };
      out.push({ name: '比對總表', head: true, rows: [['比對結果', '比對說明', ...ha, ...hb], ...A.rows.map(r => { const p = of.get(r), h = p && now.hit.get(p); return [!p ? '沒有比對' : h ? '兩份都有' : now.wait.has(p) ? '要確認' : '第二份沒有', !p ? '沒有編號也沒有姓名' : h ? HOW[h.how] || '' : WHY[why.get(p)] || '', ...line(r, ca), ...(h ? merged(h.q.rows, cb) : [])]; })] });
      out.push({ name: '第二份沒有', head: true, rows: [ha, ...now.miss.map(p => line(p.rows[0], ca))] });
      out.push({ name: '只有第二份有', head: true, rows: [cb.map(x => x.h), ...now.only.map(q => merged(q.rows, cb))] });
      if (now.ask.length) out.push({ name: '要確認', head: true, rows: [['原因', ...ha, ...hb], ...now.ask.flatMap(x => x.to.map(q => [WHY[x.why], ...line(x.p.rows[0], ca), ...merged(q.rows, cb)]))] });
    }
    dup(1); if (B) dup(2);
    const src = L => L.file + (L.sheet ? `（工作表：${L.sheet}）` : ''), h = (L, c) => c < 0 ? '沒有選' : L.cols.find(x => x.c === c)?.h || '', n = v => ({ t: String(v), v, k: 'n' });
    const note = [['第一份名單', src(A)], ['編號欄', h(A, A.id)], ['姓名欄', h(A, A.name)]];
    if (B) note.push(['第二份名單', src(B)], ['編號欄', h(B, B.id)], ['姓名欄', h(B, B.name)], ...(B.only ? [['第二份只算', B.only]] : []), ['比對方式', res.mode === 'id' ? '用編號比對，姓名用來核對' : '用姓名比對'], [], ['第一份人數', n(res.P.length)], ['兩份都有', n(now.hit.size)], ['第二份沒有', n(now.miss.length)], ['要確認', n(now.ask.length)], ['只有第二份有', n(now.only.length)]);
    note.push(['重複的組數', n(res.dup.filter(d => !d.twin).length)], ['同名但編號不一樣的組數', n(res.dup.filter(d => d.twin).length)], [], ['提醒', '同一個編號出現很多列，只算一個人。結果請再核對過才使用。']);
    out.push({ name: '說明', rows: note });
    return write(out);
  }
  return { read, headRow, columns, guess, compare, settle, report, write, norm, loose, broken, T, WHY, Oops, colName };
});
