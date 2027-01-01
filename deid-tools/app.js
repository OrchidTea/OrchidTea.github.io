(() => {
  if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function (...k) { while (this.lastChild) this.lastChild.remove(); this.append(...k); };
  const D = self.Deid, $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
  let quiet = 0;
  const say = (t, ms) => { clearTimeout(quiet); $("msg").textContent = t || ""; $("msg").hidden = !t; if (ms) quiet = setTimeout(say, ms); };
  const tick = () => new Promise((r) => setTimeout(r, 30));
  const num = (n) => Number(n).toLocaleString("zh-TW");
  const EX = { // 每種方式的樣子，寫在選單裡
    name: ["個案001", "王○明", "王小明"], id: ["身分證001", "A12*******", "A100000001"], chart: ["病歷001", "*****67", "9000001"],
    birth: ["生日001", "065/**/**", "065/01/01"], phone: ["電話001", "0912-***-***", "0900-000-001"], addr: ["地址001", "臺北市內湖區○○○", "測試市範例區假路1號"], bed: ["床位001", "05*-**", "X001"],
  };
  const WAYS = ["code", "mask", "fake"];
  let st = null, busy = false;
  const how = {}; D.TYPES.forEach((t) => { how[t] = "code"; });

  async function work(text, f) {
    if (busy) return;
    busy = true; document.body.classList.add("busy"); say(text);
    await tick();
    try { await f(); say(); } catch (e) { say(e instanceof D.Oops ? e.message : "處理時出了問題，沒有存出任何檔案。（" + (e && e.message ? e.message : e) + "）"); }
    busy = false; document.body.classList.remove("busy");
  }
  const select = (list, value, on, label) => { const s = el("select", { onchange: () => on(s.value) }, ...list.map(([v, t]) => el("option", { value: v, textContent: t }))); s.value = value; if (label) s.setAttribute("aria-label", label); return s; };
  const save = (name, bytes) => { const u = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), a = el("a", { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); };
  const bytesOf = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(new Uint8Array(r.result)); r.onerror = () => no(new D.Oops("讀不到這個檔案，可能正在別的程式裡開著。請先關掉再選一次。")); r.readAsArrayBuffer(file); });

  /* ── 去個資 ── */
  function drawHow() {
    $("how").replaceChildren(...D.TYPES.map((t) => el("label", {}, el("span", { textContent: D.LABEL[t] }), select(WAYS.map((w, i) => [w, D.HOW[w] + "　" + EX[t][i]]).concat([["keep", D.HOW.keep]]), how[t], (v) => { how[t] = v; stale(); marks(); }))));
    marks();
  }
  const marks = () => { $("quick").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(D.TYPES.every((t) => how[t] === b.value)))); };
  WAYS.forEach((w) => $("quick").append(el("button", { value: w, textContent: "全部用" + D.HOW[w], onclick: () => { D.TYPES.forEach((t) => { how[t] = w; }); drawHow(); stale(); } })));
  const stale = () => { if (st) { if (window.touched) window.touched(); st.result = null; $("result").replaceChildren(); $("run").textContent = "開始去個資"; } };

  async function load(file) {
    await work("正在讀取檔案…", async () => {
      const bytes = await bytesOf(file);
      st = null; $("setup").hidden = true; $("result").replaceChildren();
      const doc = D.open(bytes, file.name, {});
      st = { file: file.name, bytes, doc, opt: {}, extra: [], result: null };
      $("dl").textContent = file.name;
      $("setup").hidden = false;
      drawHow(); drawFound(); drawExtra();
    });
  }
  const reopen = () => work("重新判斷中…", async () => { st.doc = D.open(st.bytes, st.file, st.opt); stale(); drawFound(); });

  function drawFound() {
    const { doc } = st, box = [], text = doc.kind === "text", odd = doc.rows.map((r, i) => i).filter((i) => doc.rows[i].odd);
    const line = el("p", { className: "lead" });
    if (text) {
      const n = doc.rows.filter((r) => r.cells.some((c) => c.t.trim())).length;
      line.textContent = doc.plain ? "這是一般文字檔（" + doc.file.label + "，" + num(n) + " 列），會整份逐字找個資。" : "編碼 " + doc.file.label + "，共 " + num(n) + " 列，認出 " + doc.groups.length + " 種格式" + (odd.length ? "，有 " + num(odd.length) + " 列要請你看一下。" : "，每一列都認得出來。");
    } else line.textContent = doc.groups.length ? "找到 " + doc.groups.length + " 個表格。表格以外的文字也會逐字找個資。" : "沒有找到表格，會整份逐字找個資。";
    box.push(line);
    if (text) {
      const mode = st.opt.mode === "sep" ? "sep" + st.opt.sep : st.opt.mode || "auto";
      const set = el("div", { className: "set" },
        el("label", {}, el("span", { textContent: "文字編碼" }), select([["auto", "自動判斷（" + doc.file.label + "）"], ["big5", "Big5"], ["utf-8", "UTF-8"], ["utf-16le", "UTF-16"]], st.opt.enc || "auto", (v) => { st.opt.enc = v; reopen(); })),
        el("label", {}, el("span", { textContent: "檔案格式" }), select([["auto", "自動逐列判斷"], ["fixed", "全部是固定寬度"]].concat(Object.keys(D.SEPNAME).map((s) => ["sep" + s, "全部用" + D.SEPNAME[s] + "分隔"]), [["plain", "一般文字，不分欄"]]), mode, (v) => { if (v.indexOf("sep") === 0) { st.opt.mode = "sep"; st.opt.sep = v.slice(3); } else st.opt.mode = v === "auto" ? undefined : v; reopen(); })));
      if (doc.file.enc !== "big5" && doc.groups.some((g) => g.kind === "fixed")) set.append(el("label", {}, el("span", { textContent: "一個中文字算幾格" }), select([["byte5", "2 格"], ["byte8", "3 格"], ["char", "1 格"]], doc.rulerName, (v) => { st.opt.ruler = v; reopen(); })));
      box.push(set);
    }
    doc.notes.forEach((n) => box.push(el("p", { className: "er", textContent: n })));
    doc.groups.forEach((g, k) => box.push(drawGroup(g, k)));
    if (odd.length) box.push(drawOdd(odd));
    $("found").replaceChildren(...box);
  }
  const colName = (c, i) => c.name || c.title || (c.at ? "第 " + (c.at[0] + 1) + (c.at[1] > c.at[0] + 1 ? "–" + c.at[1] : "") + " 格" : "第 " + (i + 1) + " 欄");
  function drawGroup(g, k) {
    const { doc } = st, text = doc.kind === "text", rows = [];
    let total = 0;
    doc.rows.forEach((r) => { if (r.g === k && !r.head) { total++; if (rows.length < 5) rows.push(r); } });
    const box = el("section", { className: "panel grp1" }, el("h3", { textContent: g.name + "（" + num(total) + " 列）" }), el("p", { className: "sm", textContent: g.how }));
    const guess = g.cols.filter((c) => c.type && !c.sure).length;
    if (guess) box.append(el("p", { className: "sm warn", textContent: "標「請確認」的欄位是從內容猜的，選錯了請直接改。" }));
    const head = el("tr"), cls = [];
    g.cols.forEach((c, i) => {
      const ways = select([["", "依下面的設定"]].concat(WAYS.map((w) => [w, D.HOW[w]])), c.how && c.how !== "keep" ? c.how : "", (v) => { c.how = v || undefined; stale(); }, "第 " + (i + 1) + " 欄的處理方式");
      const type = select([["", "不是個資"]].concat(D.TYPES.map((t) => [t, D.LABEL[t]]), [["-", "整欄不處理"]]), c.how === "keep" ? "-" : c.type || "", (v) => { c.type = v && v !== "-" ? v : null; c.how = v === "-" ? "keep" : undefined; c.sure = true; c.hint = ""; stale(); paint(); }, "第 " + (i + 1) + " 欄是什麼");
      const tag = el("span", { className: "sm" });
      cls.push(() => { ways.hidden = !c.type; ways.value = c.how && c.how !== "keep" ? c.how : ""; tag.textContent = c.hint || (c.type && !c.sure ? "請確認" : c.date && !c.type ? "日期，不是生日" : ""); tag.className = "sm" + (c.hint || (c.type && !c.sure) ? " warn" : ""); return c.type ? "t-" + c.type : ""; });
      head.append(el("th", {}, el("b", { textContent: colName(c, i) }), type, ways, tag));
    });
    const body = rows.map((r) => el("tr", {}, ...g.cols.map((c) => el("td", { textContent: r.cells.filter((x) => x.c === c.c).map((x) => x.t).join("\n") }))));
    const paint = () => { cls.forEach((f, i) => { const n = f(); head.children[i].className = n; body.forEach((tr) => { tr.children[i].className = n; }); }); };
    paint();
    box.append(el("div", { className: "scroll" }, el("table", {}, el("thead", {}, head), el("tbody", {}, ...body))));
    if (text && g.kind === "fixed") {
      const inp = el("input", { type: "text", value: g.cuts.map((x) => x + 1).join(", "), inputMode: "numeric" });
      box.append(el("details", {}, el("summary", { textContent: "欄位切錯了？改每一欄從第幾格開始" }), el("div", { className: "bar" }, el("label", { className: "grow" }, el("span", { className: "sm", textContent: "用逗號隔開，一個中文字算 " + { byte5: 2, byte8: 3, char: 1 }[doc.rulerName] + " 格" }), inp), el("button", { textContent: "套用", onclick: () => work("重新切欄…", async () => { D.regroup(doc, k, { cuts: (inp.value.match(/\d+/g) || []).map((x) => x - 1) }); stale(); drawFound(); }) }))));
    }
    return box;
  }
  function drawOdd(list) {
    const { doc } = st, box = el("section", { className: "panel oddbox" }, el("h3", { textContent: "這 " + num(list.length) + " 列要請你看一下" }), el("p", { textContent: "工具對這些列的格式沒有把握。沒指定格式的列只會逐字找個資，可能會漏。" }));
    const picks = [], shown = list.slice(0, 200);
    box.append(el("div", { className: "scroll tall" }, el("table", {}, el("tbody", {}, ...shown.map((i) => { const r = doc.rows[i], c = el("input", { type: "checkbox", checked: true }); c.setAttribute("aria-label", r.loc); picks.push([i, c]); return el("tr", {}, el("td", {}, c), el("td", { textContent: r.loc + (r.g >= 0 ? "（" + doc.groups[r.g].name + "）" : "") }), el("td", { className: "warn", textContent: r.odd }), el("td", { className: "mono", textContent: doc.lines[i].s })); })))));
    if (list.length > shown.length) box.append(el("p", { className: "sm", textContent: "只列出前 200 列，套用時沒列出來的也會一起改。" }));
    let to = "0";
    const s = select(doc.groups.map((g, i) => [String(i), g.name + "：" + g.how]).concat([["-1", "一般文字，逐字找個資"]]), "0", (v) => { to = v; }, "指定格式");
    box.append(el("div", { className: "bar" }, el("span", { textContent: "把勾選的列當成" }), el("div", { className: "grow" }, s), el("button", { textContent: "套用", onclick: () => work("重新整理…", async () => {
      const off = new Set(picks.filter((p) => !p[1].checked).map((p) => p[0]));
      list.forEach((i) => { if (!off.has(i)) doc.assign(i, +to); });
      doc.refresh(); stale(); drawFound();
    }) })));
    return box;
  }
  function drawExtra() {
    $("extras").replaceChildren(...st.extra.map((x, i) => el("button", { className: "chip", title: "拿掉", textContent: x.text + "（" + D.LABEL[x.type] + "）✕", onclick: () => { st.extra.splice(i, 1); stale(); drawExtra(); } })));
  }
  $("xtype").append(...D.TYPES.map((t) => el("option", { value: t, textContent: D.LABEL[t] })));
  $("xadd").onclick = () => { const v = $("xtext").value.trim(); if (!st || !v) return; v.split(/[\n、，,；;]/).map((x) => x.trim()).filter((x) => x.length > 1).forEach((x) => { if (!st.extra.some((q) => q.text === x)) st.extra.push({ text: x, type: $("xtype").value }); }); if (v.length < 2) say("只有一個字會換到太多不相干的地方，請至少打兩個字。", 5000); $("xtext").value = ""; stale(); drawExtra(); };
  $("xtext").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $("xadd").click(); } };

  const run = () => work("正在去個資…", async () => {
    if (D.TYPES.every((t) => how[t] === "keep") && !st.extra.length) throw new D.Oops("七種資料都設成不處理，沒有東西可以換。");
    const r = D.convert(st.doc, { how, extra: st.extra });
    st.result = r; st.files = D.finish(r, st.bytes, st.file);
    $("run").textContent = "重新去個資";
    drawResult();
    const h = $("result").querySelector("h2"); if (h) { h.tabIndex = -1; h.focus(); if (h.scrollIntoView) h.scrollIntoView({ block: "start" }); }
  });
  $("run").onclick = () => { if (st) run(); };

  function drawResult() {
    const r = st.result, f = st.files, doc = st.doc, box = [], got = D.TYPES.filter((t) => r.stats[t]).map((t) => D.LABEL[t] + " " + num(r.stats[t])), all = D.TYPES.reduce((a, t) => a + r.stats[t], 0);
    box.push(el("h2", { textContent: all ? "換掉 " + num(all) + " 處" : "沒有找到個資" }));
    box.push(el("p", { className: "lead", textContent: all ? got.join("、") + "。" + (r.persons ? "依欄位對出 " + num(r.persons) + " 個人。" : "") : "工具沒有找到可以換的資料，這不代表檔案裡沒有個資，請自己再看一遍。" }));
    // 需要人看的
    if (r.odd.length) box.push(el("p", { className: "er", textContent: "有 " + num(r.odd.length) + " 列的格式沒有把握（" + r.odd.slice(0, 5).map((i) => doc.rows[i].loc).join("、") + (r.odd.length > 5 ? "…" : "") + "），請回到上面指定，或在存檔後逐列看過。" }));
    if (r.dup.length) box.push(el("p", { className: "er", textContent: "同名但不同人：" + r.dup.slice(0, 5).join("、") + "。備註裡只寫名字時，分不出是哪一位，請自己確認。" }));
    if (r.cramped) box.push(el("p", { className: "er", textContent: "有 " + num(r.cramped) + " 處的欄位太窄，放不下代號，改用星號蓋掉。" }));
    const hint = []; doc.groups.forEach((g) => g.cols.forEach((c, i) => { if (c.hint && !c.type && c.how !== "keep") hint.push(g.name + "的「" + colName(c, i) + "」"); }));
    if (hint.length) box.push(el("p", { className: "er", textContent: hint.slice(0, 6).join("、") + "沒有處理，但內容可能認得出是誰。是的話請在上面改成病歷號或其他類別，再重新去個資。" }));
    if (r.left.length) box.push(drawLeft(r.left));
    else if (all) box.push(el("p", { className: "sm", textContent: "轉完後又掃了一次，沒有發現可疑的殘留。姓名沒有固定樣子，仍請自己看過。" }));
    // 前後對照
    const show = [], rows = el("tbody");
    for (const i of r.edits.keys()) { show.push(i); if (show.length >= 8) break; }
    show.forEach((i) => {
      const a = el("td", { className: "mono" }), b = el("td", { className: "mono" }), ed = r.edits.get(i);
      doc.rows[i].cells.forEach((c, k) => {
        const l = ed.get(k) || [], gap = k ? (doc.kind === "text" ? (doc.groups[doc.rows[i].g] && doc.groups[doc.rows[i].g].kind === "sep" ? doc.groups[doc.rows[i].g].sep : "") : "｜") : "";
        let p = 0;
        a.append(gap); b.append(gap);
        l.forEach((x) => { a.append(c.t.slice(p, x.s), el("del", { textContent: c.t.slice(x.s, x.e) })); b.append(c.t.slice(p, x.s), el("ins", { textContent: x.text })); p = x.e; });
        a.append(c.t.slice(p)); b.append(c.t.slice(p));
      });
      rows.append(el("tr", {}, el("td", { className: "sm", textContent: doc.rows[i].loc }), a, b));
    });
    if (show.length) box.push(el("details", { open: true }, el("summary", { textContent: "前後對照（前 " + show.length + " 列）" }), el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "位置" }), el("th", { textContent: "原本" }), el("th", { textContent: "換過之後" }))), rows))));
    if (all) {
      box.push(el("div", { className: "two" },
        el("div", { className: "panel" }, el("h3", { textContent: "1. 去個資後的檔案" }), el("p", { className: "sm nm1", textContent: f.out }), el("p", { textContent: "看過沒問題再拿去用。" }), el("div", { className: "bar" }, el("button", { className: "go", id: "save1", textContent: "存檔", onclick: () => save(f.out, r.bytes) }))),
        el("div", { className: "panel danger" }, el("h3", { textContent: "2. 對照表，不可以外傳" }), el("p", { className: "sm nm1", textContent: f.mapName }), el("p", { textContent: "這份檔案能還原出真實個資。請分開存放，不要一起寄出，也不要交給 AI。沒有它就不能還原。" }), el("div", { className: "bar" }, el("button", { id: "save2", textContent: "存對照表", onclick: () => save(f.mapName, f.map) })))));
      if (Object.keys(how).some((t) => how[t] === "mask")) box.push(el("p", { className: "sm", textContent: "選「部分遮蔽」時，檔案沒改過就能完整還原；如果之後會改內容，請用代號或擬真假資料，才認得出來。" }));
    }
    $("result").replaceChildren(el("div", { className: "box" }, ...box));
  }
  function drawLeft(left) {
    const picks = [], show = left.slice(0, 300), hard = left.filter((x) => x.hard).length;
    const box = el("section", { className: "panel oddbox" }, el("h3", { textContent: "可疑的殘留，請看一下（" + num(left.length) + " 項）" }), el("p", { textContent: "這些沒有換掉，因為工具不確定。是個資就勾起來，按下面的按鈕一起換。" + (hard ? "前 " + hard + " 項最像。" : "") }));
    box.append(el("div", { className: "scroll tall" }, el("table", {}, el("tbody", {}, ...show.map((x) => {
      const c = el("input", { type: "checkbox" }), t = select(D.TYPES.map((q) => [q, D.LABEL[q]]), x.type, () => { c.checked = true; }, x.text + " 的類別");
      c.setAttribute("aria-label", x.text); picks.push([x, c, t]);
      return el("tr", {}, el("td", {}, c), el("td", {}, el("b", { textContent: x.text })), el("td", { textContent: x.why + (x.n > 1 ? "，" + num(x.n) + " 處" : "") }), el("td", { className: "sm", textContent: x.loc }), el("td", {}, t));
    })))));
    if (left.length > show.length) box.append(el("p", { className: "sm", textContent: "只列出前 300 項。項目這麼多，通常是有欄位選錯了，請先回上面看一下。" }));
    box.append(el("div", { className: "bar" }, el("button", { textContent: "全部勾選", onclick: () => picks.forEach((p) => { p[1].checked = true; }) }), el("button", { className: "go", id: "again", textContent: "把勾選的也換掉", onclick: () => {
      const add = picks.filter((p) => p[1].checked && p[0].text.length > 1);
      if (!add.length) { say("還沒有勾選任何一項。", 4000); return; }
      add.forEach(([x, , t]) => { st.extra = st.extra.filter((q) => q.text !== x.text); st.extra.push({ text: x.text, type: t.value }); });
      drawExtra(); run();
    } })));
    return box;
  }

  /* ── 還原 ── */
  const back = { file: null, map: null };
  const ready = () => { $("undo").disabled = !(back.file && back.map); $("undone").replaceChildren(); };
  const take = (k, label) => async (file) => work("正在讀取檔案…", async () => {
    const bytes = await bytesOf(file);
    if (k === "map") { back.map = null; ready(); back.map = D.readMap(bytes); } else { if (D.kindOf(file.name) === "old") D.open(bytes, file.name, {}); back.file = { name: file.name, bytes }; }
    $(label).textContent = file.name; ready();
  });
  $("undo").onclick = () => work("正在還原…", async () => {
    const r = D.restore(back.file.bytes, D.kindOf(back.file.name), back.map), n = r.exact + r.byValue, name = "還原_" + back.file.name.replace(/^去個資_/, ""), box = [];
    const all = r.same && r.whole;
    box.push(el("h2", { textContent: all ? "已還原，和原檔完全相同" : n ? "換回 " + num(n) + " 處，請再看一次" : "沒有找到可以還原的資料" }));
    if (all) box.push(el("p", { className: "lead", textContent: "換回 " + num(n) + " 處。" + (D.kindOf(back.file.name) === "text" ? "每一個位元組都一樣。" : "每一格、每一段的文字都一樣。") }));
    else if (n) box.push(el("p", { className: "lead", textContent: "這個檔案在去個資之後改過，工具照對照表把認得出來的代號換回去。新增或改寫的內容請自己核對。" }));
    else box.push(el("p", { textContent: "請確認選的是同一次產生的檔案和對照表。" }));
    if (r.unsure) box.push(el("p", { className: "er", textContent: "有 " + num(r.unsure) + " 處是部分遮蔽，可能對到不只一個人，所以沒有換：" + r.missed.slice(0, 5).map((x) => x.text + "（" + x.loc + "）").join("、") + (r.unsure > 5 ? "…" : "") }));
    if (n) box.push(el("p", { className: "er", textContent: "還原後的檔案是真實個資，請照院內規定保存。" }), el("div", { className: "bar" }, el("button", { className: "go", id: "save3", textContent: "存檔", onclick: () => save(name, r.bytes) })));
    $("undone").replaceChildren(el("div", { className: "box" }, ...box));
  });

  function drop(zone, input, f) {
    input.onchange = () => { const x = input.files[0]; input.value = ""; if (x) f(x); };
    zone.ondragover = (e) => { e.preventDefault(); zone.classList.add("over1"); };
    zone.ondragleave = () => zone.classList.remove("over1");
    zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove("over1"); const x = e.dataTransfer.files[0]; if (x) f(x); };
  }
  addEventListener("dragover", (e) => e.preventDefault());
  addEventListener("drop", (e) => e.preventDefault());
  drop($("z1"), $("f1"), load); drop($("z2"), $("f2"), take("file", "l2")); drop($("z3"), $("f3"), take("map", "l3"));

  const route = () => {
    const undo = location.hash === "#restore";
    $("hide").hidden = undo; $("restore1").hidden = !undo;
    document.querySelectorAll(".tabs a").forEach((a) => { if ((a.getAttribute("href") === "#restore") === undo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  };
  addEventListener("hashchange", route);
  route();
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  function petal(g, r) {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-r * 0.75, -r * 0.3, -r * 0.6, -r * 0.95, -r * 0.18, -r);
    g.lineTo(0, -r * 0.82);
    g.lineTo(r * 0.18, -r);
    g.bezierCurveTo(r * 0.6, -r * 0.95, r * 0.75, -r * 0.3, 0, 0);
  }
  if (!still) {
    const cv = document.getElementById("petals"), g = cv.getContext("2d"), fall = [];
    const step = (t) => {
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.getBoundingClientRect().bottom > 0 && !document.hidden) {
        if (cv.width !== w || cv.height !== h) {
          cv.width = w;
          cv.height = h;
        }
        g.clearRect(0, 0, w, h);
        while (fall.length < Math.min(22, w / 45)) fall.push({ x: Math.random() * w * 1.2, y: Math.random() * h, r: 6 + Math.random() * 6, a: Math.random() * 7, p: Math.random() * 7, c: ["#ffe1ea", "#f9bfd1", "#f19ab7"][Math.floor(Math.random() * 3)] });
        for (const p of fall) {
          p.x += -0.6 + Math.sin(t / 900 + p.p) * 0.4;
          p.y += 0.6;
          p.a += 0.012;
          if (p.y > h + 10 || p.x < -20) {
            p.x = Math.random() * w * 1.2;
            p.y = -10;
          }
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.a);
          g.scale(1, 0.45 + Math.abs(Math.sin(t / 700 + p.p)) * 0.55);
          petal(g, p.r);
          g.fillStyle = p.c;
          g.fill();
          g.restore();
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
})();
