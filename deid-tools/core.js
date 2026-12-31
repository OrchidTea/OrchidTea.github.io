/* 去個資工具：核心。只在本機運算，不連網。 */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make(require(process.env.FFLATE || "fflate"));
  else root.Deid = make(root.fflate);
})(typeof self !== "undefined" ? self : this, function (fflate) {
  "use strict";
  class Oops extends Error {}
  const NOW = new Date().getFullYear();
  const TYPES = ["name", "id", "chart", "birth", "phone", "addr", "bed"];
  const LABEL = { name: "姓名", id: "身分證", chart: "病歷號", birth: "生日", phone: "電話", addr: "地址", bed: "床號" };
  const HOW = { code: "代號替換", mask: "部分遮蔽", fake: "擬真假資料", keep: "不處理" };

  /* ───── 小工具 ───── */
  const half = (s) => s.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, " ");
  const norm = (s) => half(s).trim().toUpperCase();
  const pad = (n, w) => { let s = String(n); while (s.length < w) s = "0" + s; return s; };
  const digits = (s) => half(s).replace(/\D/g, "");
  const HAN = "\u3400-\u9fff\uf900-\ufaff\ue000-\uf8ff"; // 含造字
  const isHan = (c) => /[\u3400-\u9fff\uf900-\ufaff\ue000-\uf8ff]/.test(c);
  const hash = (str, seed) => { // cyrb53
    let a = 0xdeadbeef ^ (seed || 0), b = 0x41c6ce57 ^ (seed || 0);
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return ((2097151 & b) * 4294967296 + (a >>> 0)).toString(36);
  };
  const hashBytes = (u) => {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < u.length; i++) { a = Math.imul(a ^ u[i], 2654435761); b = Math.imul(b ^ u[i], 1597334677); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + u.length.toString(36);
  };

  /* ───── 文字編碼。Big5 逐字對照原本的位元組，造字也能原樣寫回 ───── */
  let B5 = null;
  function big5Table() {
    if (B5) return B5;
    const leads = [], pairs = [], buf = [];
    for (let l = 0xa1; l <= 0xfe; l++) leads.push(l);
    for (let l = 0x81; l <= 0xa0; l++) leads.push(l);
    for (const l of leads) for (let t = 0x40; t <= 0xfe; t++) {
      if (t === 0x7f) t = 0xa1;
      pairs.push((l << 8) | t);
      buf.push(l, t, 10);
    }
    const out = new TextDecoder("big5").decode(new Uint8Array(buf)).split("\n");
    const dec = new Map(), enc = new Map();
    pairs.forEach((p, i) => {
      const s = out[i], c = s.charCodeAt(0);
      if (s.length !== 1 || c === 0xfffd || (c >= 0xe000 && c <= 0xf8ff) || enc.has(s)) return;
      dec.set(p, s);
      enc.set(s, p);
    });
    return (B5 = { dec, enc });
  }
  function decodeBig5(u, seed) {
    const T = big5Table(), special = new Map(), rev = new Map(), out = [];
    let next = 0xe000, bad = 0, wide = 0;
    (seed || []).forEach(([c, k]) => { special.set(k, c); rev.set(c, k); next = Math.max(next, c.charCodeAt(0) + 1); });
    const odd = (key) => {
      if (!special.has(key)) {
        if (next > 0xf8ff) throw new Oops("這個檔案有太多無法辨識的字，可能不是 Big5 編碼。");
        const c = String.fromCharCode(next++);
        special.set(key, c);
        rev.set(c, key);
      }
      return special.get(key);
    };
    for (let i = 0; i < u.length; i++) {
      const a = u[i];
      if (a < 0x80) out.push(String.fromCharCode(a));
      else {
        const b = u[i + 1];
        if (a >= 0x81 && a <= 0xfe && ((b >= 0x40 && b <= 0x7e) || (b >= 0xa1 && b <= 0xfe))) {
          const p = (a << 8) | b, s = T.dec.get(p);
          out.push(s || odd(p));
          wide++;
          if (!s) bad++;
          i++;
        } else { out.push(odd(a)); bad += 3; }
      }
    }
    let text = "";
    for (let i = 0; i < out.length; i += 8192) text += out.slice(i, i + 8192).join("");
    return { text, rev, bad: wide ? bad / wide : bad ? 1 : 0 };
  }
  const NAMES = { "utf-8": "UTF-8", big5: "Big5", "utf-16le": "UTF-16", "utf-16be": "UTF-16 BE", ascii: "英數字（UTF-8 與 Big5 相同）" };
  function openText(u, want, seed) {
    let enc = want && want !== "auto" ? want : "", skip = 0;
    if (u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) { enc = enc || "utf-8"; if (enc === "utf-8") skip = 3; }
    else if (u[0] === 0xff && u[1] === 0xfe) { enc = enc || "utf-16le"; if (enc === "utf-16le") skip = 2; }
    else if (u[0] === 0xfe && u[1] === 0xff) { enc = enc || "utf-16be"; if (enc === "utf-16be") skip = 2; }
    const body = u.subarray(skip), bom = u.slice(0, skip);
    let ascii = true;
    for (let i = 0; i < body.length; i++) if (body[i] > 127) { ascii = false; break; }
    if (!enc) {
      if (ascii) enc = "utf-8";
      else try { new TextDecoder("utf-8", { fatal: true }).decode(body); enc = "utf-8"; } catch (e) { enc = "big5"; }
    }
    const f = { enc, bom, ascii, label: ascii && enc === "utf-8" ? NAMES.ascii : NAMES[enc] + (skip === 3 ? "（有 BOM）" : ""), bad: 0, rev: new Map() };
    if (enc === "big5") Object.assign(f, decodeBig5(body, seed));
    else {
      try { f.text = new TextDecoder(enc, { fatal: true, ignoreBOM: true }).decode(body); }
      catch (e) { throw new Oops("用 " + NAMES[enc] + " 讀不懂這個檔案，請改選別的編碼。"); }
    }
    f.encode = (s) => {
      const parts = [];
      let lost = 0;
      if (enc === "utf-8") parts.push.apply(parts, [new TextEncoder().encode(s)]);
      else if (enc === "big5") {
        const T = big5Table(), o = new Uint8Array(s.length * 2);
        let n = 0;
        for (let i = 0; i < s.length; i++) {
          const c = s[i], k = s.charCodeAt(i);
          if (k < 128) { o[n++] = k; continue; }
          const p = f.rev.get(c) || T.enc.get(c);
          if (p === undefined) { o[n++] = 63; lost++; }
          else if (p > 255) { o[n++] = p >> 8; o[n++] = p & 255; }
          else o[n++] = p;
        }
        parts.push(o.subarray(0, n));
      } else {
        const o = new Uint8Array(s.length * 2);
        for (let i = 0; i < s.length; i++) {
          const k = s.charCodeAt(i), le = enc === "utf-16le";
          o[i * 2] = le ? k & 255 : k >> 8;
          o[i * 2 + 1] = le ? k >> 8 : k & 255;
        }
        parts.push(o);
      }
      const r = new Uint8Array(bom.length + parts[0].length);
      r.set(bom);
      r.set(parts[0], bom.length);
      return { bytes: r, lost };
    };
    return f;
  }
  // 一個字占幾格：big5 位元組、utf-8 位元組、或字數
  const RULER = {
    byte5: (c) => (c.charCodeAt(0) < 128 ? 1 : 2),
    byte8: (c) => { const k = c.charCodeAt(0); return k < 128 ? 1 : k < 2048 ? 2 : k >= 0xd800 && k < 0xe000 ? 2 : 3; },
    char: () => 1,
  };
  const widthOf = (s, r) => { let n = 0; for (let i = 0; i < s.length; i++) n += r(s[i]); return n; };

  /* ───── 認得出來的樣子 ───── */
  const L10 = { A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18, K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27, U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33 };
  const ID = /^[A-Z][1289A-D]\d{8}$/;
  function idOk(s) {
    s = norm(s);
    if (!ID.test(s)) return false;
    const a = L10[s[0]], second = /\d/.test(s[1]) ? +s[1] : L10[s[1]] % 10;
    let sum = Math.floor(a / 10) + (a % 10) * 9 + second * 8;
    for (let i = 2; i < 9; i++) sum += +s[i] * (9 - i);
    return (sum + +s[9]) % 10 === 0;
  }
  const mdays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function dateOf(raw) {
    const s = half(raw);
    let m, p;
    const mk = (y, mo, d, at) => {
      const roc = y < 1000, Y = roc ? y + 1911 : y;
      if (mo < 1 || mo > 12 || d < 1 || d > mdays[mo - 1] || Y < 1890 || Y > NOW + 5 || (roc && y < 1)) return null;
      return Object.assign({ Y, m: mo, d, roc }, at);
    };
    if ((m = /^\s*(\d{6,8})\s*$/.exec(s))) {
      const t = m[1], b = s.indexOf(t), y = t.length - 4;
      return mk(+t.slice(0, y), +t.slice(y, y + 2), +t.slice(y + 2), { ys: b, ye: b + y, ms: b + y, me: b + y + 2, ds: b + y + 2, de: b + y + 4 });
    }
    if ((m = /^(\D{0,6}?)(\d{2,4})(\s*[\/\-.年]\s*)(\d{1,2})(\s*[\/\-.月]\s*)(\d{1,2})(?!\d)/.exec(s))) {
      p = m[1].length;
      const ys = p, ye = ys + m[2].length, ms = ye + m[3].length, me = ms + m[4].length, ds = me + m[5].length, de = ds + m[6].length;
      return mk(+m[2], +m[4], +m[6], { ys, ye, ms, me, ds, de });
    }
    return null;
  }
  const PHONE = /^(\+?886[- ]?\d|\(?0\d)[\d\-() ]{6,14}(\s*(#|分機|轉|ext\.?)\s*\d{1,6})?$/i;
  const isPhone = (s) => { s = half(s).trim(); const n = digits(s.replace(/(#|分機|轉|ext).*$/i, "")).length; return (PHONE.test(s) && n >= 8 && n <= 13) || /^9\d{8}$/.test(s) || /^\d{4}-\d{4}$/.test(s); };
  const COUNTY = "(?:[臺台]北|新北|桃園|[臺台]中|[臺台]南|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|[臺台]東|澎湖|金門|連江)[市縣]";
  const HN = `[${HAN}]`, NUM = "[0-9一二三四五六七八九十百]";
  const ADDR_SRC = `(?:${COUNTY})?\\s*(?:${HN}{1,3}[區鄉鎮市])?\\s*(?:${HN}{1,4}[村里])?\\s*(?:${NUM}{1,3}鄰)?\\s*(?:[${HAN}0-9]{1,6}?(?:大道|路|街))?\\s*(?:${NUM}{1,3}段)?\\s*(?:${NUM}{1,5}巷)?\\s*(?:${NUM}{1,5}弄)?\\s*${NUM}{1,5}(?:[之\\-]${NUM}{1,4})?號(?:之${NUM}{1,4})?(?:\\s*(?:地下)?${NUM}{1,3}(?:樓|F))?(?:[之\\-]${NUM}{1,4})?(?:\\s*[0-9A-Z]{1,4}室)?`;
  const isAddr = (s) => { s = half(s); return /[路街道巷弄村里鄰段].*\d|[路街道巷弄村里].*號/.test(s) || new RegExp(COUNTY + `.{1,3}[區鄉鎮市]`).test(s); };
  const SUR = "王李張劉陳楊黃趙吳周徐孫馬朱胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘于蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋付方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯溫康施游詹簡洪柯童翁阮古涂凃巫卓連駱饒倪粘柳紀藍歐章管華辛尤解祝莊柴岳殷牛鮑賴塗凌甘闕俞裴宗伍車歸焦池官符談鄔饒藺商喬";
  const isName = (s) => { s = s.trim(); return new RegExp(`^[${SUR}]${HN}{1,3}$`).test(s) && !STOP.has(s) && !/[病症炎癌壓科室院區市縣路號藥片劑膠囊針檢驗查性菌毒素]$/.test(s); };
  const STOP = new Set("高血壓 高血脂 高血糖 高危險 高風險 白血球 白血病 白內障 白蛋白 黃疸 溫度 溫度計 方式 方法 方案 連續 連絡 段落 向上 向下 解除 解釋 解決 任務 任何 金額 金屬 石膏 莫名 古典 管路 管制 管理 管制師 章節 雷射 武漢 康復 康健 江蘇 高齡 高燒 高熱 馬上 馬桶 方便 華語 夏季 夏天 田野 毛巾 毛病 白天 白色 黃色 金色 紀錄 紀律 程度 程序 施打 施作 施行 游離 簡單 簡訊 簡介 高中 高職 連結 向外 談話 商品 車禍 車輛 宗教 辛苦 官方 池塘 符合 符號 華人 高度 段考 周邊 周圍 湯匙 龍眼 牛奶 許可 許多 錢包 嚴重 孔洞 洪水 溫水 董事 董事長 藍色 解離 管灌 管灌食 高蛋白 高鈣 白班 金黃色 金黃葡萄球 馬偕 康寧 任一 任內 余額 江湖 韓國 泰國 毛髮 毛囊 柳丁 花蓮 雲林 萬華 萬華區 田徑 管控 管道 解尿 解便 解血 黃水 黃痰 白痰 溫和 簡易 連假 賀爾蒙 萬古黴素 蘇打 蘇醒 陳舊 陳舊性 陳述 張開 張力 周期 周末 高低 高於 白班護理 連日 連同 金鑰 孫女 孫子 許久 許願 莫約 唐氏症 康乃馨 施工 華夏 曾經 曾有 曾於 曾在 曾到 于是 任職 任教 向來 葉酸 葉片 宋體 簡稱 簡報 戴口罩 戴手套".split(" "));
  const NONE = /^(無|無資料|不詳|不明|未知|未填|未提供|沒有|空白|NA|N\/A|NIL|NULL|NONE|UNKNOWN|-+|－+|—+|0+|\*+|X+|○+|同上|USER|ADMIN|ADMINISTRATOR|MICROSOFT OFFICE USER|OPENPYXL|PYTHON-DOCX|WINDOWS 使用者|WINDOWS USER|使用者)$/;
  const bedShape = /^\d{1,2}[A-Z]{1,2}\d{1,3}(-?\d{1,2}|-?[A-Z])?$|^[A-Z]{1,3}\d{1,4}-\d{1,2}$|^\d{3,4}-\d{1,2}$/;

  function headerType(raw) {
    const t = half(raw).replace(/[\s_:.*()\-、,\/"'=]/g, "").toLowerCase();
    if (!t || t.length > 18) return null;
    if (/身[分份]證|居留證|統一?證號|^證號|身證|^idno$|^id$|^pid$|idnumber|nationalid|personid/.test(t)) return "id";
    if (/病[歷历例](號碼?|号码?|碼|編號|no|序號|id)|^病[歷历]$|^chart|^mrn$|^病號$|^(patient|pat|pt)(no|number)$/.test(t)) return "chart";
    if (/生日|出生(年月日|日期?|年)?$|出生年月|出生日|birth|^dob$/.test(t)) return "birth";
    if (/電話|手機|行動|聯絡方式|^tel|phone|mobile|傳真|^fax/.test(t)) return "phone";
    if (/地址|住址|戶籍地?$|居住地$|住所$|^addr/.test(t) && !/email|電子|ip/.test(t)) return "addr";
    if (/床號|床位|病床|^床$|^bed|房床/.test(t) && !/[數率量]$/.test(t)) return "bed";
    if (/藥|品|院|機構|單位|檔|項目|檢|診|疾病|課|活動|科|病房|儀|廠|公司|數|日期|時間|代[碼號]|編號|職稱/.test(t)) return /姓名/.test(t) ? "name" : /^(主治|開單|看診|住院|主診|診療|會診)?醫師$/.test(t) ? "name" : null;
    if (/姓名|^名字$|^名稱?$|^病[人患]名?$|^個案名?$|^患者名?$|patientname|^name$|fullname|醫師$|護理師$|護理人員$|個管師$|聯絡人$|家屬$|監護人$|照顧者$|^人員$|通報[者人]|填[表寫]人|負責人|承辦人|受試者|^員工$|^同仁$|^案主$/.test(t)) return "name";
    return null;
  }
  const OTHERS = /醫師|護理|個管|聯絡|家屬|監護|照顧|通報|填[表寫]|負責|承辦|員工|同仁|人員/; // 不是病人本人的姓名欄
  const GENERIC = /^(性別|年齡|日期|序號|編號|診斷|科別|備註|病房|單位|項目|時間|結果|住院|入院|出院|職稱|類別|說明|簽名|民族|血型|婚姻|職業|關係|電子郵件|email|sex|age|date|no|note|dept|gender)/i;
  const labelish = (t) => !!headerType(t) || GENERIC.test(half(t).trim());
  const valueish = (t) => { const s = norm(t); return ID.test(s) || (/\d{5,}/.test(s) && !/[A-Z_]{3,}/.test(s)) || !!dateOf(s) || isPhone(s) || isName(t.trim()) || bedShape.test(s); };

  // 這一列是不是標題
  function looksHeader(texts) {
    const t = texts.filter((x) => x.trim()), heads = t.filter((x) => headerType(x)).length;
    if (!heads) return false;
    const other = t.filter((x) => !labelish(x));
    const names = other.filter((x) => isName(x.trim())).length;
    return !other.some((x) => valueish(x) && !isName(x.trim())) && (names === 0 || names < heads);
  }

  const RX = {
    id: /[A-Z][1289A-D]\d{8}/gi,
    phone: /(?:\+?886[- ]?9\d{2}|09\d{2})[- ]?\d{3}[- ]?\d{3}|(?:\(0\d{1,3}\)\s?|(?:\+?886[- ]?|0)\d{1,3}[- ])\d{3,4}[- ]?\d{3,4}(?:\s*(?:#|分機|轉)\s*\d{1,6})?/g,
    addr: new RegExp(ADDR_SRC, "g"),
    birth: /(?:生日|出生年月日|出生日期?|出生|D\.?O\.?B\.?|birth(?:day| ?date)?)[^\d\n]{0,8}(\d{2,4}\s*[\/\-.年]\s*\d{1,2}\s*[\/\-.月]\s*\d{1,2}\s*日?|\d{6,8})(?!\d)/gi,
    born: /(\d{2,4}\s*[\/\-.年]\s*\d{1,2}\s*[\/\-.月]\s*\d{1,2}\s*日?)(?=\s*出?生(?!效|產|化|理|活|長))/g,
    chart: /(?:病[歷例](?:號碼?|編號|碼|序號)|病歷(?=[\s:：#]*[A-Z]{0,2}-?\d)|chart ?(?:no\.?|number)?|MRN)\s*(?:[:：#=(（「『\[]|為|是|no\.?)*\s*([A-Z]{0,2}-?\d{4,12})(?!\d)/gi,
    chartMore: /^\s*(?:、|，|及|和|與|\/)\s*(\d{4,12})(?![\d\/.\-年])/,
    bed: /(?:床號|床位|病床|bed ?(?:no\.?)?)\s*[:：#]?\s*([0-9A-Z][0-9A-Z\-]{0,8})/gi,
    bed2: /(\d{1,2}[A-Z]\d{0,3}(?:-\d{1,2})?|[A-Z]{0,2}\d{2,4}-\d{1,2})(?=\s*床)/gi,
    name: new RegExp(`(?:姓名|病人|病患|個案|患者|案主|家屬|聯絡人|監護人|主治醫師|填表人|通報人|護理師|醫師|照顧者)(?:姓名)?\\s*[:：]\\s*(${HN}{2,4}|[A-Z][A-Za-z'\\-]+(?:[ ,]+[A-Z][A-Za-z'\\-]*){1,3})(?![${HAN}])`, "g"),
    nameHead: new RegExp(`(?:姓名|病人姓名|個案姓名)\\s*[:：]?\\s*([${SUR}]${HN}{1,2})(?=[\\s，,。；;(（、]|$)`, "g"),
  };
  // 在一段文字裡找個資；只抓「有明確樣子」的，其餘留給複查
  function scan(raw, on) {
    const s = half(raw), hit = [];
    const free = (a, b) => !hit.some((h) => a < h.e && b > h.s);
    const add = (type, a, b) => { if (on[type] && b > a && free(a, b)) hit.push({ s: a, e: b, type }); };
    let m;
    const each = (rx, f) => { rx.lastIndex = 0; while ((m = rx.exec(s))) { if (!m[0]) { rx.lastIndex++; continue; } f(m); } };
    if (/\d{8}/.test(s)) each(RX.id, (m) => {
      const a = m.index, before = s[a - 1] || "", after = s[a + 10] || "";
      const clean = !/[A-Z0-9]/i.test(before) && !/[A-Z0-9]/i.test(after);
      if (clean || idOk(m[0])) add("id", a, a + 10);
      else RX.id.lastIndex = a + 1;
    });
    if (/\d/.test(s)) {
      each(RX.birth, (m) => { const a = m.index + m[0].length - m[1].length; if (dateOf(m[1])) add("birth", a, a + m[1].length); });
      each(RX.born, (m) => { if (dateOf(m[1])) add("birth", m.index, m.index + m[1].length); });
      each(RX.chart, (m) => {
        let e = m.index + m[0].length, q;
        if (/^病歷\s*\d/.test(m[0]) && (m[1].length < 5 || dateOf(m[1]) || /^\s*[年筆份件本]/.test(s.slice(e)))) return; // 「病歷2024」「病歷 20261103」比較像日期，留給複查
        add("chart", e - m[1].length, e);
        while ((q = RX.chartMore.exec(raw.slice(e))) && q[1].length === digits(m[1]).length) { e += q[0].length; add("chart", e - q[1].length, e); } // 「病歷號 1234567、2345678」
      });
      each(RX.phone, (m) => {
        const a = m.index, b = a + m[0].length, core = m[0].replace(/(#|分機|轉).*$/, ""), n = digits(core).length;
        if (/[0-9A-Z]/i.test(s[a - 1] || "") || (/\d/.test(s[b] || "")) || /-/.test(s[a - 1] || "")) return;
        if (n >= 9 && n <= 13) add("phone", a, b);
      });
      if (/號/.test(s)) each(RX.addr, (m) => {
        if (!/[路街道巷弄村里鄰段]/.test(m[0])) return;
        const co = new RegExp(COUNTY).exec(m[0]), lead = co && co.index <= 12 ? co.index : /^\s*(?:(?:現|居|戶籍|目前|家)?住(?:在|於|址|家)?|居住(?:於|在)?|戶籍(?:地址|地|在)?|現居|家住|地址|位於|位在|送到|寄到|搬到|搬至|在|於)?\s*/.exec(m[0])[0].length;
        add("addr", m.index + lead, m.index + m[0].length);
      });
      each(RX.bed, (m) => { if (/\d/.test(m[1])) add("bed", m.index + m[0].length - m[1].length, m.index + m[0].length); });
      each(RX.bed2, (m) => { if (!/[0-9A-Z]/i.test(s[m.index - 1] || "")) add("bed", m.index, m.index + m[1].length); });
    }
    if (/[:：]|姓名/.test(s)) {
      each(RX.name, (m) => { const v = m[1].trim(), a = m.index + m[0].length - m[1].length; if (!NONE.test(norm(v)) && !labelish(v)) add("name", a, a + v.length); });
      each(RX.nameHead, (m) => { const a = m.index + m[0].length - m[1].length; if (!labelish(m[1])) add("name", a, a + m[1].length); });
    }
    return hit.sort((a, b) => a.s - b.s);
  }
  // 整格都是某一種資料
  function whole(raw, type) {
    let a = 0, b = raw.length;
    while (a < b && /[\s"'=\u3000]/.test(raw[a])) a++;
    while (b > a && /[\s"'\u3000]/.test(raw[b - 1])) b--;
    if (a >= b || NONE.test(norm(raw.slice(a, b)))) return [];
    if (type !== "name" && type !== "phone") return [{ s: a, e: b, type }];
    if (type === "phone") { // 電話後面常常跟著人名或關係，只抓號碼的部分
      const got = [], rx = /[+(]?\d[\d\-() ]{4,}\d(?:\s*(?:#|分機|轉|ext\.?)\s*\d+)?/gi, h = half(raw);
      let m;
      while ((m = rx.exec(h))) got.push({ s: m.index, e: m.index + m[0].length, type });
      if (got.length) return got;
    }
    const out = [], cut = type === "name" ? /[、，,;；\/／\n()（）]/ : /[、，,;；\/／\n]/;
    if (type === "name" && /^[A-Za-z ,.'\-]+$/.test(raw.slice(a, b))) return [{ s: a, e: b, type }];
    let i = a, paren = false;
    while (i < b) {
      let j = i;
      while (j < b && !cut.test(raw[j])) j++;
      let x = i, y = j;
      while (x < y && /[\s\u3000]/.test(raw[x])) x++;
      while (y > x && /[\s\u3000]/.test(raw[y - 1])) y--;
      const v = raw.slice(x, y);
      if (v && !NONE.test(norm(v)) && (type === "phone" ? /\d{3}/.test(half(v)) : !paren || isName(v))) out.push({ s: x, e: y, type });
      paren = j < b && /[(（]/.test(raw[j]) ? true : j < b && /[)）]/.test(raw[j]) ? false : paren;
      i = j + 1;
    }
    return out;
  }

  /* ───── 從內容猜欄位 ───── */
  function profile(vals, hasHead) {
    const v = vals.map((x) => half(x).replace(/^[\s"'=]+|[\s"']+$/g, "")).filter((x) => x && !NONE.test(x.toUpperCase())).slice(0, 2000), n = v.length;
    if (!n) return { type: null, sure: true };
    const part = (f) => v.filter(f).length / n, uniq = new Set(v).size;
    if (part((x) => ID.test(x.toUpperCase())) >= 0.5) return { type: "id", sure: true };
    if (part((x) => /^(\+?886|\(?0\d)/.test(x) && isPhone(x)) >= 0.5 && part((x) => /^09|[-()]/.test(x)) >= 0.4) return { type: "phone", sure: true };
    const ds = v.map(dateOf);
    if (ds.filter(Boolean).length / n >= 0.8) {
      const ys = ds.filter(Boolean).map((d) => d.Y), lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
      if (hi > NOW) return { type: null, sure: true, date: true };
      if (hi - lo >= 8) return { type: "birth", sure: true };
      if (lo <= NOW - 12) return { type: "birth", sure: false };
      return { type: null, sure: true, date: true };
    }
    if (part(isAddr) >= 0.5) return { type: "addr", sure: true };
    if (part(isName) >= 0.7 && (uniq / n > 0.25 || n < 4)) return { type: "name", sure: uniq > 2 };
    if (part((x) => bedShape.test(x.toUpperCase())) >= 0.7) return { type: "bed", sure: false };
    if (!hasHead && n >= 2) {
      const len = {};
      v.forEach((x) => { if (/^\d{6,10}$/.test(x)) len[x.length] = (len[x.length] || 0) + 1; });
      const top = Math.max.apply(null, [0].concat(Object.keys(len).map((k) => len[k])));
      const step = v.filter((x, i) => i && +x - +v[i - 1] === 1).length;
      if (top / n >= 0.85 && uniq / n > (n < 6 ? 0.5 : 0.3)) {
        if (n >= 4 && part((x) => /0$/.test(x)) >= 0.6) return { type: null, sure: true }; // 多半是整數，像金額
        if (n >= 3 && step === n - 1 && +v[0] < 1000) return { type: null, sure: true }; // 從小號連續編下來，像流水號
        return { type: "chart", sure: false };
      }
    }
    return { type: null, sure: true };
  }
  // 每個人固定一個號碼的欄位，多半是病歷號；像編號、信箱的欄位也提醒一下
  const MONEY = /金額|點數|費用?$|[單總售]價|價格|數量|總量|合計|小計|醫令|藥品代|項目代|診療項目|機構代/;
  const HINT = /病[人患](id|號碼?|編號|代號)|patient ?id|員工?編號?|職編|工號|護照|帳號|卡號|證號|執照|健保卡|e-?mail|電子郵件|信箱|郵件|line ?id|車牌/i;
  function relate(cols, rows) {
    const who = cols.findIndex((c) => c.type === "id"), by = who >= 0 ? who : cols.findIndex((c) => c.type === "name" && !OTHERS.test(c.name || ""));
    // 沒有標題、只憑樣子猜的病歷號：同一個人要固定一個號碼，不同人不會共用，否則比較像金額、代碼或流水號
    const guess = cols.map((c, i) => ({ c, i })).filter((q) => q.c.type === "chart" && !q.c.sure && !q.c.name);
    const WARN = "是一串數字，不確定是不是病歷號";
    guess.forEach((q) => {
      const a = new Map(), b = new Map();
      let same = 0, bad = 0, zero = 0, n = 0;
      if (by >= 0) for (const r of rows) {
        const p = norm(r[by] || ""), v = norm(r[q.i] || "");
        if (!p || !v) continue;
        n++; if (v[0] === "0") zero++;
        if (a.has(p) || b.has(v)) { if ((a.has(p) && a.get(p) !== v) || (b.has(v) && b.get(v) !== p)) bad++; else same++; }
        if (!a.has(p)) a.set(p, v);
        if (!b.has(v)) b.set(v, p);
      }
      q.score = same * 2 + (n ? zero / n : 0) - Math.abs(q.i - by) / 100;
      if (bad && bad > (same + bad) * 0.2) { q.c.type = null; q.c.sure = true; q.c.hint = WARN; }
    });
    const rest = guess.filter((q) => q.c.type).sort((x, y) => y.score - x.score);
    if (rest.length > 1 || (rest.length && cols.some((c) => c.type === "chart" && c.sure))) rest.slice(cols.some((c) => c.type === "chart" && c.sure) ? 0 : 1).forEach((q) => { q.c.type = null; q.c.sure = true; q.c.hint = WARN; });
    cols.forEach((c, i) => {
      if (c.type || c.date || c.hint) return;
      if (HINT.test(c.name || "")) { c.hint = "這一欄可能也認得出是誰"; return; }
      if (by < 0 || c.name) return;
      const a = new Map(), b = new Map();
      let n = 0, repeat = 0, ok = true;
      for (const r of rows) {
        const p = norm(r[by] || ""), v = norm(r[i] || "");
        if (!p || !v) continue;
        if (!/^[A-Z]{0,2}-?\d{4,12}$/.test(v)) { ok = false; break; }
        if (a.has(p) || b.has(v)) { if (a.get(p) !== v || b.get(v) !== p) { ok = false; break; } repeat++; }
        a.set(p, v); b.set(v, p); n++;
      }
      if (ok && a.size >= 3 && repeat >= 2 && n >= rows.length * 0.5 && !cols.some((q) => q.type === "chart")) { c.type = "chart"; c.sure = false; c.from = "每個人固定一個號碼"; }
    });
    const people = by < 0 ? 0 : new Set(rows.map((r) => norm(r[by] || "")).filter(Boolean)).size;
    cols.forEach((c, i) => { // 猜不出是什麼、但每列都不同的號碼，提醒使用者看一下
      if (c.type || c.date || c.hint || MONEY.test(c.name || "")) return;
      const v = rows.map((r) => norm(r[i] || "")).filter(Boolean);
      if (v.length >= 3 && v.filter((x) => /^[A-Z]{0,3}-?\d[\d ]{3,38}\d[A-Z]{0,2}$/.test(x)).length >= v.length * 0.9 && (new Set(v).size >= v.length * 0.4 || (by >= 0 && new Set(v).size >= Math.max(3, people * 0.7)))) c.hint = "每個人幾乎不同，可能含病歷號或證號";
    });
  }
  // 標題 + 內容 → 欄位
  function columnFrom(head, vals) {
    const t = head ? headerType(head) : null, p = profile(vals, !!head);
    if (t) return { name: head, type: t, sure: true, from: "標題" };
    // 有標題但標題沒寫明時，只信任樣子很明確的
    if (head && p.type && (p.type === "birth" || p.type === "bed" || p.type === "name")) return { name: head, type: p.type === "birth" ? null : p.type, sure: false, from: "內容", date: p.type === "birth" };
    return { name: head || "", type: p.type, sure: p.sure, from: "內容", date: p.date };
  }

  /* ───── 文字檔：逐列判斷格式 ───── */
  const SEPS = ["\t", "|", ",", ";", "^", "~"];
  const SEPNAME = { "\t": "Tab", "|": "直線 |", ",": "逗號 ,", ";": "分號 ;", "^": "^", "~": "~" };
  function cutSep(s, sep) {
    const out = [];
    let a = 0, q = false;
    for (let i = 0; i <= s.length; i++) {
      if (i < s.length && s[i] === '"' && (q || i === a || /^\s*=?$/.test(s.slice(a, i)))) q = !q;
      else if (i === s.length || (s[i] === sep && !q)) { out.push({ o: a, t: s.slice(a, i) }); a = i + 1; }
    }
    return out;
  }
  function cutFixed(s, cuts, ruler) {
    const out = [];
    let pos = 0, k = 0, a = 0, off = false;
    for (let i = 0; i < s.length; i++) {
      while (k + 1 < cuts.length && pos >= cuts[k + 1]) { if (pos > cuts[k + 1]) off = true; out.push({ o: a, t: s.slice(a, i) }); a = i; k++; }
      pos += ruler(s[i]);
    }
    out.push({ o: a, t: s.slice(a) });
    while (out.length < cuts.length) out.push({ o: s.length, t: "" });
    out.off = off;
    return out;
  }
  function splitRecords(text) {
    const out = [], rx = /\r\n|\n|\r/g;
    let a = 0, m;
    while ((m = rx.exec(text))) { out.push({ s: text.slice(a, m.index), eol: m[0] }); a = m.index + m[0].length; }
    if (a < text.length || !out.length) out.push({ s: text.slice(a), eol: "" });
    return out;
  }
  function mergeQuoted(recs) {
    const odd = (s) => (s.match(/"/g) || []).length % 2;
    const out = [];
    for (let i = 0; i < recs.length; i++) {
      if (!odd(recs[i].s) || !/[,;\t]"|^"/.test(recs[i].s)) { out.push(recs[i]); continue; }
      let j = i, s = recs[i].s, ok = false;
      while (j + 1 < recs.length && j - i < 30) { s += recs[j].eol + recs[j + 1].s; j++; if (odd(recs[j].s)) { ok = true; break; } }
      if (ok) { out.push({ s, eol: recs[j].eol, more: j - i }); i = j; } else out.push(recs[i]);
    }
    return out;
  }
  const spread = (list, max) => { if (list.length <= max) return list; const k = list.length / max, o = []; for (let i = 0; i < max; i++) o.push(list[Math.floor(i * k)]); return o; };

  // 固定寬度：在一群等長的列裡找出每個欄位的起點
  function fixedColumns(lines, ruler) {
    const rows = spread(lines, 300).map((s) => { const c = []; for (let i = 0; i < s.length; i++) { c.push(s[i]); for (let w = ruler(s[i]); w > 1; w--) c.push(""); } return c; });
    const n = rows.length, W = Math.max.apply(null, rows.map((r) => r.length));
    const at = (r, p, w) => (p + w > r.length ? null : r.slice(p, p + w).join(""));
    const blank = (r, p) => p >= r.length || r[p] === " " || r[p] === "\u3000";
    const wide = (r, p) => p < r.length && (r[p] === "" || (r[p] !== undefined && r[p].charCodeAt(0) > 127));
    const cls = (r, p) => (blank(r, p) ? "s" : wide(r, p) ? "h" : /\d/.test(r[p]) ? "d" : "a");
    const segs = [], taken = new Array(W + 1).fill(false);
    const put = (s, e, type, sure) => { for (let i = s; i < e; i++) if (taken[i]) return false; for (let i = s; i < e; i++) taken[i] = true; segs.push({ s, e, type, sure }); return true; };
    const rate = (p, w, f, min) => {
      let ok = 0, use = 0;
      for (const r of rows) { const v = at(r, p, w); if (v === null || !v.trim()) continue; use++; if (f(v, r)) ok++; }
      return use >= Math.max(1, n * (min || 0.2)) ? ok / use : 0;
    };
    // 身分證
    for (let p = 0; p + 10 <= W; p++) {
      const like = rate(p, 10, (v) => ID.test(half(v).toUpperCase())), real = like >= 0.8 && rate(p, 10, idOk) >= (n < 4 ? 0.5 : 0.3);
      if ((real || like >= 0.95) && put(p, p + 10, "id", real)) p += 9; // 檢查碼不對的（打錯或自編的）也算，但標成請確認
    }
    // 某個位置開始是不是「新的一段」
    const edge = (p) => p === 0 || taken[p - 1] || rows.filter((r) => blank(r, p - 1)).length / n >= 0.3 || rows.filter((r) => cls(r, p) !== cls(r, p - 1) && !blank(r, p)).length / n >= 0.9;
    // 下一個非空白、而且前一格常常是空白的位置＝下一欄
    const until = (p, stop) => { let q = p + 1; while (q < W && !taken[q]) { if (stop(q)) break; q++; } return q; };
    // 地址、姓名：中文字開頭
    for (let p = 0; p < W; p++) {
      if (taken[p]) continue;
      const use = rows.filter((r) => !blank(r, p));
      if (use.length < Math.max(1, n * 0.2) || use.filter((r) => wide(r, p) && r[p] !== "").length / use.length < 0.8) continue;
      if (p > 0 && !taken[p - 1] && rows.filter((r) => wide(r, p - 1)).length / n > 0.1) continue;
      const next = (q) => { const u = rows.filter((r) => !blank(r, q)); return u.length >= n * 0.5 && rows.filter((r) => blank(r, q - 1)).length >= n * 0.6 || (u.length >= n * 0.9 && rows.filter((r) => !wide(r, q)).length === n && rows.filter((r) => wide(r, q - 1) || blank(r, q - 1)).length === n); };
      const e = until(p, next), vals = use.map((r) => r.slice(p, e).join("").trim());
      const score = (f) => vals.filter(f).length / vals.length;
      // 地址裡有數字，只有「前面是空白」才算下一欄
      const e2 = until(p, (q) => rows.filter((r) => !blank(r, q)).length >= n * 0.5 && rows.filter((r) => blank(r, q - 1)).length >= n * 0.6);
      if (use.filter((r) => isAddr(r.slice(p, e2).join("").trim())).length / use.length >= 0.5 && score(isName) < 0.6) { put(p, e2, "addr", true); p = e2 - 1; }
      else if (score(isName) >= 0.6) { put(p, e, "name", vals.length > 2); p = e - 1; }
    }
    // 電話
    const day7 = (v) => /^\d{7}$/.test(v) && !!dateOf(v);
    for (let p = 0; p + 9 <= W; p++) {
      if (taken[p]) continue;
      if (n >= 3 && [5, 6, 7, 8, 9].some((k) => p + k + 7 <= W && !taken[p + k] && rate(p + k, 7, day7, 0.8) === 1)) continue; // 09 開頭的病歷號黏著生日，看起來也像手機號碼
      if (rate(p, 10, (v) => /^09\d{8}$/.test(v)) >= 0.6 || (rate(p, 10, (v) => isPhone(v) && /^0/.test(v)) >= 0.8 && rate(p, 10, (v) => /^09\d{8}$/.test(v)) >= 0.3)) {
        const e = until(p, (q) => q - p >= 10 && rows.filter((r) => !blank(r, q)).length > n * 0.5);
        put(p, e, "phone", true);
        p = e - 1;
      }
    }
    // 日期
    for (let p = 0; p + 7 <= W; p++) {
      if (taken[p]) continue;
      for (const w of [8, 7]) {
        if (p + w > W) continue;
        const good = (v) => /^\d+$/.test(v) && !!dateOf(v) && (w === 7 || /^(19|20)/.test(v));
        if (rate(p, w, good, 0.5) < 0.95) continue;
        const ds = rows.map((r) => at(r, p, w)).filter((v) => v && good(v)).map(dateOf), ys = ds.map((d) => d.Y), lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
        const md = new Set(ds.map((d) => d.m)).size;
        if (hi > NOW + 1 || (n >= 6 && hi - lo >= 8 && md < 2)) continue;
        const birth = hi - lo >= 8 || lo <= NOW - 12;
        if (put(p, p + w, birth ? "birth" : null, birth ? hi - lo >= 8 : true)) { segs[segs.length - 1].date = !birth; p += w - 1; }
        break;
      }
    }
    // 其餘照空白和字元種類的變化切開
    const marks = new Set([0]);
    segs.forEach((g) => { marks.add(g.s); if (g.e < W) marks.add(g.e); });
    for (let p = 1; p < W; p++) {
      if (taken[p]) continue;
      const u = rows.filter((r) => !blank(r, p)).length;
      if (u >= n * 0.5 && rows.filter((r) => blank(r, p - 1)).length >= n * 0.95) marks.add(p);
      else if (rows.filter((r) => { const a = cls(r, p - 1), b = cls(r, p); return a !== b && (a === "h" || b === "h") && a !== "s" && b !== "s" && !(r[p] === ""); }).length >= n * 0.95) marks.add(p);
    }
    const cuts = Array.from(marks).sort((a, b) => a - b);
    return { cuts, segs };
  }

  function layoutText(lines, ruler, opt) {
    opt = opt || {};
    const all = [];
    lines.forEach((l, i) => { if (l.s.trim()) all.push(i); });
    const of = new Array(lines.length).fill(-1), groups = [], why = {};
    const plain = (note) => ({ groups: [], of, plain: true, why, note });
    if (opt.mode === "plain") return plain();
    const forced = opt.mode === "sep" ? opt.sep : null;
    const pop = new Map(), cand = new Map(), key = (s, n) => s + n;
    if (opt.mode !== "fixed") {
      for (const i of all) {
        const c = [];
        for (const sep of forced ? [forced] : SEPS) if (lines[i].s.indexOf(sep) >= 0) { const n = cutSep(lines[i].s, sep).length; if (n > 1) { c.push([sep, n]); pop.set(key(sep, n), (pop.get(key(sep, n)) || 0) + 1); } }
        cand.set(i, c);
      }
    }
    const buckets = new Map(), rest = [], min = all.length <= 3 ? 1 : 2;
    for (const i of all) {
      let best = null, top = 0;
      for (const [s, n] of cand.get(i) || []) { const p = pop.get(key(s, n)), sc = p * Math.log2(n + 0.5); if (sc > top) { top = sc; best = [s, n, p]; } }
      if (best && (best[2] >= min || forced) && !(best[1] === 2 && best[2] < all.length * 0.3)) { const k = key(best[0], best[1]); if (!buckets.has(k)) buckets.set(k, { kind: "sep", sep: best[0], n: best[1], idx: [] }); buckets.get(k).idx.push(i); }
      else rest.push(i);
    }
    // 沒有分隔符號的列：看總寬度
    const byW = new Map();
    if (opt.mode !== "sep") for (const i of rest) { const w = widthOf(lines[i].s, ruler); if (!byW.has(w)) byW.set(w, []); byW.get(w).push(i); }
    const recordish = (s) => !(all.length <= 3 ? /[。？！、，；：:=]/ : /[。？！]/).test(s) && (/\d{5}/.test(half(s)) || /\S {2,}\S/.test(s)) && widthOf(s, ruler) >= 15;
    const still = [];
    byW.forEach((idx, w) => {
      const r = idx.filter((i) => recordish(lines[i].s));
      if (r.length >= (all.length <= 3 ? 1 : 2) && r.length / idx.length > 0.6) buckets.set("w" + w, { kind: "fixed", w, idx });
      else still.push.apply(still, idx);
    });
    if (opt.mode === "sep") still.push.apply(still, rest);
    let made = 0;
    buckets.forEach((b) => { made += b.idx.length; });
    if (!opt.mode && made < all.length * 0.5) return plain("auto");
    // 同樣欄數但第一、二欄是「列別」的，再細分
    const list = [];
    buckets.forEach((b) => {
      b.idx.sort((x, y) => x - y);
      list.push.apply(list, splitByCode(b, lines, ruler));
    });
    // 去掉尾端空白、比較短的固定寬度列，併回前面格式
    const fixed = list.filter((g) => g.kind === "fixed").sort((a, b) => b.idx.length - a.idx.length), drop = new Set();
    const idAt = (s) => { const m = /[A-Z][1289A-D]\d{8}/i.exec(half(s)); return m ? widthOf(s.slice(0, m.index), ruler) : -1; };
    const join = (i) => {
      const s = lines[i].s, w = widthOf(s, ruler), a = idAt(s);
      return a < 0 ? null : fixed.find((g) => !drop.has(g) && g.w > w && g.idx.length >= 2 && idAt(lines[g.idx[0]].s) === a && (g.code === undefined || s.indexOf(g.code) === 0));
    };
    const joined = (i) => { const g = join(i); if (g) { g.short = (g.short || 0) + 1; g.idx.push(i); return true; } return false; };
    fixed.slice().reverse().forEach((g) => { if (g.idx.length < Math.max(3, all.length * 0.02)) { const t = g.idx.filter((i) => join(i) && join(i) !== g); if (t.length === g.idx.length) { drop.add(g); t.forEach(joined); } } });
    still.forEach((i) => { if (!joined(i)) why[i] = (cand.get(i) || []).length ? "欄數和其他列都不一樣" : "長度或內容和其他列都不一樣"; });
    list.filter((g) => !drop.has(g)).sort((a, b) => Math.min.apply(null, a.idx.slice(0, 1)) - Math.min.apply(null, b.idx.slice(0, 1))).forEach((g) => { g.idx.sort((x, y) => x - y); g.idx.forEach((i) => { of[i] = groups.length; }); groups.push(g); });
    groups.forEach((g, k) => finishGroup(g, k, lines, ruler));
    return { groups, of, plain: false, why };
  }
  function splitByCode(b, lines, ruler) {
    const sigOf = (idx) => {
      if (b.kind === "sep") { const rows = spread(idx, 300).map((i) => cutSep(lines[i].s, b.sep)); return Array.from({ length: b.n }, (_, c) => profile(rows.map((r) => (r[c] || {}).t || ""), false)).map((p) => p.type || (p.date ? "d" : "")).join(); }
      return fixedColumns(idx.map((i) => lines[i].s), ruler).segs.map((g) => g.s + ":" + (g.type || "d")).sort().join();
    };
    const tryKey = (f) => {
      const m = new Map();
      for (const i of b.idx) { const k = f(lines[i].s); if (k === null) return null; if (!m.has(k)) m.set(k, []); m.get(k).push(i); if (m.size > 6) return null; }
      if (m.size < 2 || Array.from(m.values()).some((v) => v.length < 2)) return null;
      const sigs = Array.from(m.values()).map(sigOf);
      return new Set(sigs).size > 1 ? m : null;
    };
    const keys = b.kind === "sep" ? [0, 1, 2].map((c) => (s) => { const v = ((cutSep(s, b.sep)[c] || {}).t || "").replace(/[\s"]/g, ""); return v.length <= 3 ? v : null; }) : [(s) => s[0], (s) => s.slice(0, 2)];
    for (const f of keys) {
      const m = tryKey(f);
      if (m) return Array.from(m.keys()).map((k) => Object.assign({}, b, { idx: m.get(k), code: k }));
    }
    return [b];
  }
  function finishGroup(g, k, lines, ruler) {
    g.name = "格式 " + (k + 1);
    const body = g.idx.map((i) => lines[i].s);
    if (g.kind === "sep") {
      g.how = "用" + SEPNAME[g.sep] + "分隔，" + g.n + " 欄";
      const rows = spread(g.idx, 600).map((i) => cutSep(lines[i].s, g.sep)), first = cutSep(body[0], g.sep).map((c) => c.t);
      g.head = looksHeader(first.map((t) => t.replace(/"/g, "")));
      if (g.head) g.headRow = g.idx[0];
      g.cols = Array.from({ length: g.n }, (_, c) => columnFrom(g.head ? first[c].replace(/["\s]/g, "") : "", rows.slice(g.head ? 1 : 0).map((r) => (r[c] || {}).t || "")));
      const w0 = widthOf(body[0], ruler);
      g.keep = body.length >= 3 && body.every((s) => widthOf(s, ruler) === w0) && body.some((s) => / {2,}/.test(s));
    } else {
      g.keep = true;
      if (!g.cuts) { const f = fixedColumns(body.filter((s) => widthOf(s, ruler) === g.w).concat(body.length ? [] : body), ruler); g.cuts = f.cuts; g.segs = f.segs; }
      g.how = "固定寬度，每列 " + g.w + " 格" + (g.short ? "（" + g.short + " 列尾端較短）" : "");
      const rows = spread(body, 600).map((s) => cutFixed(s, g.cuts, ruler)), first = rows[0].map((c) => c.t);
      g.head = first.filter((t) => headerType(t)).length >= 2 && looksHeader(first);
      if (g.head) g.headRow = g.idx[0];
      g.cols = g.cuts.map((c, i) => {
        const hit = (g.segs || []).find((q) => q.s === c), vals = rows.slice(g.head ? 1 : 0).map((r) => r[i].t), end = g.cuts[i + 1] || g.w;
        if (hit) return { name: "", type: hit.type, sure: hit.sure, from: "內容", date: hit.date, at: [c, end] };
        return Object.assign(columnFrom(g.head ? first[i].trim() : "", vals), { at: [c, end] });
      });
    }
    relate(g.cols, spread(g.idx.slice(g.head ? 1 : 0), 600).map((i) => (g.kind === "sep" ? cutSep(lines[i].s, g.sep) : cutFixed(lines[i].s, g.cuts, ruler)).map((c) => c.t.replace(/["=]/g, ""))));
    g.cols.forEach((c, i) => { c.c = i; });
    if (g.code !== undefined) g.how += "，列別「" + g.code + "」";
  }

  // 使用者改過的格式：換切法後重新整理欄位
  function regroup(doc, k, change) {
    const g = doc.groups[k];
    if (change.cuts) { g.cuts = Array.from(new Set([0].concat(change.cuts.filter((x) => x > 0 && x < g.w)))).sort((a, b) => a - b); const old = g.segs || []; g.segs = old.filter((q) => g.cuts.indexOf(q.s) >= 0 && (g.cuts[g.cuts.indexOf(q.s) + 1] || g.w) === q.e); }
    if (change.sep) {
      const n = {}; g.idx.forEach((i) => { const c = cutSep(doc.lines[i].s, change.sep).length; n[c] = (n[c] || 0) + 1; });
      const top = +Object.keys(n).sort((a, b) => n[b] - n[a])[0];
      g.kind = "sep"; g.sep = change.sep; g.n = top;
      delete g.cuts; delete g.segs;
    }
    if (change.fixed) { const w = {}; g.idx.forEach((i) => { const c = widthOf(doc.lines[i].s, doc.ruler); w[c] = (w[c] || 0) + 1; }); g.kind = "fixed"; g.w = Math.max.apply(null, Object.keys(w).map(Number)); delete g.cuts; delete g.segs; g.short = 0; }
    finishGroup(g, k, doc.lines, doc.ruler);
    doc.refresh();
  }

  function textDoc(bytes, opt) {
    opt = opt || {};
    const f = openText(bytes, opt.enc, opt.special), lines = mergeQuoted(splitRecords(f.text));
    let rulerName = f.enc === "big5" ? "byte5" : "byte8";
    if (opt.ruler) rulerName = opt.ruler;
    else if (f.enc !== "big5") { // UTF-8 的固定寬度可能用 Big5 位元組、UTF-8 位元組或字數計算，挑最整齊的
      const ls = spread(lines.filter((l) => l.s.trim()), 400), score = (r) => { const m = {}; ls.forEach((l) => { const w = widthOf(l.s, RULER[r]); m[w] = (m[w] || 0) + 1; }); return Object.keys(m).length; };
      const s = ["byte5", "byte8", "char"].map((r) => [score(r), r]).sort((a, b) => a[0] - b[0]);
      rulerName = s[0][1];
    }
    const ruler = RULER[rulerName], doc = { kind: "text", file: f, lines, ruler, rulerName, notes: [], lineNo: [] };
    let no = 1;
    lines.forEach((l) => { doc.lineNo.push(no); no += 1 + (l.more || 0); });
    Object.assign(doc, layoutText(lines, ruler, opt));
    if (f.bad > 0.1) doc.notes.push("用 Big5 讀這個檔案時有不少字認不出來，請確認編碼有沒有選對。");
    const seen = new Set(); // 使用者看過、指定成一般文字的列
    doc.refresh = () => {
      doc.rows = lines.map((l, i) => {
        const g = doc.of[i], G = doc.groups[g], row = { g: g >= 0 ? g : -1, loc: "第 " + doc.lineNo[i] + " 列" };
        let cells;
        if (G) {
          cells = G.kind === "sep" ? cutSep(l.s, G.sep) : cutFixed(l.s, G.cuts, ruler);
          if (G.kind === "sep" && cells.length !== G.n) row.odd = "欄數和這個格式不同";
          if (cells.off) row.odd = "欄位切在中文字中間，位置可能對不齊";
          if (G.headRow === i) row.head = true;
          row.keep = G.keep;
        } else { cells = [{ o: 0, t: l.s }]; row.keep = !doc.plain; if (!doc.plain && l.s.trim() && !seen.has(i)) row.odd = doc.why[i] || "看不出格式"; }
        cells.forEach((c, k) => { c.c = k; });
        row.cells = cells;
        return row;
      });
      doc.groups.forEach((G, g) => { // 身分證欄位的內容不像身分證，多半是格式判斷錯了
        const c = G.cols.findIndex((q) => q.type === "id");
        if (c < 0) return;
        G.idx.forEach((i) => { const r = doc.rows[i], v = r.cells[c] ? norm(r.cells[c].t.replace(/["=]/g, "")) : ""; if (!r.head && !r.odd && v && !NONE.test(v) && !ID.test(v)) r.odd = "身分證欄位的內容不像身分證"; });
      });
    };
    doc.assign = (i, g) => { // 手動指定某些列的格式
      const old = doc.of[i];
      if (old >= 0) doc.groups[old].idx = doc.groups[old].idx.filter((x) => x !== i);
      doc.of[i] = g;
      if (g < 0) seen.add(i); else seen.delete(i);
      if (g >= 0) { doc.groups[g].idx.push(i); doc.groups[g].idx.sort((a, b) => a - b); }
    };
    doc.refresh();
    doc.build = (edits) => {
      const units = [], out = [];
      lines.forEach((l, i) => {
        const ed = edits.get(i);
        let s = l.s;
        const items = [];
        if (ed) {
          let shift = 0;
          for (const [ci, list] of ed) {
            const c = doc.rows[i].cells[ci];
            for (const x of list) {
              const a = c.o + x.s + shift, fresh = x.text;
              s = s.slice(0, a) + fresh + s.slice(a + (x.e - x.s));
              items.push([0, a, fresh.length, x.map]);
              shift += fresh.length - (x.e - x.s);
            }
          }
        }
        units.push({ cells: [s], items });
        out.push(s, l.eol);
      });
      const r = f.encode(out.join(""));
      if (r.lost) doc.lost = r.lost;
      return { bytes: r.bytes, units };
    };
    doc.units = () => lines.map((l) => ({ cells: [l.s] }));
    doc.rebuild = (cells) => f.encode(lines.map((l, i) => (cells[i] ? cells[i][0].t : l.s) + l.eol).join("")).bytes;
    return doc;
  }

  /* ───── Office 檔（xlsx、docx）：直接改裡面的 XML，樣式不動 ───── */
  const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
  const unesc = (s) => (s.indexOf("&") < 0 ? s : s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (a, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] || a)));
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
  const attr = (s, n) => { const m = new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? unesc(m[1] !== undefined ? m[1] : m[2]) : null; };
  const u8 = (s) => new TextEncoder().encode(s), str = (u) => new TextDecoder("utf-8").decode(u);
  const colNo = (ref) => { let n = 0; for (const c of ref.replace(/[^A-Z]/gi, "").toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  const colName = (n) => { let s = ""; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

  function unzip(bytes) {
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Oops("這是舊版的 Office 檔，或是設了開啟密碼。請先在 Excel 或 Word 另存成沒有密碼的 .xlsx 或 .docx。");
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Oops("這個檔案的內容和副檔名不符，打不開。");
    try { return fflate.unzipSync(bytes); } catch (e) { throw new Oops("這個檔案可能損壞了，打不開。"); }
  }

  function officeDoc(bytes, kind) {
    const zip = unzip(bytes), xml = {}, doc = { kind, notes: [], groups: [], rows: [], special: [] };
    const part = (n) => { if (xml[n] === undefined) xml[n] = zip[n] ? str(zip[n]) : ""; return xml[n]; };
    const names = Object.keys(zip);
    const media = names.filter((n) => /\/media\//.test(n)).length, emb = names.filter((n) => /\/embeddings\//.test(n)).length;
    if (media) doc.notes.push("檔案裡有 " + media + " 張圖片。圖片裡的字不會處理，請自己看過。");
    if (emb) doc.notes.push("檔案裡嵌了 " + emb + " 個其他檔案，裡面的內容不會處理，請先刪掉再轉。");
    if (names.some((n) => /vbaProject/.test(n))) doc.notes.push("檔案裡有巨集，巨集的內容不會處理。");
    const slot = (p, s, e, extra) => Object.assign({ p, s, e, text: unesc(part(p).slice(s, e)) }, extra);
    const cellOf = (slots, c, more) => Object.assign({ c: c || 0, slots, t: slots.map((x) => x.text).join("") }, more);
    const push = (loc, cells, more) => { if (cells.some((c) => c.t.trim())) doc.rows.push(Object.assign({ g: -1, loc, cells }, more)); };
    // 段落式的內容：w:p、a:p、註解
    const paragraphs = (p, loc, rxPara, rxText) => {
      const s = part(p), rx = new RegExp(`<(?:${rxPara})(?=[\\s>])[^>]*?(?<!/)>`.replace("(?<!/)", ""), "g");
      const tok = new RegExp(`<(/?)(?:(${rxPara})|(${rxText}))((?:\\s[^>]*?)?)(/?)>`, "g");
      void rx;
      let m, cur = null, open = null;
      while ((m = tok.exec(s))) {
        const close = m[1] === "/", self = m[5] === "/";
        if (m[2]) { if (close) { if (cur && cur.length) push(loc, [cellOf(cur)]); cur = null; } else if (!self) cur = []; }
        else if (!close && !self) open = tok.lastIndex;
        else if (close && open !== null) { const x = slot(p, open, m.index); if (cur) cur.push(x); else push(loc, [cellOf([x])]); open = null; }
      }
    };
    const attrs = (p, loc, rx, force) => { // rx 的第一組是屬性值前面的字
      const s = part(p);
      let m;
      rx.lastIndex = 0;
      while ((m = rx.exec(s))) { const a = m.index + m[1].length; push(loc, [cellOf([slot(p, a, a + m[2].length)], 0, { force })]); }
    };
    doc.zip = zip; doc.part = part; doc.names = names; doc.slot = slot; doc.cellOf = cellOf; doc.push = push; doc.paragraphs = paragraphs; doc.attrs = attrs;
    if (kind === "xlsx") readSheets(doc); else readWord(doc);
    // 作者等檔案資訊
    if (zip["docProps/core.xml"]) {
      paragraphs("docProps/core.xml", "檔案資訊", "x-none", "dc:creator|cp:lastModifiedBy|dc:title|dc:subject|dc:description|cp:keywords|cp:category");
      doc.rows.forEach((r) => { if (r.loc === "檔案資訊") { const s = r.cells[0].slots[0]; if (/(creator|lastModifiedBy)[^>]*>$/.test(part(s.p).slice(Math.max(0, s.s - 80), s.s))) r.cells[0].force = "name"; } });
    }
    if (zip["docProps/app.xml"]) { const n = doc.rows.length; paragraphs("docProps/app.xml", "檔案資訊", "x-none", "Manager"); for (let i = n; i < doc.rows.length; i++) doc.rows[i].cells[0].force = "name"; }
    if (zip["docProps/custom.xml"]) paragraphs("docProps/custom.xml", "檔案資訊", "x-none", "vt:lpwstr|vt:lpstr");
    doc.refresh = () => {};
    doc.build = (edits) => {
      const cut = {}, units = [], used = new Set();
      const splice = (p, s, e, text) => (cut[p] = cut[p] || []).push([s, e, text]);
      doc.rows.forEach((row, i) => {
        const ed = edits.get(i), items = [], texts = row.cells.map((c) => c.t);
        row.cells.forEach((c, ci) => {
          const list = ed && ed.get(ci);
          if (!list || !list.length) { if (c.si !== undefined) used.add(c.si); return; }
          let t = c.t, shift = 0;
          for (const x of list) { const a = x.s + shift; t = t.slice(0, a) + x.text + t.slice(a + x.e - x.s); items.push([ci, a, x.text.length, x.map]); shift += x.text.length - (x.e - x.s); }
          texts[ci] = t;
          if (c.x) splice(c.p, c.s, c.e, doc.writeCell(c, t, list.length === 1 && list[0].s === 0 && list[0].e === c.t.length ? list[0] : null));
          else spliceSlots(c, list, splice);
        });
        units.push({ cells: texts, items });
      });
      if (kind === "xlsx") scrubShared(doc, used, splice);
      const out = {};
      doc.out = {};
      names.forEach((n) => {
        let u = zip[n];
        if (cut[n]) {
          const s = part(n), parts = [];
          let a = 0;
          cut[n].sort((x, y) => x[0] - y[0]).forEach(([b, e, t]) => { parts.push(s.slice(a, b), t); a = e; });
          parts.push(s.slice(a));
          doc.out[n] = parts.join("");
          u = u8(doc.out[n]);
        }
        out[n] = /\.(png|jpe?g|gif|webp|mp4|zip)$/i.test(n) ? [u, { level: 0 }] : u;
      });
      return { bytes: fflate.zipSync(out, { level: 6 }), units };
    };
    doc.units = () => doc.rows.map((r) => ({ cells: r.cells.map((c) => c.t) }));
    return doc;
  }
  function spliceSlots(c, list, splice) {
    const at = [];
    let n = 0;
    c.slots.forEach((x) => { at.push(n); n += x.text.length; });
    const fresh = c.slots.map((x) => x.text), touched = new Set();
    list.slice().reverse().forEach((x) => {
      let put = false;
      // 先決定新字放在哪一段：第一個碰到的可編輯段
      c.slots.forEach((sl, k) => {
        const a = Math.max(x.s, at[k]) - at[k], b = Math.min(x.e, at[k] + sl.text.length) - at[k];
        if (a >= b) return;
        touched.add(k);
        if (sl.fixed) { fresh[k] = ""; return; }
        fresh[k] = fresh[k].slice(0, a) + (put ? "" : x.text) + fresh[k].slice(b);
        put = true;
      });
    });
    touched.forEach((k) => {
      const sl = c.slots[k];
      if (sl.fixed) splice(sl.p, sl.s, sl.e, "");
      else if (sl.tag !== undefined) splice(sl.p, sl.tag, sl.e, sl.open.replace(/\s+xml:space="[^"]*"/, "").replace(/>$/, ' xml:space="preserve">') + esc(fresh[k]));
      else splice(sl.p, sl.s, sl.e, esc(fresh[k]));
    });
  }

  /* Excel */
  function dateStyles(s) {
    const custom = {}, out = [];
    let m, rx = /<(?:\w+:)?numFmt\s([^>]*)>/g;
    while ((m = rx.exec(s))) custom[attr(m[1], "numFmtId")] = attr(m[1], "formatCode") || "";
    const xfs = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(s);
    rx = /<(?:\w+:)?xf\s([^>]*)>/g;
    if (xfs) while ((m = rx.exec(xfs[0]))) {
      const id = +attr(m[1], "numFmtId"), code = custom[id];
      out.push(code !== undefined ? /[yde]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) && !/General/i.test(code) && !/0\.?0*E/i.test(code) : (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58));
    }
    return out;
  }
  const serialToDate = (v, d1904) => { const d = new Date(Math.round((Math.floor(+v) - (d1904 ? 24107 : 25569)) * 864e5)); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1, 2) + "-" + pad(d.getUTCDate(), 2); };
  const dateToSerial = (s, d1904) => { const d = dateOf(s); return Math.round(Date.UTC(d.Y, d.m - 1, d.d) / 864e5) + (d1904 ? 24107 : 25569); };
  function readSheets(doc) {
    const { zip, part, names } = doc;
    const wb = part("xl/workbook.xml"), rels = {}, d1904 = /date1904\s*=\s*"(1|true)"/.test(wb);
    let m, rx = /<Relationship\s([^>]*)>/g;
    while ((m = rx.exec(part("xl/_rels/workbook.xml.rels")))) rels[attr(m[1], "Id")] = attr(m[1], "Target").replace(/^\/?(xl\/)?/, "xl/");
    if (!wb) throw new Oops("這不是 Excel 的 .xlsx 檔。");
    const shared = [], ss = names.find((n) => /^xl\/sharedStrings\.xml$/i.test(n));
    if (ss) { rx = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g; while ((m = rx.exec(part(ss)))) shared.push(inner(m[1] || "")); }
    doc.ss = ss;
    doc.d1904 = d1904;
    const isDate = dateStyles(part("xl/styles.xml"));
    doc.sheets = [];
    rx = /<(?:\w+:)?sheet\s([^>]*)>/g;
    const list = [];
    while ((m = rx.exec(wb))) list.push({ name: attr(m[1], "name"), p: rels[attr(m[1], "r:id")], hidden: /state\s*=\s*"(hidden|veryHidden)"/.test(m[1]) });
    list.forEach((sh) => {
      if (!sh.p || !zip[sh.p] || !/worksheets\//.test(sh.p)) return;
      const s = part(sh.p), rows = [], rr = /<((?:\w+:)?)row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1row>)/g;
      let no = 0;
      while ((m = rr.exec(s))) {
        no = +(attr(m[2], "r") || no + 1);
        if (!m[3]) continue;
        const base = m.index + m[0].length - m[3].length - (m[1].length + 6), cells = [], rc = /<((?:\w+:)?)c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g;
        let k, c = -1;
        while ((k = rc.exec(m[3]))) {
          const ref = attr(k[2], "r");
          c = ref ? colNo(ref) : c + 1;
          if (k[3] === undefined) continue;
          const t = attr(k[2], "t") || "n", v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(k[3]), f = /<(?:\w+:)?f\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?f>)/.exec(k[3]);
          const cell = { x: 1, c, p: sh.p, s: base + k.index, e: base + k.index + k[0].length, ns: k[1], at: k[2], f: f ? f[0] : "", raw: v ? unesc(v[1]) : "" };
          if (t === "s") { cell.t = shared[+cell.raw] || ""; cell.si = +cell.raw; }
          else if (t === "inlineStr") cell.t = inner(k[3]);
          else if (t === "str") cell.t = cell.raw;
          else if (t === "n") {
            cell.t = cell.raw;
            if (cell.raw !== "") { cell.num = true; if (isDate[+attr(k[2], "s") || 0] && +cell.raw > 0 && +cell.raw < 2958466) { cell.date = true; cell.t = serialToDate(cell.raw, d1904); } else if (/e/i.test(cell.raw) && Number.isSafeInteger(+cell.raw)) cell.t = String(+cell.raw); }
          } else continue;
          if (cell.t !== "") cells.push(cell);
        }
        if (cells.length) rows.push({ g: -1, loc: "「" + sh.name + "」第 " + no + " 列", no, cells });
      }
      doc.sheets.push({ name: sh.name, rows });
      tables(doc, rows, "「" + sh.name + "」" + (sh.hidden ? "（隱藏）" : ""), (c) => colName(c) + " 欄");
      rows.forEach((r) => doc.rows.push(r));
      // 頁首頁尾、下拉選單、含文字的公式
      doc.paragraphs(sh.p, "「" + sh.name + "」頁首頁尾", "x-none", "oddHeader|oddFooter|evenHeader|evenFooter|firstHeader|firstFooter");
      doc.paragraphs(sh.p, "「" + sh.name + "」下拉選單", "x-none", "formula1|formula2|formula");
    });
    names.forEach((n) => {
      if (/^xl\/(comments\d*|comments\/.*)\.xml$|^xl\/threadedComments\//.test(n)) { doc.paragraphs(n, "註解", "comment|threadedComment", "t|text(?=>[^<])"); doc.paragraphs(n, "註解作者", "x-none", "author"); }
      else if (/^xl\/persons\//.test(n)) doc.attrs(n, "註解作者", /(<person\s[^>]*?displayName=")([^"]+)/g, "name");
      else if (/^xl\/(drawings|charts|diagrams)\/[^_].*\.xml$/.test(n)) { doc.paragraphs(n, "圖形或圖表文字", "a:p", "a:t"); doc.paragraphs(n, "圖表文字", "x-none", "c:v"); }
      else if (/^xl\/externalLinks\/[^_]/.test(n)) { doc.paragraphs(n, "外部連結的快取", "x-none", "v"); }
      else if (/^xl\/worksheets\/_rels\//.test(n)) doc.attrs(n, "超連結", /(Target=")((?:mailto|tel):[^"]+)/g);
    });
    pivots(doc);
    doc.sheets.forEach((sh) => { if (scan(sh.name, { id: 1, phone: 1 }).length || isName(sh.name)) doc.notes.push("工作表名稱「" + sh.name + "」看起來有個資。工具不改工作表名稱，請自己在 Excel 改名。"); });
    doc.sheetNames = doc.sheets.map((s) => s.name);
    doc.writeCell = (c, t, one) => {
      const n = c.ns, base = c.at.replace(/\s(?:t|cm|vm|ph)\s*=\s*"[^"]*"/g, "").replace(/\s+$/, "");
      if (one && one.raw !== undefined && one.raw !== "") return `<${n}c${base}>${c.f}<${n}v>${esc(String(one.raw))}</${n}v></${n}c>`;
      if (one && !one.asText && c.date && dateOf(t)) return `<${n}c${base}>${c.f}<${n}v>${dateToSerial(t, d1904)}</${n}v></${n}c>`;
      if (one && !one.asText && c.num && !c.date && /^[1-9]\d{0,14}$/.test(t)) return `<${n}c${base}>${c.f}<${n}v>${t}</${n}v></${n}c>`;
      if (c.f) return `<${n}c${base} t="str">${c.f}<${n}v>${esc(t)}</${n}v></${n}c>`;
      return `<${n}c${base} t="inlineStr"><${n}is><${n}t xml:space="preserve">${esc(t)}</${n}t></${n}is></${n}c>`;
    };
  }
  const inner = (s) => { let o = "", m; const rx = /<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g; s = s.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ""); while ((m = rx.exec(s))) o += unesc(m[1] || ""); return o.replace(/_x000D_/g, ""); };
  function scrubShared(doc, used, splice) { // 換掉之後，沒人用的舊字串也要清空，不然原始資料還留在檔案裡
    if (!doc.ss) return;
    const s = doc.part(doc.ss), rx = /<((?:\w+:)?)si\b[^>]*?(?:\/>|>[\s\S]*?<\/\1si>)/g;
    let m, i = 0;
    while ((m = rx.exec(s))) { if (!used.has(i)) splice(doc.ss, m.index, m.index + m[0].length, `<${m[1]}si><${m[1]}t></${m[1]}t></${m[1]}si>`); i++; }
  }
  function pivots(doc) {
    const defs = doc.names.filter((n) => /pivotCacheDefinition\d*\.xml$/.test(n));
    if (!defs.length) return;
    doc.notes.push("檔案裡有樞紐分析表，它會另外存一份原始資料。工具已經一起換，但請打開檔案按「重新整理」並再看一次。");
    defs.forEach((n) => {
      const s = doc.part(n), rx = /<cacheField\s([^>]*)>([\s\S]*?)<\/cacheField>/g, types = [];
      let m;
      while ((m = rx.exec(s))) {
        const t = headerType(attr(m[1], "name") || ""), base = m.index + m[0].indexOf(">") + 1, r2 = /(<[sn]\s[^>]*?v=")([^"]*)"/g;
        types.push(t);
        let k;
        while ((k = r2.exec(m[2]))) { const a = base + k.index + k[1].length; doc.push("樞紐分析表快取", [doc.cellOf([doc.slot(n, a, a + k[2].length)], 0, { force: t && t !== "birth" ? t : undefined })]); }
      }
      const rec = n.replace("Definition", "Records");
      if (!doc.zip[rec]) return;
      const q = doc.part(rec), rr = /<r>([\s\S]*?)<\/r>/g;
      while ((m = rr.exec(q))) {
        const base = m.index + 3, ch = /<(\w)\b([^>]*?)\/?>/g;
        let k, i = 0;
        while ((k = ch.exec(m[1]))) { const v = /(\sv=")([^"]*)"/.exec(k[2]); if (v && /[sn]/.test(k[1])) { const a = base + k.index + 1 + k[1].length + v.index + v[1].length; doc.push("樞紐分析表快取", [doc.cellOf([doc.slot(rec, a, a + v[2].length)], 0, { force: types[i] && types[i] !== "birth" ? types[i] : undefined })]); } i++; }
      }
    });
  }
  // 把一堆列整理成「表格」：找標題列，沒有標題就看內容
  function tables(doc, rows, name, colTitle) {
    const heads = [];
    // 「姓名｜王小明｜電話｜09…」這種左標題右內容的表單，不當成一欄一欄的表格
    const pairs = rows.filter((r) => r.cells.some((c, i) => i + 1 < r.cells.length && headerType(c.t) && !labelish(r.cells[i + 1].t))).length;
    if (pairs >= rows.length * 0.4 && !(rows[0] && looksHeader(rows[0].cells.map((c) => c.t)) && rows[0].cells.length > 1)) return;
    rows.forEach((r, i) => {
      const t = r.cells.map((c) => c.t), h = looksHeader(t);
      if (!h) return;
      if (r.cells.length === 1) { const nx = rows[i + 1], under = nx && nx.cells.find((c) => c.c === r.cells[0].c); if (!under || labelish(under.t)) return; }
      if (r.cells.some((c) => c.num && !c.date)) return;
      heads.push(i);
    });
    const starts = heads.length ? heads : rows.length >= 2 && rows.some((r) => r.cells.length > 1) ? [-1] : [];
    let prev = "";
    starts.forEach((h, k) => {
      const sig = h >= 0 ? rows[h].cells.map((c) => c.c + c.t).join("|") : "", end = k + 1 < starts.length ? starts[k + 1] : rows.length;
      const g = doc.groups.length;
      if (k && sig === prev) { rows[h].g = g - 1; rows[h].head = true; for (let i = h + 1; i < end; i++) rows[i].g = g - 1; return; } // 分頁重複的標題
      prev = sig;
      const G = { name: name + (starts.length > 1 && k ? "第 " + rows[h].no + " 列起" : ""), how: h >= 0 ? "標題在第 " + rows[h].no + " 列" : "沒有標題列，依內容判斷", kind: "table", head: h >= 0, cols: [], keep: false };
      const vals = new Map();
      if (h >= 0) { rows[h].g = g; rows[h].head = true; rows[h].cells.forEach((c) => vals.set(c.c, [])); }
      let ends = end;
      for (let i = h + 1; i < end; i++) { rows[i].g = g; rows[i].cells.forEach((c) => { if (!vals.has(c.c)) vals.set(c.c, []); vals.get(c.c).push(c.t); }); }
      void ends;
      Array.from(vals.keys()).sort((a, b) => a - b).forEach((c) => {
        const hc = h >= 0 ? rows[h].cells.filter((x) => x.c === c).map((x) => x.t.trim()).join("") : "";
        G.cols.push(Object.assign(columnFrom(hc, vals.get(c)), { c, title: colTitle(c) }));
      });
      relate(G.cols, rows.slice(h + 1, end).slice(0, 600).map((r) => G.cols.map((c) => { const x = r.cells.find((q) => q.c === c.c); return x ? x.t : ""; })));
      if (h < 0 && !G.cols.some((c) => c.type)) { rows.forEach((r) => { r.g = -1; }); return; }
      doc.groups.push(G);
    });
  }

  /* Word */
  function readWord(doc) {
    const { part, names, zip } = doc;
    if (!zip["word/document.xml"]) throw new Oops("這不是 Word 的 .docx 檔。");
    const TOK = /<(\/?)w:(p|t|delText|tab|br|cr|noBreakHyphen|tbl|tr|tc|gridSpan|instrText)(?=[\s\/>])([^>]*?)(\/?)>/g;
    const walk = (p, loc) => {
      const s = part(p), paras = [], tbl = [];
      let m, open = null, count = 0, line = 0;
      TOK.lastIndex = 0;
      const cur = () => paras[paras.length - 1];
      const done = (cell, T) => {
        if (!cell.t.trim()) return;
        if (T) { cell.c = T.col; T.row.cells.push(cell); } else doc.push(loc + "第 " + line + " 段", [cell]);
      };
      while ((m = TOK.exec(s))) {
        const close = m[1] === "/", tag = m[2], self = m[4] === "/", T = tbl[tbl.length - 1];
        if (tag === "tbl") {
          if (close) { const t = tbl.pop(); if (t) { count++; const rows = t.rows.filter((r) => r.cells.length); rows.forEach((r) => { r.g = -1; r.loc = loc + "表格 " + count + " 第 " + r.no + " 列"; }); tables(doc, rows, loc + "表格 " + count, (c) => "第 " + (c + 1) + " 欄"); rows.forEach((r) => doc.rows.push(r)); } }
          else if (!self) tbl.push({ rows: [], row: null, col: 0, span: 1, depth: paras.length });
        } else if (tag === "tr" && T) { if (!close) { T.row = { cells: [], no: T.rows.length + 1 }; T.rows.push(T.row); T.next = 0; } }
        else if (tag === "tc" && T) { if (!close) { T.col = T.next; T.span = 1; } else T.next = T.col + T.span; }
        else if (tag === "gridSpan" && T) T.span = +attr(m[3], "w:val") || 1;
        else if (tag === "p") {
          if (close) { const q = paras.pop(); if (q && q.length) { if (!T) line++; const c = doc.cellOf(q); done(c, T && T.row && T.depth === paras.length ? T : null); } else if (!T) line++; }
          else if (!self) paras.push([]);
          else if (!T) line++;
        } else if (tag === "tab" || tag === "br" || tag === "cr" || tag === "noBreakHyphen") { if (!close && cur()) cur().push({ p, s: m.index, e: TOK.lastIndex, text: tag === "tab" ? "\t" : tag === "noBreakHyphen" ? "-" : "\n", fixed: true }); }
        else if (!close && !self) open = { at: TOK.lastIndex, tag: m.index, open: m[0], kind: tag };
        else if (close && open) {
          const x = doc.slot(p, open.at, m.index, { tag: open.tag, open: open.open });
          if (tag === "t" && cur()) cur().push(x); else doc.push(loc + (tag === "instrText" ? "功能變數" : "已刪除的文字（追蹤修訂）"), [doc.cellOf([x])]);
          open = null;
        }
      }
    };
    walk("word/document.xml", "");
    const extra = [[/^word\/header\d*\.xml$/, "頁首"], [/^word\/footer\d*\.xml$/, "頁尾"], [/^word\/footnotes\.xml$/, "註腳"], [/^word\/endnotes\.xml$/, "章節附註"], [/^word\/comments\.xml$/, "註解"], [/^word\/glossary\/document\.xml$/, "建置組塊"]];
    names.forEach((n) => {
      const x = extra.find((q) => q[0].test(n));
      if (x) walk(n, x[1]);
      if (/^word\/(charts|diagrams|drawings)\/[^_].*\.xml$/.test(n)) { doc.paragraphs(n, "圖表文字", "a:p", "a:t"); doc.paragraphs(n, "圖表文字", "x-none", "c:v"); }
      if (/^word\/.*\.xml$/.test(n) && /author="/.test(part(n))) doc.attrs(n, "修訂或註解作者", /(\sw(?:15)?:author=")([^"]+)/g, "name");
      if (/^word\/comments\.xml$/.test(n)) doc.attrs(n, "修訂或註解作者", /(\sw:initials=")([^"]{2,})/g);
      if (/^word\/_rels\//.test(n)) doc.attrs(n, "超連結", /(Target=")((?:mailto|tel):[^"]+)/g);
    });
    // 換掉畫面上的文字之後，文字方塊的備用版本也在同一份文件裡，會一起處理
    doc.special = [];
  }

  /* ───── 代號簿：同一個人用同一個號碼 ───── */
  const CODE = { name: "個案", id: "身分證", chart: "病歷", birth: "生日", phone: "電話", addr: "地址", bed: "床位" };
  const LET = { name: "N", id: "D", chart: "C", birth: "B", phone: "T", addr: "A", bed: "R" };
  const F1 = "王林陳李張黃吳劉蔡楊許鄭謝洪郭邱曾廖賴徐周葉蘇莊呂江何蕭羅高", F2 = "小大阿一二三四五六七八九十", F3 = "明美華芳強玲傑芬豪娟偉珍雄惠宏雲龍秀雯文民英德花福春來夏秋冬";
  function fakeName(len, k) {
    const a = F1.length, b = F2.length, c = F3.length;
    if (len === 2) { if (k >= a * c) return null; return F1[k % a] + F3[(Math.floor(k / a) + k) % c]; }
    if (len > 4 || len < 2) len = 3;
    const max = a * b * c;
    if (len === 3) { if (k >= max) return null; const i = k % a, j = Math.floor(k / a) % c, y = Math.floor(k / (a * c)); return F1[i] + F2[y] + F3[(i + j) % c]; }
    if (k >= max * a) return null;
    const lead = F1[(Math.floor(k / max) + k + 7) % a], r = fakeName(3, k % max);
    return lead + r;
  }
  const b26 = (n) => { let s = ""; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const keyOf = (type, raw) => {
    const s = norm(raw);
    if (type === "phone") return digits(s).replace(/^886/, "0").replace(/^00/, "0").replace(/^9(\d{8})$/, "09$1");
    if (type === "birth") { const d = dateOf(raw); return d ? d.Y + "-" + d.m + "-" + d.d : s; }
    if (type === "name") return isHan(s[0] || "") ? s.replace(/\s/g, "") : s.replace(/\s+/g, " ");
    if (type === "addr") return s.replace(/\s/g, "").replace(/台/g, "臺");
    if (type === "chart" && /^0+\d{3,}$/.test(s)) return s.replace(/^0+(?=\d{3})/, ""); // Excel 會吃掉開頭的 0，0012345 和 12345 是同一個號碼
    return s;
  };
  const fill = (skeleton, ds) => { let i = 0; return skeleton.replace(/\d/g, () => (i < ds.length ? ds[i++] : "0")); };

  function maskOf(type, v) {
    const h = half(v);
    const star = (from, to) => v.split("").map((c, i) => (i < from || i >= to || /[\s\-\/.()年月日]/.test(c) ? c : isHan(c) ? "○" : "*")).join("");
    if (type === "name") {
      if (isHan(v[0])) { const n = v.length; return n <= 1 ? "○" : n === 2 ? v[0] + "○" : v[0] + "○".repeat(n - 2) + v[n - 1]; }
      return v.replace(/[A-Za-z]+/g, (w, i) => (i === 0 ? w[0] + "*".repeat(w.length - 1) : "*".repeat(w.length)));
    }
    if (type === "id") return star(Math.min(3, v.length - 1), v.length);
    if (type === "chart") return star(0, v.length > 4 ? v.length - 2 : v.length);
    if (type === "birth") { const d = dateOf(v); return d ? v.split("").map((c, i) => ((i >= d.ms && i < d.me) || (i >= d.ds && i < d.de) ? "*" : c)).join("") : star(0, v.length); }
    if (type === "phone") { const keep = /^\s*09/.test(h) ? 4 : /^9\d{8}$/.test(h) ? 3 : /^\s*\+?886/.test(h) ? 4 : /^\s*\(?0/.test(h) ? 2 : 0; let n = 0; return v.split("").map((c, i) => (/\d/.test(h[i]) ? (n++ < keep ? c : "*") : c)).join(""); }
    if (type === "addr") { const m = new RegExp(`^\\s*(?:\\d{3,6}\\s*)?(?:${COUNTY})?\\s*(?:${HN}{1,3}?[區鄉鎮市])?`).exec(h); return v.split("").map((c, i) => (i < m[0].length ? (/\d/.test(c) ? "*" : c) : /\s/.test(c) ? c : isHan(c) ? "○" : "*")).join(""); }
    return star(Math.min(2, v.length - 1), v.length);
  }

  function Book(doc, tokens, letters, ruler) {
    const persons = new Map(), values = {}, used = {}, runs = {}, table = [], index = new Map(), perPerson = new Map();
    let seq = 0;
    TYPES.forEach((t) => { values[t] = new Map(); used[t] = new Map(); runs[t] = 0; });
    const me = {
      table, cramped: 0, dup: new Set(),
      person: (root) => { if (!persons.has(root)) persons.set(root, ++seq); return persons.get(root); },
      count: () => persons.size,
      entry(type, raw, person) {
        const k0 = keyOf(type, raw), k = type === "name" && person ? k0 + "#" + person : k0;
        let e = values[type].get(k);
        if (!e) {
          if (!person) person = ++seq;
          const pk = type + person, idx = (perPerson.get(pk) || 0) + 1;
          perPerson.set(pk, idx);
          e = { person, idx, no: letters && idx > 1 ? ++seq : person, key: k };
          values[type].set(k, e);
        }
        return e;
      },
      has: (type, raw) => values[type].has(keyOf(type, raw)),
      make(type, raw, how, person, W) {
        if (how === "mask") return maskOf(type, raw);
        const e = me.entry(type, raw, person), wid = (s) => widthOf(s, ruler);
        const code = () => {
          if (!letters) return CODE[type] + pad(e.no, 3) + (e.idx > 1 ? "-" + e.idx : "");
          const w = W || Math.max(4, Math.min(10, raw.length));
          let s = LET[type] + pad(e.no, w - 1);
          if (s.length > w) s = pad(e.no.toString(36).toUpperCase(), w);
          if (s.length > w) { me.cramped++; s = "*".repeat(w); }
          return s;
        };
        const free = (s) => { const o = used[type].get(s); return (o === undefined || o === e.key) && !tokens.has(s) && s !== norm(raw); };
        const claim = (s) => { used[type].set(s, e.key); return s; };
        if (how === "code") {
          let s = code(), guard = 0;
          while (!/^\*+$/.test(s) && !free(s) && guard++ < 1e4) { e.no = ++seq; e.idx = 1; s = code(); }
          return claim(s);
        }
        const shape = half(raw), dg = digits(raw).length;
        const at = (k) => {
          switch (type) {
            case "name": {
              const t = raw.trim();
              if (isHan(t[0] || "")) return fakeName(t.replace(/\s/g, "").length, k - 1);
              const s = "TEST " + b26(k - 1);
              return W ? (wid(s) <= W ? s : ("T" + b26(k - 1)).slice(0, W)) : s;
            }
            case "id": { if (norm(raw).length !== 10) return "A" + pad(k, Math.max(3, norm(raw).length - 1)); const s = "A1" + pad(k, 8); return idOk(s) ? "" : s; }
            case "chart": return dg < 4 ? "X" + pad(k, Math.max(2, norm(raw).length - 1)) : fill(shape, "9" + pad(k, dg - 1));
            case "phone": {
              const m = /(\s*(?:#|分機|轉|ext\.?)\s*\d+)\s*$/i.exec(shape), core = m ? shape.slice(0, m.index) : shape, d = digits(core), n = d.length;
              const ds = /^886/.test(d) ? "8869" + pad(k, n - 4) : /^09/.test(d) ? "0900" + pad(k, n - 4) : /^0/.test(d) ? "02" + pad(k, n - 2) : /^9\d{8}$/.test(d) ? "9" + pad(k, 8) : pad(k, n);
              return fill(core, ds) + (m ? m[1].replace(/\d/g, "0") : "");
            }
            case "addr": { const c = ["測試市範例區假路" + k + "號", "假路" + k + "號"]; return W ? c.find((x) => wid(x) <= W) || code() : c[0]; }
            case "bed": return "X" + pad(k, Math.max(2, norm(raw).length - 1));
          }
        };
        if (type === "birth") {
          const d = dateOf(raw);
          if (!d) return claim(code());
          const two = d.me - d.ms > 1, two2 = d.de - d.ds > 1;
          for (let j = e.j || 0; j < 372; j++) {
            const mo = Math.floor(j / 31) + 1, da = (j % 31) + 1;
            if (da > [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] || (!two && mo > 9) || (!two2 && da > 9) || (mo === d.m && da === d.d)) continue;
            const s = raw.slice(0, d.ms) + pad(mo, two ? 2 : 1) + raw.slice(d.me, d.ds) + pad(da, two2 ? 2 : 1) + raw.slice(d.de);
            if (!free(s) || (e.j === undefined && used.birth.has("#" + d.Y + "/" + j))) continue;
            e.j = j;
            used.birth.set("#" + d.Y + "/" + j, e.key);
            return claim(s);
          }
          return claim(code());
        }
        for (let t = 0; t < 1e5; t++) {
          if (!e.k) e.k = ++runs[type];
          const s = at(e.k);
          if (s === null || s === undefined) break;
          if (s && free(s)) return W && wid(s) > W ? claim(code()) : claim(s);
          e.k = 0;
        }
        return claim(code());
      },
      note(type, orig, fake, how, k, raw) {
        const id = [type, orig, fake, k || "", raw || ""].join("\u0001");
        let i = index.get(id);
        if (i === undefined) { i = table.length; index.set(id, i); table.push({ type, orig, fake, how, k: k || "", raw: raw === undefined ? "" : raw, n: 0 }); }
        table[i].n++;
        return i;
      },
    };
    return me;
  }

  // 找「已知的字」：用開頭兩個字做索引
  function Finder(words) {
    const m = new Map(), all = new Map();
    words.forEach((w) => { const s = half(w.text).toUpperCase(); if (s.length < 2) return; const k = s.slice(0, 2); if (!m.has(k)) m.set(k, []); if (m.get(k).indexOf(s.length) < 0) m.get(k).push(s.length); if (!all.has(s)) all.set(s, w); });
    m.forEach((l) => l.sort((a, b) => b - a));
    const an = (c) => /[0-9A-Z]/.test(c);
    return (raw, f) => {
      if (!m.size) return;
      const t = half(raw).toUpperCase();
      for (let i = 0; i + 1 < t.length; i++) {
        const l = m.get(t.substr(i, 2));
        if (!l) continue;
        for (const n of l) {
          const x = t.substr(i, n), w = all.get(x);
          if (!w || x.length !== n) continue; // 靠近結尾時取到的字會比 n 短
          let a = i;
          if (w.zero) while (t[a - 1] === "0") a--;
          if (an(x[0]) && an(t[a - 1] || "")) continue;
          if (an(x[n - 1]) && an(t[i + n] || "")) continue;
          if (f(a, i + n, w) !== false) { i += n - 1; break; }
        }
      }
    };
  }

  const FORM = /^(病人|病患|個案|患者)?(姓名|電話|手機|聯絡電話|地址|住址|生日|出生日期|出生年月日|身[分份]證(字號|號碼|號)?|病[歷例](號碼?|編號)|床號)[:：]?$/;

  /* ───── 轉換 ───── */
  function convert(doc, set) {
    const how = Object.assign({}, ...["name", "id", "chart", "birth", "phone", "addr", "bed"].map((t) => ({ [t]: "code" })), set.how), extra = (set.extra || []).filter((x) => x.text.trim());
    const on = {}; TYPES.forEach((t) => { if (how[t] !== "keep") on[t] = true; });
    const colOf = doc.groups.map((G) => { const m = new Map(); G.cols.forEach((c) => m.set(c.c, c)); return m; });
    const ruler = doc.ruler || RULER.byte5;
    const letters = doc.kind === "text" && (doc.file.ascii || doc.rows.some((r) => r.keep));
    const typeOf = (row, c, i) => {
      if (c.force) return { type: c.force, how: how[c.force] };
      if (row.head) return null;
      const G = row.g >= 0 ? colOf[row.g].get(c.c) : null, L = i > 0 ? row.cells[i - 1] : null;
      if (L && doc.kind !== "text" && L.c !== c.c && FORM.test(half(L.t).replace(/\s/g, "")) && !labelish(c.t)) { const t = headerType(L.t); if (t) return { type: t, how: how[t] }; }
      if (G && G.type) return labelish(c.t) && !/\d/.test(c.t) && !isName(c.t.trim()) ? null : { type: G.type, how: G.how || how[G.type], col: G };
      if (G && G.how === "keep") return { type: null, how: "keep" };
      for (let k = i - 1; k >= 0; k--) { // 左邊那格是「姓名」「電話」這類標籤
        const p = row.cells[k];
        if (p.c === c.c && row.cells.length > 1 && doc.kind !== "text") continue;
        const t = headerType(p.t);
        if (t && !labelish(c.t) && p.t.trim().length <= 10) return { type: t, how: how[t] };
        break;
      }
      return null;
    };
    // 第一輪：收集每列的人，還有全檔出現過的字
    const tokens = new Set(), names = new Map(), par = new Map(), plan = [], known = new Map();
    const root = (k) => { if (!par.has(k)) par.set(k, k); while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
    const learn = (type, text) => {
      const s = text.trim(), h = norm(s), n = h.length, d = digits(h).length;
      const auto = type === "name" ? (isHan(s[0]) ? n >= 3 && n <= 6 : n >= 5) : type === "birth" || type === "bed" ? false : type === "addr" ? n >= 7 : d >= 6;
      if (type === "birth" || type === "bed" || (!auto && !(type === "name" && n >= 2) && !(type === "chart" && d >= 4))) return;
      if (!known.has(h)) known.set(h, { text: s, type, auto });
      if (type === "chart" && /^\d+$/.test(h)) { const z = h.replace(/^0+/, ""); if (z.length >= 5) { const o = known.get(z); if (!o) known.set(z, { text: z, type, auto: z.length >= 6, zero: 1 }); else if (o.type === "chart") o.zero = 1; } }
    };
    doc.rows.forEach((row, ri) => {
      const p = { ri, cells: row.cells.map((c, i) => typeOf(row, c, i)) };
      plan.push(p);
      const who = {};
      row.cells.forEach((c, i) => {
        const h = half(c.t).toUpperCase();
        (h.match(/[0-9A-Z]+(?:[\-\/.][0-9A-Z]+)*/g) || []).forEach((x) => { tokens.add(x); if (/[\-\/.]/.test(x)) x.split(/[\-\/.]/).forEach((y) => tokens.add(y)); });
        (h.match(/(?:個案|身分證|病歷|生日|電話|地址|床位)\d{3,}/g) || []).forEach((x) => tokens.add(x));
        (h.match(new RegExp(`${HN}+`, "g")) || []).forEach((x) => { if (x.length <= 4) tokens.add(x); });
        const t = p.cells[i];
        const spans = t && t.type ? (t.how === "keep" ? [] : whole(c.t, t.type)) : t ? [] : scan(c.t, on);
        spans.forEach((x) => {
          const v = c.t.slice(x.s, x.e);
          learn(x.type, v);
          if (x.type === "name") tokens.add(keyOf("name", v));
          if (t && t.col && !who[x.type] && !(x.type === "name" && OTHERS.test(t.col.name || ""))) { who[x.type] = keyOf(x.type, v); if (x.type === "name") p.nameCell = i; }
        });
      });
      if (who.id || who.chart) {
        const a = root(who.id ? "i" + who.id : "c" + who.chart);
        if (who.id && who.chart) par.set(root("c" + who.chart), a);
      }
      p.who = who;
    });
    extra.forEach((x) => { known.set(norm(x.text), { text: x.text.trim(), type: x.type || "name", auto: true, how: x.how }); });
    const book = Book(doc, tokens, letters, ruler);
    const byName = new Map(), byNB = new Map();
    const addTo = (m, k, r) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(r); };
    plan.forEach((p) => { const w = p.who; if (!w.id && !w.chart) return; p.root = root(w.id ? "i" + w.id : "c" + w.chart); if (w.name) { addTo(byName, w.name, p.root); if (w.birth) addTo(byNB, w.name + w.birth, p.root); } });
    plan.forEach((p) => {
      const w = p.who;
      if (!p.root && w.name) {
        const nb = w.birth ? byNB.get(w.name + w.birth) : null, nm = byName.get(w.name);
        if (nb && nb.size === 1) p.root = nb.values().next().value;
        else if (w.birth) { p.root = "b" + w.name + w.birth; addTo(byNB, w.name + w.birth, p.root); addTo(byName, w.name, p.root); }
        else if (nm && nm.size === 1) p.root = nm.values().next().value;
        else { p.root = "n" + w.name; addTo(byName, w.name, p.root); }
      }
      if (p.root) p.person = book.person(p.root);
    });
    const find = Finder(Array.from(known.values()).filter((x) => x.auto && (x.how || how[x.type]) !== "keep"));
    // 第二輪：換
    const edits = new Map(), stats = {}, left = new Map(), odd = [];
    TYPES.forEach((t) => { stats[t] = 0; });
    const personFor = (type, v, p) => {
      if (type !== "name") return p.person;
      const s = byName.get(keyOf("name", v));
      if (!s) return 0;
      if (s.size > 1) book.dup.add(keyOf("name", v));
      return book.person(s.values().next().value);
    };
    const looseKnown = Finder(Array.from(known.values()).filter((x) => !x.auto && how[x.type] !== "keep").concat(how.name === "keep" ? [] : Array.from(known.values()).filter((x) => x.type === "name" && x.auto && isHan(x.text[0]) && x.text.length >= 3).map((x) => ({ text: x.text.slice(-2), type: "name", given: 1 }))));
    plan.forEach((p) => {
      const row = doc.rows[p.ri];
      if (row.odd) odd.push(p.ri);
      row.cells.forEach((c, i) => {
        const t = p.cells[i];
        if (t && t.how === "keep") return;
        let spans;
        if (t) spans = whole(c.t, t.type).map((x) => Object.assign(x, { how: t.how }));
        else spans = c.date ? [] : scan(c.t, on);
        {
          find(c.t, (a, b, w) => {
            if (c.date) return false;
            const hit = spans.filter((x) => a < x.e && b > x.s);
            if (hit.some((x) => x.s <= a && x.e >= b)) return false;
            spans = spans.filter((x) => hit.indexOf(x) < 0);
            spans.push({ s: a, e: b, type: w.type, how: w.how });
          });
          spans.sort((a, b) => a.s - b.s);
        }
        const list = [];
        spans.forEach((x) => {
          const v = c.t.slice(x.s, x.e), W = row.keep ? widthOf(v, ruler) : 0, m = x.how || how[x.type];
          if (m === "keep") return;
          const main = t && t.col && (x.type !== "name" || p.nameCell === i) && !OTHERS.test(t.col.name || "");
          const fake = book.make(x.type, v, m, main ? p.person : personFor(x.type, v, main ? p : {}), W);
          const all = x.s === 0 && x.e === c.t.length, k = all && c.num ? (c.date ? "d" : "n") : "";
          const map = book.note(x.type, v, fake, m, k, k ? c.raw : undefined);
          list.push({ s: x.s, e: x.e, text: W ? fake + " ".repeat(Math.max(0, W - widthOf(fake, ruler))) : fake, map, type: x.type, asText: m !== "fake" });
          stats[x.type]++;
        });
        if (list.length) { if (!edits.has(p.ri)) edits.set(p.ri, new Map()); edits.get(p.ri).set(i, list); }
        if (t && t.type && !list.length && c.t.trim() && !NONE.test(norm(c.t)) && !labelish(c.t)) note(left, c.t, "這一欄是" + LABEL[t.type] + "，但這格認不出來", t.type, row.loc, true);
        leftovers(c, list, row, on, looseKnown, left);
      });
    });
    const built = doc.build(edits);
    if (built.units.length && doc.out) { // Office 檔：連檔案內部的 XML 也再找一次
      const chk = Finder(Array.from(known.values()).filter((x) => x.auto && (x.how || how[x.type]) !== "keep"));
      doc.names.forEach((n) => {
        if (!/\.(xml|rels|vml)$/i.test(n)) return;
        const raw = doc.out[n] !== undefined ? doc.out[n] : doc.part(n);
        chk(raw, (a, b, w) => { note(left, w.text, "檔案內部還留著原始資料", w.type, "檔案內部 " + n, true); });
      });
    }
    const seq = hash(built.units.map((u) => hash(u.cells.join("\u001f"))).join(""));
    const src = doc.kind === "text" ? "" : hash(doc.units().map((u) => u.cells.join("\u001f")).join("\u001e"));
    return {
      bytes: built.bytes, edits, stats, table: book.table, persons: book.count(), odd, dup: Array.from(book.dup), cramped: book.cramped, lost: doc.lost || 0,
      left: Array.from(left.values()).sort((a, b) => b.hard - a.hard || b.n - a.n),
      units: built.units, seq, src, doc,
    };
  }
  function note(left, text, why, type, loc, hard) {
    const k = text.trim();
    if (!k) return;
    let x = left.get(k);
    if (x && x.why !== why) { if (hard && !x.hard) { x.why = why; x.hard = 1; } else return; }
    if (!x) { if (left.size > 3000) return; left.set(k, (x = { text: text.trim(), why, type, loc, n: 0, hard: hard ? 1 : 0 })); }
    x.n++;
  }
  const HONOR = new RegExp(`([${SUR}]${HN}{0,2}?)(先生|小姐|女士|太太|伯伯|阿姨|阿嬤|阿公|奶奶|爺爺|醫師|醫生|護理師|護理長|個管師|藥師|主任|院長|老師|同學|組長)`, "g");
  const ALONE = new RegExp(`(^|[^${HAN}])([${SUR}]${HN}{1,3})(?![${HAN}])`, "g");
  const ROLE = "病人|病患|患者|個案|案主|案母|案父|案妻|案夫|案子|案女|家屬|家人|同仁|同事|護理師|醫師|醫生|個管師|護理長|主任|女兒|兒子|先生|太太|妻子|丈夫|配偶|父親|母親|爸爸|媽媽|哥哥|弟弟|姊姊|姐姐|妹妹|媳婦|女婿|孫子|孫女|外籍看護|看護|照顧者|聯絡人?|通知|會診|由|及|與|和|陪同|家住|室友|鄰居|朋友|密切接觸者|接觸者|姓名|名叫|叫做";
  const SAYS = "表示|自述|自訴|主訴|來電|來院|回診|入院|住院|出院|轉出|轉入|轉至|轉院|返家|要求|同意|拒絕|不願|希望|告知|說|曾|已|於|在|因|的|本人|陪同|簽名|簽署|代為|電話|通知|確診|採檢|死亡|過世|病逝|，|君";
  const ROLED = new RegExp(`(?:${ROLE})(?:是|為|：|:)?\\s*([${SUR}]${HN}{1,2})(?=(?:${SAYS})|[^${HAN}]|$)|(?:病人|病患|患者|個案|案主|家屬|女兒|兒子|先生|太太|妻子|丈夫|配偶|父親|母親|媳婦|看護|會診)([${SUR}]${HN}{2})`, "g");
  const OPENS = new RegExp(`(?:^|[^${HAN}])([${SUR}]${HN}{1,2}?)(?=${SAYS})`, "g");
  const stopish = (t) => { for (let i = t.length; i > 1; i--) if (STOP.has(t.slice(0, i))) return true; return !isName(t) || labelish(t); };
  function leftovers(c, list, row, on, loose, left) {
    let s = "", a = 0;
    list.forEach((x) => { s += c.t.slice(a, x.s) + "\u0002"; a = x.e; });
    s += c.t.slice(a);
    if (!s.replace(/[\u0002\s]/g, "")) return;
    const h = half(s), loc = row.loc;
    let m;
    const each = (rx, f) => { rx.lastIndex = 0; while ((m = rx.exec(h))) { if (!m[0]) rx.lastIndex++; else f(m); } };
    loose(s, (x, y, w) => { note(left, s.slice(x, y), w.given ? "和已換掉的姓名同名（少了姓）" : "和已換掉的" + LABEL[w.type] + "相同", w.type, loc, true); });
    if (row.head) return;
    if (on.id) each(/(^|[^0-9A-Z])([A-Z][0-9A-Z]\d{7,8})(?![0-9A-Z])/gi, (m) => note(left, m[2], "像身分證或證號", "id", loc));
    if (on.id) each(/[A-Z][1289]\d{8}/gi, (m) => { const x = h[m.index - 1] || "", y = h[m.index + 10] || ""; if (/[0-9A-Z]/i.test(x + y)) note(left, m[0], "和前後的字黏在一起，像身分證", "id", loc, idOk(m[0])); });
    if (c.date) return;
    if (on.phone) each(/09\d{8}/g, (m) => { const x = h[m.index - 1] || "", y = h[m.index + 10] || ""; if (/[0-9A-Z]/i.test(x + y)) note(left, m[0], "和前後的字黏在一起，像手機號碼", "phone", loc); });
    if (/\d/.test(h)) {
      if (on.phone) each(/(^|[^0-9A-Z\-.])(0[2-9]\d{7,8}|9\d{8}|\d{4}-\d{4})(?![0-9A-Z\-])/gi, (m) => note(left, m[2], "像電話", "phone", loc));
      if (on.chart) each(/病(?:歷|例(?=[號編碼]))\D{0,6}(\d{3,})|員(?:工)?(?:編號?|號)\D{0,3}([A-Z]?\d{3,})/gi, (m) => note(left, m[1] || m[2], m[1] ? "像病歷號" : "像員工編號", "chart", loc));
      if (on.birth && !c.num) each(/(\d{2,4}[\/\-.年]\d{1,2}[\/\-.月]\d{1,2}日?)(?!\d)|(^|\D)(\d{7,8})(?!\d)/g, (m) => { const v = m[1] || m[3], d = dateOf(v); if (d && d.Y <= NOW - 12 && !(row.g >= 0 && /^\d+$/.test(v) && c.t.trim() === v)) note(left, v, "很早以前的日期，可能是生日", "birth", loc); });
      if (on.addr) each(new RegExp(`${COUNTY}${HN}{1,3}[區鄉鎮市][${HAN}0-9]{0,12}|${HN}{2,4}(?:路|街)${NUM}{1,4}(?:段|巷|號)[0-9${HAN}]{0,8}`, "g"), (m) => note(left, m[0], "像地址", "addr", loc));
    }
    if (on.bed && /\d/.test(h)) each(/(^|[^0-9A-Z\-])(\d{1,2}[A-Z]{1,2}-?\d{1,3}(?:-\d{1,2})?|\d{3,4}-\d{1,2})(?![0-9A-Z\-])/gi, (m) => { if (/\d[A-Z]{1,2}-?\d{2}/i.test(m[2])) note(left, m[2], "像床號", "bed", loc); });
    if (/@/.test(h)) each(/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/gi, (m) => note(left, m[0], "電子郵件", "name", loc));
    if (on.name) {
      each(HONOR, (m) => { if (!STOP.has(m[1])) note(left, m[1].length > 1 ? m[1] : m[0], "像人名（後面接稱呼）", "name", loc); });
      each(ROLED, (m) => { const v = m[1] || m[2]; if (!stopish(v)) note(left, v, "像人名（前面是稱呼或身分）", "name", loc); });
      each(OPENS, (m) => { if (!stopish(m[1])) note(left, m[1], "像人名（在句子開頭）", "name", loc); });
      each(ALONE, (m) => { if (!stopish(m[2])) note(left, m[2], "像人名", "name", loc); });
    }
  }

  /* ───── 對照表 ───── */
  function makeMap(r, meta) {
    const rows = [["類別", "原始資料", "替換後", "方式", "出現次數", "格式", "原始數值"]].concat(r.table.map((t) => [LABEL[t.type], t.orig, t.fake, HOW[t.how], String(t.n), t.k, String(t.raw)]));
    const info = Object.assign({ v: 1, seq: r.seq, units: r.units.length, src: r.src }, meta);
    const back = [["資訊", JSON.stringify(info)]];
    r.units.forEach((u) => {
      if (!u.items.length) return;
      const s = u.items.map((x) => x.join(",")).join(";"), line = [hash(u.cells.join("\u001f"))];
      for (let i = 0; i < s.length; i += 30000) line.push(s.slice(i, i + 30000));
      back.push(line);
    });
    const say = [["這份對照表能把資料還原成真實個資"], ["請只留在自己的電腦或院內規定的位置，不要和去個資後的檔案一起寄出，也不要交給 AI。"], ["還原時，回到去個資工具的「還原」，選去個資後的檔案和這份對照表。"], ["請不要修改「還原資訊」工作表。"], ["對應的檔案：" + (meta.out || "")]];
    return simpleXlsx([["說明", say, [90]], ["對照表", rows, [10, 34, 30, 14, 10, 8, 16]], ["還原資訊", back, [18, 60]]]);
  }
  function simpleXlsx(sheets) {
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', files = {}, X = "http://schemas.openxmlformats.org/";
    files["[Content_Types].xml"] = u8(head + `<Types xmlns="${X}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
    files["_rels/.rels"] = u8(head + `<Relationships xmlns="${X}package/2006/relationships"><Relationship Id="rId1" Type="${X}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    files["xl/workbook.xml"] = u8(head + `<workbook xmlns="${X}spreadsheetml/2006/main" xmlns:r="${X}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
    files["xl/_rels/workbook.xml.rels"] = u8(head + `<Relationships xmlns="${X}package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${X}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId99" Type="${X}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
    files["xl/styles.xml"] = u8(head + `<styleSheet xmlns="${X}spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="12"/><name val="Microsoft JhengHei"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="49" fontId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="49" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`);
    sheets.forEach(([, rows, w], i) => {
      files[`xl/worksheets/sheet${i + 1}.xml`] = u8(head + `<worksheet xmlns="${X}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ""}>${i === 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews><cols>${w.map((x, k) => `<col min="${k + 1}" max="${k + 1}" width="${x}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => (v === "" ? "" : `<c r="${colName(x)}${y + 1}" s="${y === 0 && i < 2 ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`)).join("")}</row>`).join("")}</sheetData></worksheet>`);
    });
    return fflate.zipSync(files, { level: 6 });
  }
  function readMap(bytes) {
    const d = officeDoc(bytes, "xlsx"), get = (n) => (d.sheets.find((s) => s.name === n) || { rows: null }).rows, t = get("對照表"), b = get("還原資訊");
    if (!t || !b || !b.length) throw new Oops("這不是去個資工具產生的對照表。");
    const back = {}, types = {}; Object.keys(LABEL).forEach((k) => { types[LABEL[k]] = k; });
    const cell = (r, c) => { const x = r.cells.find((q) => q.c === c); return x ? x.t : ""; };
    let info;
    try { info = JSON.parse(cell(b[0], 1)); } catch (e) { throw new Oops("對照表的「還原資訊」被改過，無法使用。"); }
    const table = t.slice(1).map((r) => ({ type: types[cell(r, 0)], orig: cell(r, 1), fake: cell(r, 2), how: Object.keys(HOW).find((k) => HOW[k] === cell(r, 3)), n: +cell(r, 4), k: cell(r, 5), raw: cell(r, 6) }));
    const units = b.slice(1).map((r) => ({ sig: cell(r, 0), items: r.cells.filter((c) => c.c > 0).sort((x, y) => x.c - y.c).map((c) => c.t).join("").split(";").map((x) => x.split(",").map(Number)) }));
    void back;
    return { info, table, units };
  }

  /* ───── 還原 ───── */
  function restore(bytes, kind, map) {
    const { info, table, units } = map;
    let doc;
    if (kind === "text") {
      let enc = info.enc || "auto";
      if (enc === "big5") { try { const s = new TextDecoder("utf-8", { fatal: true }).decode(bytes); if (/[^\x00-\x7f]/.test(s)) enc = "utf-8"; } catch (e) { /* 就是 Big5 */ } }
      else if (enc !== "auto") { try { new TextDecoder(enc, { fatal: true }).decode(bytes); } catch (e) { enc = "auto"; } }
      doc = textDoc(bytes, { enc, mode: "plain", special: info.special });
    } else doc = officeDoc(bytes, kind);
    const now = doc.units(), sigs = now.map((u) => hash(u.cells.join("\u001f"))), seq = hash(sigs.join("")), same = seq === info.seq && kind === info.kind;
    const edits = new Map(), put = (i, ci, x) => { if (!edits.has(i)) edits.set(i, new Map()); const m = edits.get(i); if (!m.has(ci)) m.set(ci, []); m.get(ci).push(x); };
    const apply = (i, items) => { for (const [ci, a, len, k] of items) { const t = table[k]; if (!t || now[i].cells[ci] === undefined) return false; } items.forEach(([ci, a, len, k]) => { const t = table[k]; put(i, ci, { s: a, e: a + len, text: t.orig, raw: t.k ? t.raw : undefined, asText: true, map: 0 }); }); return true; };
    const bySig = new Map();
    units.forEach((u) => { if (!bySig.has(u.sig)) bySig.set(u.sig, []); bySig.get(u.sig).push(u.items); });
    let exact = 0, byValue = 0, unsure = 0;
    const done = new Set(), order = new Map();
    const want = (items) => items.map((x) => { const t = table[x[3]]; return [x[0], x[1], t ? t.orig : "", t ? t.raw : ""].join("\u0001"); }).join("\u0002");
    sigs.forEach((s, i) => {
      const l = bySig.get(s);
      if (!l) return;
      const k = order.get(s) || 0;
      order.set(s, k + 1);
      if (same) { if (l[k] && apply(i, l[k])) { exact += l[k].length; done.add(i); } }
      else if (l.every((x) => want(x) === want(l[0]))) { if (apply(i, l[0])) { exact += l[0].length; done.add(i); } }
    });
    const missed = [];
    if (!same) { // 檔案被改過：認得出唯一代號的才換回去
      const owner = new Map(), masks = new Map();
      table.forEach((t) => { const k = t.fake; if (!k) return; if (t.how === "mask" || /^\*+$/.test(k)) { masks.set(k, t); return; } if (!owner.has(k)) owner.set(k, t); });
      const find = Finder(Array.from(owner.values()).map((t) => ({ text: t.fake, t }))), mfind = Finder(Array.from(masks.values()).map((t) => ({ text: t.fake, t })));
      now.forEach((u, i) => {
        if (done.has(i)) return;
        u.cells.forEach((c, ci) => {
          find(c, (a, b, w) => {
            const nx = c[b] || "";
            if (/\d$/.test(w.text) && /\d/.test(nx)) return false;
            if (/^(個案|身分證|病歷|生日|電話|地址|床位)\d+$/.test(w.text) && /^-\d/.test(c.slice(b, b + 2))) return false;
            const one = a === 0 && b === c.length;
            put(i, ci, { s: a, e: b, text: w.t.orig, raw: one && w.t.k ? w.t.raw : undefined, asText: true, map: 0 });
            byValue++;
          });
          mfind(c, (a, b) => { unsure++; if (missed.length < 50) missed.push({ loc: doc.rows[i] ? doc.rows[i].loc : "", text: c.slice(a, b) }); });
        });
      });
    }
    edits.forEach((m) => m.forEach((l) => l.sort((a, b) => a.s - b.s)));
    const out = doc.build(edits).bytes;
    let whole = null;
    if (same) whole = kind === "text" ? hashBytes(out) === info.src : hash(officeDoc(out, kind).units().map((u) => u.cells.join("\u001f")).join("\u001e")) === info.src;
    return { bytes: out, exact, byValue, unsure, missed, same, whole };
  }

  const kindOf = (name) => (/\.(xlsx|xlsm)$/i.test(name) ? "xlsx" : /\.docx$/i.test(name) ? "docx" : /\.(xls|doc|xlsb|ods|odt|rtf)$/i.test(name) ? "old" : "text");
  function open(bytes, name, opt) {
    const k = kindOf(name);
    if (!bytes.length) throw new Oops("這是空的檔案。");
    if (k === "old") throw new Oops("還不能處理這種格式。請先在 Excel 或 Word 另存成 .xlsx 或 .docx。");
    if (k === "text") {
      if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3) throw new Oops("這個檔案其實是 Office 或壓縮檔，請確認副檔名。");
      return textDoc(bytes, opt);
    }
    return officeDoc(bytes, k);
  }
  function finish(r, bytes, name) { // 轉換結果 → 兩個檔案
    const doc = r.doc, dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    let safe = base;
    r.table.forEach((t) => { if (t.type !== "birth" && t.type !== "bed" && t.orig.length > 1) safe = safe.split(t.orig).join(t.fake.replace(/[\\/:*?"<>|]/g, "_")); });
    scan(safe, { id: 1, phone: 1 }).reverse().forEach((x) => { if (idOk(safe.slice(x.s, x.e)) || x.type === "phone") safe = safe.slice(0, x.s) + "＿" + safe.slice(x.e); });
    const out = "去個資_" + safe + ext;
    const meta = { kind: doc.kind, out };
    if (doc.kind === "text") Object.assign(meta, { enc: doc.file.enc, special: Array.from(doc.file.rev), src: hashBytes(bytes) });
    return { out, mapName: "對照表_請勿外傳_" + safe + ".xlsx", map: makeMap(r, meta) };
  }

  return { open, convert, finish, readMap, restore, regroup, kindOf, TYPES, LABEL, HOW, Oops, SEPNAME, NAMES, headerType, _: { scan, dateOf, idOk, openText, isName, whole, maskOf, fakeName, half, norm } };
});
