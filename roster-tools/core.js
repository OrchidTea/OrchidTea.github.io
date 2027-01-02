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
  const kindOf = h => (KIND.find(k => k[1].test(norm(h)) && !(k[0] === 'id' && /疫苗|批|課程|單位|院所|機構|部門|科別|項目/.test(norm(h)))) || [''])[0], isName = h => /姓名|名字|^(人員|員工|同仁|病患|病人|學員)(名稱)?$|^NAME$/.test(norm(h)) && !/單位|部門|課程|醫師|講師|講者|主管|承辦|填表|聯絡|緊急/.test(norm(h));
  const IDNO = /^[A-Z][A-D1289]\d{8}$/, AREA = 'ABCDEFGHJKLMNPQRSTUVXYWZIO'; // 身分證字號、居留證號，最後一碼是檢查碼
  const valid = i => { if (!IDNO.test(i)) return false; const a = AREA.indexOf(i[0]) + 10, b = i[1] > '9' ? (AREA.indexOf(i[1]) + 10) % 10 : +i[1], d = [b, ...[...i.slice(2)].map(Number)]; return (Math.floor(a / 10) + a % 10 * 9 + d.reduce((t, x, k) => t + x * (k < 8 ? 8 - k : 1), 0)) % 10 === 0; };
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
  const NO = /^(序號|項次|NO\.?|#)?$/;
  const serial = (body, c) => { let ok = 0, n = 0; for (const r of body.slice(0, 50)) { const v = +T(r.cells[c]); if (!r.cells[c]) continue; n++; if (v === n || v === n - 1) ok++; } return n > 1 && ok >= n * .9; };
  function guess(rows, head, cols) { // 猜哪一欄是編號、哪一欄是姓名；猜不出來就是 -1
    const body = rows.slice(head + 1), ids = {}; let id = -1, kind = '', name = cols.find(x => x.raw && isName(x.raw))?.c ?? -1;
    for (const x of cols) { // 標題寫「ID」、內容卻是身分證字號的，看內容
      const v = body.slice(0, 200).map(r => norm(T(r.cells[x.c]))).filter(Boolean), k = v.length && v.filter(t => IDNO.test(t)).length > v.length * .6 ? 'idno' : x.raw ? kindOf(x.raw) : '';
      if (k && ids[k] === undefined && !(k === 'id' && serial(body, x.c))) ids[k] = x.c;
    }
    for (const [k] of KIND) if (ids[k] !== undefined) { id = ids[k]; kind = k; break; }
    if (head < 0 || name < 0 && id < 0) { // 沒有標題就看內容
      const some = body.slice(0, 200), rate = (c, rx) => { const v = some.map(r => T(r.cells[c]).trim()).filter(Boolean); return v.length ? v.filter(x => rx.test(x)).length / v.length : 0; };
      if (name < 0) name = cols.find(x => x.c !== id && rate(x.c, /^[\u3400-\u9fff\uf900-\ufaff]\s*[\u3400-\u9fff\uf900-\ufaff]{1,3}\s*$/u) > .7)?.c ?? -1;
      if (id < 0) id = cols.find(x => x.c !== name && rate(x.c, /^[A-Za-z]{0,2}\d{4,10}$/) > .8 && !serial(body, x.c))?.c ?? -1;
    }
    return { id, name, kind, ids };
  }
  const common = (a, b) => KIND.map(k => k[0]).find(k => a.ids[k] !== undefined && b.ids[k] !== undefined); // 兩份都有的同一種編號
  // 第二份裡有哪些欄適合帶回第一份：編號、姓名、流水號，還有第一份已經有的欄都先不帶
  function carry(rows, head, cols, l, a) {
    const body = rows.slice(head + 1), no = new Set([l.id, l.name]), has = new Set((a?.cols || []).map(x => norm(x.raw)).filter(Boolean));
    return cols.filter(x => !no.has(x.c) && !has.has(norm(x.raw)) && !(NO.test(norm(x.raw)) && serial(body, x.c))).map(x => x.c);
  }
  // 日期：Excel 日期、115/10/01、1151001、2026-10-01、20261001、115年10月1日 都看得懂，傳回可以比先後的數字
  function day(c) {
    if (c && typeof c === 'object' && /^(d|dt|r|rt)$/.test(c.k)) return c.v;
    const t = norm(T(c)).replace(/^民國/, ''), m = /^(\d{2,4})[\/.年-](\d{1,2})[\/.月-](\d{1,2})(?!\d)/.exec(t) || /^(\d{3}|\d{4})(\d{2})(\d{2})(?:\d{4}|\d{6})?$/.exec(t); if (!m) return NaN;
    const y = +m[1] < 1000 ? +m[1] + 1911 : +m[1], d = new Date(Date.UTC(y, m[2] - 1, +m[3])); return y > 1900 && y < 2200 && d.getUTCMonth() === m[2] - 1 ? d / 864e5 + 25569 : NaN;
  }
  function dateCol(rows, head, cols) { // 哪一欄是施打、簽到這一類的日期
    const body = rows.slice(head + 1, head + 201), ok = cols.filter(x => !/生日|出生/.test(x.raw) && (v => v.length && v.filter(c => day(c) > 0).length > v.length * .7)(body.map(r => r.cells[x.c]).filter(c => T(c).trim())));
    return (ok.find(x => /施打|接種|簽到|上課|完成|就診/.test(x.raw)) || ok.find(x => /日期|時間|日$/.test(x.raw)) || ok[0])?.c ?? -1;
  }

  // 要分成不同欄的是哪一欄，例如「疫苗」。least 是最少要有幾種內容
  const kinds = (body, c) => { const m = new Map(); for (const r of body) { const t = T(r.cells[c]).trim(), k = norm(t); if (k && !m.has(k)) m.set(k, t); if (m.size > 12) break; } return [...m.values()]; };
  const splits = (body, cols, l) => cols.filter(x => x.c !== l.id && x.c !== l.name && x.c !== l.date).map(x => ({ c: x.c, h: x.h, v: kinds(body, x.c) })).filter(x => x.v.length && x.v.length < 13);
  const splitCol = (list, least) => { const ok = list.filter(x => x.v.length >= least && !/批|日期|時間|單位|院所|機構|劑次|第.劑|地點|人員|醫師|備註/.test(x.h)); return (ok.find(x => /疫苗|苗別/.test(x.h)) || ok.find(x => /課程|項目|品項|種類|類別/.test(x.h)))?.c ?? -1; };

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
    const skip = new Set((list.cols || []).filter(x => x.raw && NO.test(norm(x.raw))).map(x => x.c)); // 流水號不同不算內容不同
    for (const p of P) if (p.rows.length > 1) { const nm = [...p.all], odd = p.i && nm.some((x, k) => nm.slice(k + 1).some(y => !maybe(x, y))), more = which === 2 && p.i && !odd && new Set(p.rows.map(r => r.cells.filter((_, c) => !skip.has(c)).map(T).map(norm).join('\u0001'))).size > 1; out.push({ which, why: more ? '同一人有很多筆' : odd ? '編號重複，姓名不一樣' : p.i ? '編號重複' : '姓名重複', rows: p.rows, more }); }
    if (list.split || !plain) for (const g of index(P, p => p.n).values()) if (g.length > 1) out.push({ which, why: broken(g[0].n) ? '姓名有亂碼，不一定是同一人' : plain ? '姓名重複，其他欄不一樣' : '同名，編號不一樣', rows: g.flatMap(p => p.rows), twin: !plain });
    return out;
  }
  // 把一份或很多份紀錄疊成一份：第 0 格是編號、第 1 格是姓名、第 2 格是哪一份，後面是各份的欄位，同樣標題的放同一欄。
  // lists：[{ cols, rows, id, name, kind, date, take, split, label, no }]；split 是要分成不同欄的那一欄，-1 表示不分
  function stack(A, lists) {
    const many = lists.length > 1, flat = A.id < 0 || lists.every(l => l.id < 0), cols = many ? [{ c: 2, h: '哪一份', raw: '' }] : [], at = new Map(), groups = new Map(), rows = []; let n = 3;
    const to = lists.map(l => { const mine = new Set(); return new Map(l.cols.map(x => {
      const id = x.c === l.id, name = x.c === l.name, k = id ? '\u0001' + l.kind : name ? '\u0002' : norm(x.h); let y = at.get(k);
      if (!y || mine.has(y)) { y = { ...x, c: n++, text: id || name }; if (!at.has(k)) at.set(k, y); cols.push(y); } mine.add(y); return [x.c, y.c];
    })); });
    // 每一份的編號都換成完整名單用的那一種：編號種類不同就查完整名單，只差開頭的 0 又同名就算一樣，沒有編號就用姓名查
    const aid = r => T(r.cells[A.id]).trim(), an = r => A.name < 0 ? '' : loose(norm(T(r.cells[A.name])));
    const book = (c, strip) => { const m = new Map(); for (const r of A.rows) { const i = norm(T(r.cells[c])), k = strip ? zero(i) : i; if (!i || !aid(r)) continue; const x = m.get(k) || m.set(k, new Map()).get(k); x.set(norm(aid(r)), r); } return m; }, only = x => x && x.size === 1 ? [...x.values()][0] : null;
    lists.forEach((l, s) => {
      const c = flat || l.id < 0 ? -1 : l.kind && A.kind && l.kind !== A.kind && A.ids?.[l.kind] !== undefined ? A.ids[l.kind] : A.id, full = c >= 0 && book(c), short = c >= 0 && book(c, true), byName = !flat && l.id < 0 && l.name >= 0 && A.name >= 0 && book(A.name);
      for (const r of l.rows) {
        const name = l.name < 0 ? '' : T(r.cells[l.name]).trim(), N = norm(name); let id = l.id < 0 ? '' : T(r.cells[l.id]).trim(), z = false; const i = norm(id);
        if (c >= 0 && i) { const x = only(full.get(i)); if (x) id = aid(x); else if (!full.has(i)) { const y = only(short.get(zero(i))); if (y && N && an(y) === loose(N)) { id = aid(y); z = true; } } }
        else if (byName && N && !broken(N)) { const x = only(byName.get(N)); if (x) id = aid(x); }
        const cells = Array(n).fill(''); cells[0] = id; cells[1] = name; cells[2] = l.label; for (const [f, t] of to[s]) if (r.cells[f] !== undefined) cells[t] = r.cells[f];
        const g = l.split >= 0 ? T(r.cells[l.split]).trim() || '沒寫' + l.cols.find(x => x.c === l.split).h : many ? l.label : '', k = norm(g);
        let G = groups.get(k); if (!G) groups.set(k, G = { label: g, cs: new Set(), from: new Set() });
        if (!G.from.has(s)) { G.from.add(s); for (const x of l.cols) if (l.take.includes(x.c) && x.c !== l.split) G.cs.add(to[s].get(x.c)); }
        rows.push({ no: r.no, cells, s, g: k, d: l.date >= 0 ? day(r.cells[l.date]) : NaN, z });
      }
    });
    return { cols, rows, id: flat ? -1 : 0, name: lists.some(l => l.name >= 0) ? 1 : -1, groups: [...groups].map(([k, G]) => ({ k, label: G.label, cols: cols.filter(x => G.cs.has(x.c)) })), lists };
  }
  // 接到完整名單後面的每一欄叫什麼：預設「流感疫苗：施打日期」，B.names（Map）裡有自己取的就用自己取的
  const titles = (A, B) => {
    const has = new Set(A.cols.map(x => x.h)), parted = B.groups.some(g => g.label), one = (key, of, h) => ({ key, of, h: B.names?.get(key) || h });
    return B.groups.map(g => ({ k: g.k, label: g.label, yes: one(g.k + '\u0001', '有沒有', parted ? g.label : '有沒有紀錄'), cols: g.cols.map(x => one(g.k + '\u0001' + norm(x.h), x.h, (parted ? g.label + '：' : has.has(x.h) ? '紀錄：' : '') + x.h)) }));
  };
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
      for (const p of P) { const q = p.i && qi.get(p.i)?.[0]; if (!q) left.push(p); else if (!p.n || !q.n || [...p.all].some(n => q.all.has(n))) hit(p, q, q.rows.some(r => r.z) ? 'zero' : ''); else if ([...p.all].some(x => [...q.all].some(y => maybe(x, y)))) hit(p, q, 'bad');
        else if (valid(p.i) && [...p.all].some(x => [...q.all].some(y => [...x].some(c => HAN.test(c) && y.includes(c))))) hit(p, q, 'part'); else { taken.add(q); asked(p, 'names', [q]); } }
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
  const HOW = { zero: '編號只差開頭的 0，姓名一樣', said: '你確認是同一人', bad: '編號一樣，姓名有亂碼', part: '身分證字號一樣，姓名有字不同' };
  // 合併名單：完整名單每一列照原本的順序，後面接上紀錄。有分項目時，一個項目一組欄位；同一項很多筆就往右排，last 表示只留日期最新的一筆
  function join(res, now, A, B, last, limit = Infinity, want) {
    const ca = A.cols.map(x => ({ ...x, text: x.c === A.id || x.c === A.name })), of = new Map(), why = new Map(now.ask.map(x => [x.p, x.why])), gs = B.groups.map(g => ({ ...g, most: 0, got: 0 })), at = new Map(gs.map(g => [g.k, g])), parted = gs.some(g => g.label);
    for (const p of res.P) for (const r of p.rows) of.set(r, p);
    const may = new Map(now.ask.map(x => [x.p, new Set(x.to.flatMap(q => q.rows.map(r => r.g)))])), unsure = new Map(); // 只有待確認的那幾項寫「要確認」
    for (const s of may.values()) for (const k of s) unsure.set(k, (unsure.get(k) || 0) + 1);
    const lost = new Map(); for (const q of now.only) if (q.l && !broken(q.n)) lost.set(q.l, q);
    const recs = new Map();
    for (const { q } of now.hit.values()) {
      if (recs.has(q)) { for (const k of recs.get(q).keys()) at.get(k).got++; continue; }
      const m = new Map(); for (const r of q.rows) m.has(r.g) ? m.get(r.g).push(r) : m.set(r.g, [r]); recs.set(q, m);
      for (const [k, rs] of m) {
        const g = at.get(k), u = new Map(); for (const r of rs) { const v = line(r, g.cols), t = v.map(T).map(norm).join('\u0001'); if (!u.has(t)) u.set(t, { v, d: r.d || 0, n: u.size }); }
        let l = [...u.values()].sort((x, y) => x.d - y.d || x.n - y.n); if (last && rs.some(r => r.d > 0)) l = l.slice(-1); m.set(k, l.map(x => x.v)); g.got++; if (l.length > g.most) g.most = l.length;
      }
    }
    for (const g of gs) g.most = g.cols.length ? Math.max(1, g.most) : 0;
    const nth = (g, k) => g.most > 1 ? `（第 ${k + 1} 筆）` : '', ts = titles(A, B), head = [...ca.map(x => x.h), ...(parted ? [] : [ts[0]?.yes.h || '有沒有紀錄']), ...gs.flatMap((g, i) => [...(parted ? [ts[i].yes.h] : []), ...Array.from({ length: g.most }, (_, k) => ts[i].cols.map(x => x.h + nth(g, k))).flat()]), '比對說明'];
    const rows = []; for (const r of A.rows) {
      if (rows.length >= limit) break; const p = of.get(r); if (want && !want(p, r)) continue;
      const h = p && now.hit.get(p), m = h && recs.get(h.q), is = (yes, k) => !p ? '沒有比對' : yes ? '有' : (parted ? may.get(p)?.has(k) : now.wait.has(p)) ? '要確認' : '沒有';
      const note = !p ? '沒有編號也沒有姓名，沒有比對' : h ? (HOW[h.how] || '') + (/part|bad|said/.test(h.how) && h.q.name && h.q.n !== p.n ? `（紀錄寫「${h.q.name}」）` : '') : WHY[why.get(p)] || '', same = h && lost.has(p.l) ? '紀錄裡還有同名的人，編號對不上，請看「只有紀錄裡有」' : '';
      rows.push([...line(r, ca), ...(parted ? [] : [is(h)]), ...gs.flatMap(g => { const v = (m?.get(g.k) || []).flat(); while (v.length < g.most * g.cols.length) v.push(''); return parted ? [is(m?.has(g.k), g.k), ...v] : v; }), [note, same].filter(Boolean).join('；')]);
    }
    return { head, rows, count: parted ? gs.map(g => ({ label: g.label, got: g.got, no: res.P.length - (unsure.get(g.k) || 0) - g.got })) : [] };
  }
  // 只有紀錄裡有的人：姓名如果和完整名單的人一樣，提醒一下，可能是編號打錯
  const near = (res, only) => { const m = index(res.P, p => p.l); return only.flatMap(q => { const p = !broken(q.n) && q.l && m.get(q.l)?.[0]; return q.rows.map(r => [r, p ? `完整名單也有「${p.name}」，編號對不上` : '']); }); };
  // A、B：{ cols, id, name, file, sheet, rows }，B 是 stack 疊好的；編號和姓名欄一律存成文字
  function report(res, now, A, B, last) {
    const ca = A.cols.map(x => ({ ...x, text: x.c === A.id || x.c === A.name })), cb = B ? B.cols : [], ha = ca.map(x => x.h), hb = cb.map(x => '紀錄：' + x.h), out = []; let count = [];
    const dup = which => { const c = which === 1 ? ca : cb, g = res.dup.filter(d => d.which === which && !d.more); let k = 0; if (g.length) out.push({ name: B ? `${which === 1 ? '完整名單' : '紀錄'}重複` : '資料重複', head: true, rows: [['組別', '原因', '原檔第幾列', ...c.map(x => x.h)], ...g.flatMap(d => { k++; return d.rows.map(r => [String(k), d.why, String(r.no), ...line(r, c)]); })] }); };
    if (B) {
      const all = join(res, now, A, B, last); count = all.count; out.push({ name: '合併名單', head: true, rows: [all.head, ...all.rows] });
      out.push({ name: '沒有紀錄', head: true, rows: [ha, ...now.miss.map(p => line(p.rows[0], ca))] });
      out.push({ name: '只有紀錄裡有', head: true, rows: [[...cb.map(x => x.h), '比對說明'], ...near(res, now.only).map(([r, t]) => [...line(r, cb), t])] });
      if (now.ask.length) out.push({ name: '要確認', head: true, rows: [['原因', ...ha, ...hb], ...now.ask.flatMap(x => x.to.map(q => [WHY[x.why], ...line(x.p.rows[0], ca), ...merged(q.rows, cb)]))] });
    }
    dup(1); if (B) dup(2);
    const src = L => L.file + (L.sheet ? `（工作表：${L.sheet}）` : ''), h = (L, c) => c < 0 ? '沒有選' : L.cols.find(x => x.c === c)?.h || '', n = v => ({ t: String(v), v, k: 'n' });
    const note = [[B ? '完整名單' : '名單', src(A)], ['編號欄', h(A, A.id)], ['姓名欄', h(A, A.name)]];
    if (B) {
      for (const l of B.lists) note.push([], ['紀錄' + (B.lists.length > 1 ? `「${l.label}」` : ''), src(l)], ['編號欄', h(l, l.id)], ['姓名欄', h(l, l.name)], ...(l.only ? [['只算', l.only]] : []), ...(l.split >= 0 ? [['分成不同欄的依據', h(l, l.split)]] : []), ['帶回來的欄位', l.cols.filter(x => l.take.includes(x.c) && x.c !== l.split).map(x => x.h).join('、') || '沒有選']);
      note.push([], ['同一人同一項有很多筆時', last ? '只留日期最新的一筆' : '每一筆都列出來，往右排'], ['比對方式', res.mode === 'id' ? '用編號比對，姓名用來核對' : '用姓名比對'], [], ['完整名單人數', n(res.P.length)], ['有紀錄', n(now.hit.size)], ['沒有紀錄', n(now.miss.length)], ['要確認', n(now.ask.length)], ['只有紀錄裡有', n(now.only.length)], ...count.flatMap(x => [[x.label + '：有', n(x.got)], [x.label + '：沒有', n(x.no)]]));
    }
    note.push(['重複的組數', n(res.dup.filter(d => !d.twin && !d.more).length)], ['同名但編號不一樣的組數', n(res.dup.filter(d => d.twin).length)], [], ['提醒', '同一個編號出現很多列，只算一個人。結果請再核對過才使用。']);
    out.push({ name: '說明', rows: note });
    return write(out);
  }
  return { read, headRow, columns, guess, common, kinds: KIND.map(k => k[0]), carry, dateCol, day, valid, splits, splitCol, stack, titles, near, join, compare, settle, report, write, norm, loose, broken, T, WHY, Oops, colName };
});
