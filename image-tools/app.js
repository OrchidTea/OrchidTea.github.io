(() => {
  (() => {
    if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function(...k) {
      while (this.lastChild) this.lastChild.remove();
      this.append(...k);
    };
    if (!Array.prototype.at) Object.defineProperty(Array.prototype, "at", { value(i) {
      return this[i < 0 ? this.length + i : i];
    } });
    const $ = (id) => document.getElementById(id);
    const el = (tag, props = {}, ...kids) => {
      const e = Object.assign(document.createElement(tag), props);
      e.append(...kids);
      return e;
    };
    const size = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB";
    let quiet = 0;
    const say = (t, ms) => {
      clearTimeout(quiet);
      $("msg").textContent = t || "";
      $("msg").hidden = !t;
      if (ms) quiet = setTimeout(say, ms);
    };
    const tick = () => new Promise((r) => setTimeout(r, 20));
    const cleanName = (s) => s.replace(/\.(jpe?g?|jfif?|jif|png|webp|bmp|gif|hei[cf]|avif)$/i, "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || "圖片";
    class Oops extends Error {
    }
    const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC","WenQuanYi Zen Hei",sans-serif';
    const canvas = (w, h) => {
      const c = el("canvas", { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }), g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      return [c, g];
    };
    const unit = (c) => 900 / Math.min(Math.max(c.width, c.height), 1.6 * Math.min(c.width, c.height));
    const viewOf = async (it) => {
      const k = unit(it.src);
      return { width: it.src.width * k, height: it.src.height * k };
    };
    const flatPage = async (it) => ({ c: it.src });
    function textCanvas(text, { size: pt = 14, color = "#000", bold = false, k = 4 }) {
      const rows = String(text).split("\n"), font = `${bold ? "700" : "400"} ${pt * k}px ${FONT}`, m = document.createElement("canvas").getContext("2d");
      m.font = font;
      const w = Math.max(1, ...rows.map((s) => m.measureText(s).width)) + pt * k * 0.2, h = rows.length * pt * k * 1.35;
      const c = el("canvas", { width: Math.ceil(w), height: Math.ceil(h) }), g = c.getContext("2d");
      g.font = font;
      g.fillStyle = color;
      g.textBaseline = "middle";
      rows.forEach((s, i) => g.fillText(s, pt * k * 0.1, (i + 0.5) * pt * k * 1.35));
      return { c, w: c.width / k, h: c.height / k };
    }
    function trim(c) {
      const g = c.getContext("2d"), { width: w, height: h } = c, a = g.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 20) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      if (x1 <= x0 || y1 <= y0) return null;
      const t = el("canvas", { width: x1 - x0 + 9, height: y1 - y0 + 9 });
      t.getContext("2d").drawImage(c, 4 - x0, 4 - y0);
      return t;
    }
    const MARKS = {
      // 名稱、快捷鍵、圖示、滑鼠移過去的說明
      select: ["選取", "V", "M6 3l12 9-5.500 1.200L16 20l-2.600 1.100-3.400-6.700L6 18z", "移動、縮放或刪除已加上的東西"],
      text: ["加入文字", "T", "M5 7V4h14v3M12 4v16M9 20h6", "在頁面上點一下就能打字"],
      mark: ["螢光筆", "H", "M8 14l8-10 4 3-7 10H9zM9 17l-2 3H4l2.500-4M13 21h7", "拖曳標出重點"],
      ink: ["手寫", "D", "M4 20l1.500-5L16 4.500l3.500 3.500L9 18.500zM14 6.500l3.500 3.500", "用滑鼠或手寫筆畫線"],
      rect: ["方框", "R", "M4 6h16v12H4z", "可選空心或實心"],
      oval: ["圓框", "O", "M12 5.500c5 0 8.500 3 8.500 6.500s-3.500 6.500-8.500 6.500S3.500 15.500 3.500 12 7 5.500 12 5.500z", "可選空心或實心"],
      line: ["直線", "L", "M5 19L19 5", "按住 Shift 可畫水平或垂直線"],
      arrow: ["箭頭", "A", "M5 19L19 5M10 5h9v9", "從起點拖曳到要指的地方"],
      check: ["打勾", "C", "M4 13l5 5L20 6", "在頁面上點一下放上勾號"],
      image: ["加入圖片", "I", "M4 5h16v14H4zM4 16l5-5 4 4 3-2 4 3M15 9h1", "從這台電腦選一張圖片"],
      sign: ["簽名", "S", "M3 18c4-9 7-12 8-9s-5 9-2 9 3-4 5-4 1 3 6 2M4 21h16", "手寫、打字或用簽名圖片"],
      mosaic: ["馬賽克", "M", "M4 4h16v16H4zM9.300 4v16M14.700 4v16M4 9.300h16M4 14.700h16M5 5l3 3M10.500 10.500l3 3M16 16l3 3M16 5l3 3M5 16l3 3", "遮住個資，存檔後無法還原"],
      black: ["塗黑", "B", "M4 7h16v10H4zM5 9h14M5 11h14M5 13h14M5 15h14", "用黑色蓋掉個資，存檔後無法還原"],
      crop: ["框選範圍", "K", "M7 3v14h14M3 7h14v14", "拖曳框出要保留的範圍"]
    };
    const HIDE = ["mosaic", "black"], SHAPE = ["rect", "oval"], LINES = ["line", "arrow"], SCALE = ["text", "image"], SWATCH = ["#c2185b", "#d32f2f", "#1a5fb4", "#1b7f4b", "#ffd400", "#222222", "#ffffff"];
    const seeded = (a) => () => {
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    const canvasOf = (w, h) => el("canvas", { width: Math.round(w), height: Math.round(h) });
    const secret = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    function mosaic(src, x, y, w, h, cell, rnd) {
      const cols = Math.max(1, Math.round(w / cell)), rows = Math.max(1, Math.round(h / cell)), [s, g] = canvas(cols, rows);
      g.imageSmoothingQuality = "high";
      g.fillStyle = "#fff";
      g.fillRect(0, 0, cols, rows);
      g.drawImage(src, x, y, w, h, 0, 0, cols, rows);
      const im = g.getImageData(0, 0, cols, rows), a = im.data, n = cols * rows;
      for (let i = n - 1; i >= 0; i--) {
        const j = Math.floor(rnd() * (i + 1)), dim = rnd() * 60;
        for (let c2 = 0; c2 < 3; c2++) {
          const t = a[i * 4 + c2];
          a[i * 4 + c2] = a[j * 4 + c2] - dim;
          a[j * 4 + c2] = t;
        }
        a[i * 4 + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      const [c, d] = canvas(Math.max(1, w), Math.max(1, h));
      d.imageSmoothingEnabled = false;
      d.drawImage(s, 0, 0, c.width, c.height);
      return c;
    }
    function paintMark(o, W, H, k, base) {
      const w = Math.max(2, o.w * W * k), h = Math.max(2, o.h * H * k);
      if (o.type === "mosaic") {
        const q = base.width / W;
        return mosaic(base, o.x * base.width, o.y * base.height, Math.max(1, o.w * base.width), Math.max(1, o.h * base.height), o.cell * q, seeded(o.seed));
      }
      const c = el("canvas", { width: Math.ceil(w), height: Math.ceil(h) }), g = c.getContext("2d"), L = (o.line || 0) * k;
      g.strokeStyle = g.fillStyle = o.color || "#000";
      g.lineWidth = L;
      g.lineCap = g.lineJoin = "round";
      if (o.type === "text") {
        const t = textCanvas(o.text, { ...o, k });
        g.drawImage(t.c, 0, 0, w, h);
      } else if (o.type === "image") g.drawImage(o.pic, 0, 0, w, h);
      else if (SHAPE.includes(o.type)) {
        const p = o.fill ? 0 : L / 2;
        g.lineJoin = "miter";
        g.globalAlpha = o.fill ? o.op : 1;
        g.beginPath();
        if (o.type === "rect") g.rect(p, p, Math.max(0, w - 2 * p), Math.max(0, h - 2 * p));
        else g.ellipse(w / 2, h / 2, Math.max(0, w / 2 - p), Math.max(0, h / 2 - p), 0, 0, 7);
        o.fill ? g.fill() : g.stroke();
      } else if (o.type === "mark") {
        g.globalAlpha = 0.38;
        g.fillRect(0, 0, w, h);
      } else if (o.type === "black") {
        g.fillStyle = "#000";
        g.fillRect(0, 0, w, h);
      } else if (o.type === "ink") {
        g.beginPath();
        o.pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x * w, y * h));
        g.stroke();
      } else if (LINES.includes(o.type)) {
        const [x1, y1, x2, y2] = o.ends.map((v, i) => i % 2 ? (v - o.y) * H * k : (v - o.x) * W * k), a = Math.atan2(y2 - y1, x2 - x1), r = o.type === "arrow" ? Math.min(head(o) * k, Math.hypot(x2 - x1, y2 - y1)) : 0;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2 - Math.cos(a) * r * 0.7, y2 - Math.sin(a) * r * 0.7);
        g.stroke();
        if (r) {
          g.beginPath();
          g.moveTo(x2, y2);
          for (const d of [0.42, -0.42]) g.lineTo(x2 - Math.cos(a + d) * r, y2 - Math.sin(a + d) * r);
          g.fill();
        }
      }
      return c;
    }
    const head = (o) => 6 + o.line * 3;
    function paintAll(g, W, H, vp, list) {
      for (const b of list || []) {
        if (b.type === "crop") continue;
        if (HIDE.includes(b.type)) {
          const x = Math.floor(b.x * W), y = Math.floor(b.y * H), w = Math.ceil((b.x + b.w) * W) - x, h = Math.ceil((b.y + b.h) * H) - y;
          if (b.type === "black") {
            g.fillStyle = "#000";
            g.fillRect(x, y, w, h);
          } else g.drawImage(mosaic(g.canvas, x, y, w, h, b.cell * W / vp.width, secret), x, y, w, h);
        } else g.drawImage(paintMark(b, vp.width, vp.height, W / vp.width), b.x * W, b.y * H, b.w * W, b.h * H);
      }
    }
    function editRun(tag, empty) {
      return async ([it], o, objs) => {
        const all = objs.flatMap((a) => a || []);
        if (!all.length) throw new Oops(empty);
        const name = `${cleanName(it.name)}_${tag}.pdf`;
        if (all.some((b) => HIDE.includes(b.type))) {
          const vps = [];
          for (let n = 0; n < it.pages; n++) vps.push(await viewOf(it, n));
          const bytes = await flatPdf(it, 2600, 0.9, (g, W, H, n) => paintAll(g, W, H, vps[n], objs[n]));
          return { files: [[name, bytes]], notes: ["整份已轉成圖片，馬賽克和塗黑底下的內容已經刪除，無法還原。文字也不能再選取，需要搜尋時可以再做「文字辨識 OCR」。", "請逐頁檢查，確認每一處個資都有遮到。檔名如果含有個資，也請一併修改。"] };
        }
        const doc = await whole(it);
        for (const [n, list] of objs.entries()) for (const b of list || []) {
          const vp = await viewOf(it, n);
          stamp(doc.getPages()[n], vp, await doc.embedPng(await png(paintMark(b, vp.width, vp.height, 3))), b);
        }
        return { files: [[name, await finish(doc)]], notes: all.some((b) => SHAPE.includes(b.type) && b.fill) ? ["實心圖形只是蓋在上面，底下的文字仍可能被複製出來。如果是要遮個資，請改用「馬賽克」或「塗黑」。"] : [] };
      };
    }
    function toolIcon(id, d = MARKS[id][2]) {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path");
      s.setAttribute("viewBox", "0 0 24 24");
      s.setAttribute("aria-hidden", "true");
      p.setAttribute("d", d);
      s.append(p);
      return s;
    }
    function stage(it, tool, box, changed) {
      const objs = [], many = tool.marks.length > 1, first = tool.marks[0], cache = /* @__PURE__ */ new WeakMap();
      const pen = { text: { size: 16, color: "#222222", bold: false }, check: { size: 20, color: "#c2185b" }, mark: { color: "#ffd400" }, ink: { color: "#1a5fb4", line: 2.5 }, rect: { color: "#c2185b", line: 2.5, fill: false, op: 1 }, oval: { color: "#c2185b", line: 2.5, fill: false, op: 1 }, line: { color: "#c2185b", line: 2.5 }, arrow: { color: "#c2185b", line: 2.5 }, mosaic: { cell: 10 }, black: {}, crop: { ratio: 0 } };
      let zoomed = false;
      let n = 0, mode = tool.id === "edit" || tool.id === "image" || first === "sign" ? "select" : first, sel = null, vp, base, z = 1, run = 0, shown = "", typing = null, tap = {}, at = 0;
      const states = [{ l: [], src: it.src }], flat = tool.id === "image", wide = tool.id === "edit" || flat;
      const here = () => objs[n] ||= [], idle = () => mode === "select";
      const props = el("div", { className: "eprops" }), hint = el("div", { className: "ehint" }), rail = el("div", { className: "rail", role: "toolbar", ariaLabel: "編輯工具", ariaOrientation: "vertical" }), panel = el("div", { className: "panel", hidden: true }), sheet = el("div", { className: "sheet" }), desk = el("div", { className: "desk" }, sheet), tag = el("div", { className: "etag", role: "tooltip", hidden: true });
      const small = (t, title, id, onclick) => {
        const b = el("button", { id, onclick, title }, t.length > 2 ? toolIcon(null, t) : t);
        b.setAttribute("aria-label", title);
        return b;
      };
      const pageNo = el("input", { type: "number", min: 1, max: it.pages, id: "pgn", ariaLabel: "頁碼" }), pct = el("span", { className: "pct" });
      pageNo.onchange = () => go(Math.max(1, Math.min(it.pages, Math.round(+pageNo.value) || 1)) - 1);
      const acts = el("div", { className: "eacts" }, small("M9 7L4 12l5 5M4 12h10a5.500 5.500 0 0 1 0 8h-2", "復原（Ctrl+Z）", "eun", () => step(-1)), small("M15 7l5 5-5 5M20 12H10a5.500 5.500 0 0 0 0 8h2", "重做（Ctrl+Y）", "ere", () => step(1)), small("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", "刪除選取的東西（Delete）", "del", () => remove())), views = el("div", { className: "eacts" }, el("span", { className: "grp" }, small("−", "縮小", "zo", () => zoom(z / 1.25)), pct, small("+", "放大", "zi", () => zoom(z * 1.25)), small("M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3", "讓頁面符合視窗寬度", "zf", () => zoom(fit()))), el("span", { className: "grp" }, small("‹", "上一頁", "pv", () => go(n - 1)), pageNo, `/ ${it.pages}`, small("›", "下一頁", "nx", () => go(n + 1))));
      const snap = () => objs.map((l) => (l || []).map((b) => ({ ...b })));
      const commit = () => {
        states.length = at + 1;
        states.push({ l: snap(), src: it.src });
        at++;
        trimStates();
        changed();
        paint();
      };
      const trimStates = () => {
        const all = [...new Set(states.map((s) => s.src))];
        while (all.length > 6 && states[0].src === all[0] && at > 0) {
          while (states[0].src === all[0]) {
            states.shift();
            at--;
          }
          all.shift();
        }
      };
      const step = (d) => {
        if (typing) typing();
        if (at + d < 0 || at + d >= states.length) return;
        at += d;
        objs.length = 0;
        for (const l of states[at].l) objs.push((l || []).map((b) => ({ ...b })));
        sel = null;
        changed();
        if (it.src !== states[at].src) {
          it.src = states[at].src;
          reload();
        } else paint();
      };
      const noCrop = () => {
        const k = here().findIndex((b) => b.type === "crop");
        if (k >= 0) here().splice(k, 1);
      };
      const baked = () => {
        if (typing) typing();
        noCrop();
        const c = canvasOf(it.src.width, it.src.height), g = c.getContext("2d");
        g.drawImage(it.src, 0, 0);
        paintAll(g, c.width, c.height, vp, here());
        return c;
      };
      const swap = async (c) => {
        objs.length = 0;
        it.src = c;
        sel = null;
        states.length = at + 1;
        states.push({ l: [], src: c });
        at++;
        trimStates();
        mode = "select";
        changed();
        await reload();
      };
      const reload = async () => {
        zoomed = false;
        await go(0);
      };
      const keepRatio = (b, h = "se") => {
        const q = +pen.crop.ratio;
        if (!flat || !q || b.type !== "crop") return;
        let w = b.w * vp.width, H = w / q;
        const right = b.x + b.w, low = b.y + b.h, roomH = (h.includes("n") ? low : 1 - b.y) * vp.height;
        if (H > roomH) {
          H = roomH;
          w = H * q;
        }
        b.w = w / vp.width;
        b.h = H / vp.height;
        if (h.includes("w")) b.x = right - b.w;
        if (h.includes("n")) b.y = low - b.h;
      };
      const api = { baked, swap, panel };
      const add2 = (b) => {
        noCrop();
        here().push(b);
        sel = b;
        commit();
      };
      const remove = () => {
        if (!sel) return;
        here().splice(here().indexOf(sel), 1);
        sel = null;
        commit();
      };
      const drop2 = (c, w, extra) => {
        const W = Math.min(w, vp.width * 0.8), H = W * c.height / c.width, d = desk.getBoundingClientRect(), s = sheet.getBoundingClientRect(), cy = Math.max(0.1, Math.min(0.9, (d.top + d.height / 2 - s.top) / s.height));
        mode = "select";
        add2({ type: "image", pic: c, x: 0.5 - W / vp.width / 2, y: Math.max(0, cy - H / vp.height / 2), w: W / vp.width, h: H / vp.height, ...extra });
      };
      const fitText = (b) => {
        const t = textCanvas(b.text || " ", { ...b, k: 4 });
        b.w = t.w / vp.width;
        b.h = t.h / vp.height;
      };
      const setEnds = (b, e) => {
        const m = (b.type === "arrow" ? head(b) * 0.6 : 0) + b.line, mx = m / vp.width, my = m / vp.height;
        b.ends = e;
        b.x = Math.min(e[0], e[2]) - mx;
        b.y = Math.min(e[1], e[3]) - my;
        b.w = Math.abs(e[0] - e[2]) + 2 * mx;
        b.h = Math.abs(e[1] - e[3]) + 2 * my;
      };
      function pick(m) {
        var _a;
        if (typing) typing();
        hideTag();
        if (m === "image") {
          const f = el("input", { type: "file", accept: "image/*" });
          f.onchange = async () => {
            if (!f.files[0]) return;
            try {
              drop2(await createImageBitmap(f.files[0]), 200);
            } catch {
              say("無法讀取這張圖片。", 5e3);
            }
          };
          f.click();
          return;
        }
        if (m === "sign") return signPad();
        if ((_a = tool.acts) == null ? void 0 : _a[m]) return tool.acts[m](api);
        if (flat) noCrop();
        mode = m;
        if (sel && m !== "select") sel = null;
        paint();
      }
      const hideTag = () => tag.hidden = true;
      function showTag(b, m) {
        const r = b.getBoundingClientRect();
        tag.replaceChildren(el("b", { textContent: `${MARKS[m][0]}（${MARKS[m][1]}）` }), MARKS[m][3]);
        tag.hidden = false;
        tag.style.left = r.right + 10 + "px";
        tag.style.top = r.top + r.height / 2 + "px";
      }
      for (const m of many ? ["select", ...tool.marks] : []) {
        const b = el("button", { id: "mk-" + m, onclick: () => pick(m) }, toolIcon(m));
        b.setAttribute("aria-label", MARKS[m][0]);
        b.setAttribute("aria-keyshortcuts", MARKS[m][1]);
        b.onpointerenter = (e) => {
          if (e.pointerType !== "touch") showTag(b, m);
        };
        b.onpointerleave = hideTag;
        b.onfocus = () => {
          try {
            if (b.matches(":focus-visible")) showTag(b, m);
          } catch {
          }
        };
        b.onblur = hideTag;
        if (["rect", "check", "mosaic"].includes(m) && tool.id === "edit") b.classList.add("gap");
        if (m === "text" && flat) b.classList.add("gap");
        b.mark = m;
        rail.append(b);
      }
      function props_() {
        var _a;
        const t = (sel == null ? void 0 : sel.type) === "image" ? "image" : (sel == null ? void 0 : sel.type) || mode, key = t + "|" + (sel ? here().indexOf(sel) + "/" + at : "-") + "|" + ((_a = sel || pen[t]) == null ? void 0 : _a.fill);
        if (key === shown) return;
        shown = key;
        const src = sel || pen[t] || {}, put = (o, done = true) => {
          if (pen[t]) Object.assign(pen[t], o);
          if (sel) {
            Object.assign(sel, o);
            if (sel.type === "text") fitText(sel);
            if (sel.ends) setEnds(sel, sel.ends);
            keepRatio(sel);
            done ? (states.length = at + 1, states.push({ l: snap(), src: it.src }), at++, changed()) : 0;
            shown = "";
            if (!done) shown = key;
          }
          paint();
        };
        const kids = [el("b", { textContent: tool.marks.length === 1 && !sel ? MARKS[first][0] : (MARKS[t] || MARKS.image)[0] })], choose = (label, id, k, list) => {
          const s = el("select", { id }, ...list.map(([v, n2]) => new Option(n2, v)));
          s.value = String(src[k]);
          if (s.selectedIndex < 0) {
            s.prepend(new Option(String(src[k]), src[k]));
            s.selectedIndex = 0;
          }
          s.onchange = () => put({ [k]: +s.value });
          return el("label", {}, label, s);
        };
        if (first === "sign" && !many) kids.push(el("button", { id: "mk-sign", textContent: "加入簽名", onclick: signPad }));
        if (SHAPE.includes(t)) kids.push(el("span", { className: "seg", role: "group", ariaLabel: "填滿方式" }, ...[["空心", false], ["實心", true]].map(([n2, v]) => {
          const b = el("button", { textContent: n2, id: v ? "solid" : "hollow", onclick: () => {
            put({ fill: v });
            shown = "";
            props_();
          } });
          b.setAttribute("aria-pressed", !!src.fill === v);
          return b;
        })));
        if ("color" in src && t !== "black") {
          const c = el("input", { type: "color", value: src.color, id: "pen", ariaLabel: "自訂顏色", title: "自訂顏色" });
          c.oninput = () => put({ color: c.value }, false);
          c.onchange = () => put({ color: c.value });
          kids.push(el("span", { className: "sw", role: "group", ariaLabel: "顏色" }, ...SWATCH.map((v, i) => {
            const b = el("button", { onclick: () => {
              put({ color: v });
              c.value = v;
            }, title: ["桃紅", "紅", "藍", "綠", "黃", "黑", "白"][i] });
            b.setAttribute("aria-label", b.title);
            b.style.background = v;
            return b;
          }), c));
        }
        if (t === "text" || t === "check") {
          const s = el("input", { type: "number", value: src.size, min: 6, max: 200, id: "txts" });
          s.onchange = () => put({ size: Math.max(6, Math.min(200, +s.value || 16)) });
          kids.push(el("label", {}, "大小", s));
        }
        if (t === "text") {
          const b = el("button", { textContent: "粗體", id: "txtb", onclick: () => {
            put({ bold: !(sel || pen.text).bold });
            shown = "";
            props_();
          } });
          b.setAttribute("aria-pressed", !!src.bold);
          kids.push(b);
        }
        if ("line" in src && !src.fill) kids.push(choose("粗細", "pline", "line", [["1", "細"], ["2.5", "中"], ["4", "粗"], ["7", "特粗"]]));
        if (SHAPE.includes(t) && src.fill) kids.push(choose("濃度", "pop", "op", [["1", "不透明"], ["0.6", "半透明"], ["0.3", "淡"]]));
        if (t === "crop" && flat) {
          kids.push(choose("比例", "pratio", "ratio", [["0", "自由"], ["1", "1:1"], [String(4 / 3), "4:3"], [String(3 / 4), "3:4"], [String(16 / 9), "16:9"], [String(35 / 45), "證件照 3.5×4.5"]]));
          if (sel) kids.push(el("button", { textContent: "套用裁切", id: "cropok", onclick: () => {
            const { x, y, w, h } = sel, c = baked(), a = Math.round(x * c.width), b = Math.round(y * c.height), o = canvasOf(Math.max(1, Math.round(w * c.width)), Math.max(1, Math.round(h * c.height)));
            o.getContext("2d").drawImage(c, -a, -b);
            swap(o);
          } }));
        }
        if (t === "mosaic") kids.push(choose("格子", "pcell", "cell", [["6", "小"], ["10", "中"], ["16", "大"]]));
        props.replaceChildren(...kids);
        hint.textContent = HIDE.includes(t) && flat ? "遮住的內容在存檔時會真的刪除，不能還原。原本的照片檔不會改變。" : t === "crop" && flat ? sel ? "調整好範圍後，按「套用裁切」。" : "拖曳框出要保留的範圍。" : HIDE.includes(t) ? "存檔時整份會轉成圖片，遮住的內容會真的刪除，不能還原。" : SHAPE.includes(t) && src.fill && !flat ? "實心圖形只是蓋在上面，底下的字仍能被複製。遮個資請用「馬賽克」或「塗黑」。" : sel ? (t === "text" ? "點兩下修改文字。" : "") + "拖曳可以移動，拉圓點改大小，按 Delete 刪除。" : t === "select" ? many ? "從左邊選工具，或點選頁面上已加的東西來移動、改大小。" : "簽名放上去之後，可以拖曳位置、拉圓點改大小。" : MARKS[t][3] + "。";
      }
      function type(b, fresh) {
        if (typing) typing();
        sel = b;
        mode = "select";
        const s = sheet.clientWidth / vp.width, was = b.text, t = el("textarea", { className: "tx", value: b.text, id: "txt", ariaLabel: "文字內容", spellcheck: false, wrap: "off" });
        const size2 = () => {
          b.text = t.value;
          fitText(b);
          t.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * vp.width * s + b.size * s * 1.5}px;height:${b.h * vp.height * s + 4}px;font:${b.bold ? 700 : 400} ${b.size * s}px/1.35 ${FONT};color:${b.color};padding:0 ${b.size * s * 0.1}px`;
        };
        typing = () => {
          typing = null;
          t.onblur = null;
          t.remove();
          if (!b.text.trim()) {
            here().splice(here().indexOf(b), 1);
            if (sel === b) sel = null;
            if (!fresh) commit();
            else paint();
          } else if (fresh || b.text !== was) commit();
          else paint();
        };
        t.oninput = size2;
        t.onblur = () => typing == null ? void 0 : typing();
        t.onpointerdown = (e) => e.stopPropagation();
        t.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === "Escape" && !e.isComposing) {
            e.preventDefault();
            typing == null ? void 0 : typing();
            box.focus({ preventScroll: true });
          }
        };
        sheet.append(t);
        size2();
        paint();
        t.focus({ preventScroll: true });
        t.select();
      }
      function signPad() {
        const pad = el("canvas", { width: 900, height: 300, className: "pad" }), g = pad.getContext("2d"), name = el("input", { type: "text", placeholder: "或在這裡打上姓名", ariaLabel: "用打字的簽名", id: "sgname" }), pic2 = el("input", { type: "file", accept: "image/*", ariaLabel: "簽名圖片", id: "sgpic" });
        let on = false, used = false;
        g.lineWidth = 6;
        g.lineCap = g.lineJoin = "round";
        g.strokeStyle = "#1a2a6c";
        const pt = (e) => {
          const r = pad.getBoundingClientRect();
          return [(e.clientX - r.left) * 900 / r.width, (e.clientY - r.top) * 300 / r.height];
        };
        pad.onpointerdown = (e) => {
          on = used = true;
          pad.setPointerCapture(e.pointerId);
          g.beginPath();
          g.moveTo(...pt(e));
        };
        pad.onpointermove = (e) => {
          if (on) {
            g.lineTo(...pt(e));
            g.stroke();
          }
        };
        pad.onpointerup = () => on = false;
        const use = async () => {
          let c = pad;
          if (pic2.files[0]) {
            try {
              const b = await createImageBitmap(pic2.files[0]), k = Math.min(1, 1200 / b.width);
              c = el("canvas", { width: b.width * k, height: b.height * k });
              c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
              const x = c.getContext("2d"), im = x.getImageData(0, 0, c.width, c.height), a = im.data;
              for (let i = 0; i < a.length; i += 4) {
                const y = (a[i] + a[i + 1] + a[i + 2]) / 3;
                a[i + 3] = Math.min(a[i + 3], Math.max(0, Math.min(255, (215 - y) * 4)));
              }
              x.putImageData(im, 0, 0);
            } catch {
              return say("無法讀取這張圖片。", 5e3);
            }
          } else if (name.value.trim()) c = textCanvas(name.value.trim(), { size: 40, color: "#1a2a6c" }).c;
          else if (!used) return say("請先手寫、打字或選一張簽名圖片。", 5e3);
          const t = trim(c);
          if (!t) return say("沒有讀到簽名，請再試一次。", 5e3);
          panel.hidden = true;
          say("");
          drop2(t, 150);
        };
        panel.replaceChildren(el("p", { textContent: "用滑鼠或手指在框裡簽名" }), pad, el("div", { className: "set" }, name, el("label", {}, "或選擇簽名圖片（白底會自動去除）", pic2)), el("div", { className: "bar" }, el("button", { className: "go", textContent: "放到頁面上", id: "sguse", onclick: use }), el("button", { textContent: "重寫", onclick: () => {
          g.clearRect(0, 0, 900, 300);
          used = false;
        } }), el("button", { textContent: "取消", onclick: () => panel.hidden = true })));
        panel.hidden = false;
        panel.scrollIntoView({ block: "nearest" });
      }
      function paint() {
        var _a;
        if (!base) return;
        sheet.querySelectorAll(".ob").forEach((x) => x.remove());
        const tx = sheet.querySelector(".tx");
        for (const b of here()) {
          if (typing && b === sel && tx) continue;
          const d = el("div", { className: "ob" + (b === sel ? " on" : "") + (b.type === "crop" ? " crop" : "") });
          d.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`;
          if (b.type !== "crop") {
            const { pic: pic2, ...rest } = b, key = JSON.stringify(b.type === "mosaic" ? rest : { ...rest, x: 0, y: 0, ends: (_a = b.ends) == null ? void 0 : _a.map((v, i) => +(v - (i % 2 ? b.y : b.x)).toFixed(6)) });
            let c = cache.get(b);
            if ((c == null ? void 0 : c.key) !== key) cache.set(b, c = { key, c: paintMark(b, vp.width, vp.height, 2, base) });
            d.append(c.c);
          }
          if (b === sel) for (const h of LINES.includes(b.type) ? ["a", "b"] : SCALE.includes(b.type) ? ["nw", "ne", "sw", "se"] : ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
            const i = el("i");
            i.dataset.h = h;
            if (h.length === 1 && "ab".includes(h)) {
              const j = h === "a" ? 0 : 2;
              i.style.left = (b.ends[j] - b.x) / b.w * 100 + "%";
              i.style.top = (b.ends[j + 1] - b.y) / b.h * 100 + "%";
            }
            d.append(i);
          }
          d.ob = b;
          sheet.append(d);
        }
        sheet.classList.toggle("draw", !idle());
        for (const b of rail.children) b.setAttribute("aria-pressed", b.mark === mode);
        $("del") && ($("del").disabled = !sel, $("eun").disabled = !at, $("ere").disabled = at === states.length - 1);
        props_();
      }
      sheet.onpointerdown = (e) => {
        var _a, _b;
        if (e.button) return;
        if (typing) typing();
        const r = sheet.getBoundingClientRect(), C = (v) => Math.max(0, Math.min(1, v)), X = (v) => C((v - r.left) / r.width), Y = (v) => C((v - r.top) / r.height), x0 = X(e.clientX), y0 = Y(e.clientY), hit = (_a = e.target.closest(".ob")) == null ? void 0 : _a.ob, h = (_b = e.target.dataset) == null ? void 0 : _b.h;
        e.preventDefault();
        box.focus({ preventScroll: true });
        let move, moved = false, fresh = null;
        if ((hit == null ? void 0 : hit.type) === "text" && idle() && !h && tap.b === hit && e.timeStamp - tap.t < 450) {
          tap = {};
          return type(hit);
        }
        tap = { b: hit, t: e.timeStamp };
        if (hit && (idle() || hit === sel)) {
          sel = hit;
          const s = { ...hit };
          paint();
          move = (x, y, v) => {
            if (!h) {
              const dx = x - x0, dy = y - y0;
              hit.x = s.x + dx;
              hit.y = s.y + dy;
              if (s.ends) hit.ends = s.ends.map((q, i) => q + (i % 2 ? dy : dx));
            } else if (s.ends) setEnds(hit, h === "a" ? [x, y, s.ends[2], s.ends[3]] : [s.ends[0], s.ends[1], x, y]);
            else if (SCALE.includes(hit.type)) {
              const k = Math.max(0.08, (h.includes("e") ? x - s.x : s.x + s.w - x) / s.w);
              if (hit.type === "text") {
                hit.size = Math.max(6, Math.min(200, Math.round(s.size * k)));
                fitText(hit);
              } else {
                hit.w = s.w * k;
                hit.h = s.h * k;
              }
              if (h.includes("w")) hit.x = s.x + s.w - hit.w;
              if (h.includes("n")) hit.y = s.y + s.h - hit.h;
            } else {
              if (h.includes("e")) hit.w = Math.max(6e-3, x - s.x);
              if (h.includes("s")) hit.h = Math.max(4e-3, y - s.y);
              if (h.includes("w")) {
                hit.x = Math.min(x, s.x + s.w - 6e-3);
                hit.w = s.x + s.w - hit.x;
              }
              if (h.includes("n")) {
                hit.y = Math.min(y, s.y + s.h - 4e-3);
                hit.h = s.y + s.h - hit.y;
              }
              keepRatio(hit, h);
            }
          };
        } else if (idle()) {
          sel = null;
          paint();
          return;
        } else if (mode === "text" || mode === "check") {
          const b = { type: "text", text: mode === "check" ? "✓" : "", ...pen[mode], x: x0, y: y0 };
          fitText(b);
          b.y = Math.max(0, y0 - b.h / 2);
          if (mode === "check") {
            b.x = Math.max(0, x0 - b.w / 2);
            add2(b);
            sel = null;
            paint();
          } else {
            here().push(b);
            type(b, true);
          }
          return;
        } else {
          const b = fresh = { type: mode, ...pen[mode], x: x0, y: y0, w: 0, h: 0 }, raw = [[x0, y0]];
          if (mode === "mosaic") b.seed = secret() * 4294967296 | 0;
          noCrop();
          if (LINES.includes(mode)) setEnds(b, [x0, y0, x0, y0]);
          if (mode === "ink") b.pts = [[0, 0]];
          here().push(b);
          sel = null;
          move = (x, y, v) => {
            if (mode === "ink") {
              raw.push([x, y]);
              const m = b.line / vp.width, xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]);
              b.x = Math.min(...xs) - m;
              b.y = Math.min(...ys) - m;
              b.w = Math.max(...xs) - b.x + m;
              b.h = Math.max(...ys) - b.y + m;
              b.pts = raw.map(([p, q]) => [(p - b.x) / b.w, (q - b.y) / b.h]);
              return;
            }
            const dx = Math.abs(x - x0) * vp.width, dy = Math.abs(y - y0) * vp.height;
            if (LINES.includes(mode)) {
              if (v.shiftKey) dx > dy ? y = y0 : x = x0;
              setEnds(b, [x0, y0, x, y]);
              return;
            }
            if (v.shiftKey && SHAPE.includes(mode)) {
              const m = Math.min(dx, dy);
              x = x0 + Math.sign(x - x0) * m / vp.width;
              y = y0 + Math.sign(y - y0) * m / vp.height;
            }
            b.x = Math.min(x0, x);
            b.y = Math.min(y0, y);
            b.w = Math.abs(x - x0);
            b.h = Math.abs(y - y0);
            keepRatio(b, (y < y0 ? "n" : "s") + (x < x0 ? "w" : "e"));
          };
        }
        sheet.setPointerCapture(e.pointerId);
        sheet.onpointermove = (v) => {
          if (!moved && Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 3) return;
          moved = true;
          move(X(v.clientX), Y(v.clientY), v);
          paint();
        };
        sheet.onpointerup = sheet.onpointercancel = () => {
          sheet.onpointermove = sheet.onpointerup = sheet.onpointercancel = null;
          if (fresh) {
            const tiny = !moved || !fresh.ends && mode !== "ink" && (fresh.w < 4e-3 || fresh.h < 2e-3);
            if (tiny) {
              here().splice(here().indexOf(fresh), 1);
              if (mode === "crop") changed();
              return paint();
            }
            sel = mode === "ink" ? null : fresh;
          }
          if (moved) commit();
          else paint();
        };
      };
      box.onkeydown = (e) => {
        if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
        const c = e.ctrlKey || e.metaKey;
        if (c && e.code === "KeyZ") {
          e.preventDefault();
          return step(e.shiftKey ? 1 : -1);
        }
        if (c && e.code === "KeyY") {
          e.preventDefault();
          return step(1);
        }
        if (c || e.altKey) return;
        if ((e.key === "Delete" || e.key === "Backspace") && sel) {
          e.preventDefault();
          return remove();
        }
        if (e.key === "Enter" && (sel == null ? void 0 : sel.type) === "text" && e.target.tagName !== "BUTTON") {
          e.preventDefault();
          return type(sel);
        }
        if (e.key === "Escape") {
          if (flat) noCrop();
          sel = null;
          if (many) mode = "select";
          return paint();
        }
        if (sel && /^Arrow/.test(e.key) && !e.target.closest(".rail")) {
          e.preventDefault();
          const d = e.shiftKey ? 10 : 1, dx = { ArrowLeft: -d, ArrowRight: d }[e.key] / vp.width || 0, dy = { ArrowUp: -d, ArrowDown: d }[e.key] / vp.height || 0;
          sel.x += dx;
          sel.y += dy;
          if (sel.ends) sel.ends = sel.ends.map((q, i) => q + (i % 2 ? dy : dx));
          return commit();
        }
        if (many) {
          const m = ["select", ...tool.marks].find((m2) => "Key" + MARKS[m2][1] === e.code);
          if (m) {
            e.preventDefault();
            pick(m);
          }
        }
      };
      box.tabIndex = -1;
      const fit = () => Math.max(0.2, (desk.clientWidth - 28) / vp.width);
      function zoom(v) {
        if (typing) typing();
        const mx = (desk.scrollLeft + desk.clientWidth / 2) / desk.scrollWidth, my = (desk.scrollTop + desk.clientHeight / 2) / desk.scrollHeight;
        z = Math.max(0.25, Math.min(5, v));
        sheet.style.width = vp.width * z + "px";
        pct.textContent = Math.round(flat ? z * vp.width / it.src.width * 100 : z * 75) + "%";
        desk.scrollLeft = mx * desk.scrollWidth - desk.clientWidth / 2;
        desk.scrollTop = my * desk.scrollHeight - desk.clientHeight / 2;
      }
      desk.addEventListener("wheel", (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        zoom(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
      }, { passive: false });
      async function go(i) {
        pageNo.value = n + 1;
        if (i < 0 || i >= it.pages) return;
        if (typing) typing();
        const me = ++run, v = await viewOf(it, i), s = await flatPage(it, i, 2400);
        if (me !== run) return;
        const start = !base;
        n = i;
        sel = null;
        vp = v;
        base = s.c;
        pageNo.value = n + 1;
        sheet.style.aspectRatio = `${vp.width} / ${vp.height}`;
        sheet.replaceChildren(base);
        $("pv").disabled = !n;
        $("nx").disabled = n === it.pages - 1;
        if (start || flat && !zoomed) {
          zoomed = true;
          if (flat) z = 1;
          zoom(flat ? vp.height > vp.width * 1.7 ? Math.min(fit(), it.src.width / vp.width) : Math.min(fit(), (desk.clientHeight - 28) / vp.height) : vp.width > vp.height ? fit() : Math.min(fit(), 1.4));
        } else zoom(z);
        desk.scrollTop = 0;
        shown = "";
        paint();
        if (start && wide) {
          frame.scrollIntoView({ block: "start" });
          box.focus({ preventScroll: true });
        }
      }
      const frame = el("div", { className: "ed" + (many ? "" : " one") + (flat ? " img" : "") }, el("div", { className: "etop" }, props, acts), el("div", { className: "ebar" }, hint, views), rail, desk);
      box.append(panel, frame, tag);
      go(0);
      return Object.assign(() => {
        if (typing) typing();
        return objs;
      }, { api });
    }
    const BINS = 48, TOL = 3, LONGEST = 3e4;
    function features(g, W, H) {
      const d = g.getImageData(0, 0, W, H).data, f = new Float32Array(H * BINS);
      for (let b = 0; b < BINS; b++) {
        const a = Math.floor(b * W / BINS), z = Math.floor((b + 1) * W / BINS), n = Math.ceil((z - a) / 2);
        for (let y = 0; y < H; y++) {
          let s = 0;
          for (let x = a, i = (y * W + a) * 4; x < z; x += 2, i += 8) s += d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1;
          f[y * BINS + b] = s / n;
        }
      }
      return f;
    }
    function shift(F, P, H) {
      let changed = 0, edges = 0, kept = 0;
      const list = [];
      for (let y = 1; y < H; y++) for (let b = 0; b < BINS; b++) {
        const i = y * BINS + b, c = Math.abs(F[i] - P[i]) > TOL, e = Math.abs(F[i] - F[i - BINS]) > TOL;
        if (c) changed++;
        if (e) {
          edges++;
          if (c) list.push(i);
          else kept++;
        }
      }
      if (changed < 30) return 0;
      const step = Math.max(1, list.length / 700), pick = [];
      for (let k = 0; k < list.length; k += step) pick.push(list[Math.floor(k)]);
      const need = Math.max(10, pick.length * 0.1);
      let best = 0, at = 0;
      for (let m = 1; m < H; m++) for (const dy of [m, -m]) {
        let n = 0, ok = 0;
        for (const i of pick) {
          const j = i + dy * BINS;
          if (j < BINS || j >= P.length) continue;
          n++;
          if (Math.abs(F[i] - P[j]) <= TOL && Math.abs(F[i - BINS] - P[j - BINS]) <= TOL) ok++;
        }
        if (n >= need && ok / n > best + 5e-3) {
          best = ok / n;
          at = dy;
        }
      }
      if (best >= 0.65) return at;
      return kept > edges * 0.6 || changed < H * BINS * 0.04 ? 0 : null;
    }
    class Stitch {
      constructor() {
        this.W = 0;
      }
      begin(src, b) {
        const W = b.w, H = b.h;
        Object.assign(this, { W, H, pos: 0, max: 0, top: 0, bottom: H, left: 0, right: BINS, lost: false, full: false, back: false });
        this.rowFix = new Float32Array(H);
        this.rowMove = new Float32Array(H);
        this.colFix = new Float32Array(BINS);
        this.colMove = new Float32Array(BINS);
        this.now = canvasOf(W, H);
        this.g = this.now.getContext("2d", { willReadFrequently: true });
        this.first = canvasOf(W, H);
        this.last = canvasOf(W, H);
        this.long = canvasOf(W, H * 2);
        this.g.drawImage(src, b.x, b.y, W, H, 0, 0, W, H);
        this.P = features(this.g, W, H);
        this.keep(this.first);
        this.keep(this.last);
        this.long.getContext("2d").drawImage(this.now, 0, 0);
      }
      keep(c) {
        c.getContext("2d").drawImage(this.now, 0, 0);
      }
      get height() {
        return this.max + this.H;
      }
      push(src, b) {
        const W = b.w, H = b.h;
        if (!this.W) return this.begin(src, b);
        if (this.full) return;
        this.g.drawImage(src, b.x, b.y, W, H, 0, 0, W, H);
        const F = features(this.g, W, H), dy = shift(F, this.P, H);
        if (dy === null || dy && Math.abs(dy) > this.bottom - this.top - 8) {
          this.lost = true;
          return;
        }
        this.lost = false;
        if (!dy) {
          this.P = F;
          if (!this.max) {
            this.keep(this.first);
            this.long.getContext("2d").drawImage(this.now, 0, 0);
          }
          if (this.pos === this.max) this.keep(this.last);
          return;
        }
        this.learn(F, dy);
        this.P = F;
        this.pos += dy;
        if (this.pos <= this.max) return;
        if (this.pos + H > LONGEST || (this.pos + H) * W > MAX) {
          this.full = true;
          return;
        }
        if (this.pos + H > this.long.height) {
          const c = canvasOf(W, Math.min(LONGEST, this.long.height * 2));
          c.getContext("2d").drawImage(this.long, 0, 0);
          this.long = c;
        }
        const y = Math.max(this.top, Math.min(Math.round(H * 0.3), this.bottom - (this.pos - this.max) - 4)), h = this.bottom - y;
        this.long.getContext("2d").drawImage(this.now, 0, y, W, h, 0, this.pos + y, W, h);
        this.max = this.pos;
        this.keep(this.last);
      }
      /* 找出不跟著捲動的標題列、狀態列和側邊欄 */
      learn(F, dy) {
        const { H, P } = this, fix = new Uint8Array(H * BINS);
        for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y++) for (let b = 0; b < BINS; b++) {
          const i = y * BINS + b, s = Math.abs(F[i] - P[i]) <= TOL, m = Math.abs(F[i] - P[i + dy * BINS]) <= TOL;
          if (s && !m) {
            fix[i] = 1;
            this.colFix[b]++;
          } else if (m && !s) {
            fix[i] = 2;
            this.colMove[b]++;
          }
        }
        for (let y = Math.max(0, H - dy); dy > 0 && y < H; y++) for (let b = 0; b < BINS; b++) {
          const i = y * BINS + b, up = i - dy * BINS;
          if (Math.abs(F[i] - P[i]) > TOL) fix[i] = 2;
          else if (up >= 0 && Math.abs(P[i] - F[up]) > TOL) fix[i] = 1;
        }
        const still2 = (b) => this.colFix[b] > 20 && this.colFix[b] > this.colMove[b] * 50, moves = (b) => this.colMove[b] > this.colFix[b];
        let l = 0;
        for (let b = 0; b < BINS / 2 && !moves(b); b++) if (still2(b)) l = b + 1;
        let r = BINS;
        for (let b = BINS - 1; b >= BINS / 2 && !moves(b); b--) if (still2(b)) r = b;
        this.left = l;
        this.right = r;
        for (let y = 0; y < H; y++) {
          let a = 0, m = 0;
          for (let b = l; b < r; b++) {
            const v = fix[y * BINS + b];
            if (v === 1) a++;
            else if (v === 2) m++;
          }
          if (a > m) this.rowFix[y]++;
          else if (m) this.rowMove[y]++;
        }
        let t = 0;
        for (let y = 0; y < H * 0.45 && this.rowMove[y] <= this.rowFix[y]; y++) if (this.rowFix[y] > this.rowMove[y]) t = y + 1;
        let z = H;
        for (let y = H - 1; y > H * 0.55 && this.rowMove[y] <= this.rowFix[y]; y--) if (this.rowFix[y] > this.rowMove[y]) z = y;
        this.top = t;
        this.bottom = z;
      }
      get framed() {
        return this.max > 0 && (this.top > 0 || this.bottom < this.H || this.left > 0 || this.right < BINS);
      }
      result(only2) {
        const { W, H, max, top, bottom } = this, a = Math.floor(this.left * W / BINS), z = Math.floor(this.right * W / BINS);
        if (only2 && max) {
          const c2 = canvasOf(z - a, max + bottom - top);
          c2.getContext("2d").drawImage(this.long, -a, -top);
          return c2;
        }
        const c = canvasOf(W, max + H), g = c.getContext("2d");
        g.drawImage(this.long, 0, 0, W, max + bottom, 0, 0, W, max + bottom);
        if (max) {
          g.drawImage(this.first, 0, 0, W, Math.max(top, 1), 0, 0, W, Math.max(top, 1));
          if (bottom < H) g.drawImage(this.last, 0, bottom, W, H - bottom, 0, max + bottom, W, H - bottom);
          for (const [x, w] of [[0, a], [z, W - z]]) if (w > 0) {
            g.drawImage(this.first, x, 0, w, bottom, x, 0, w, bottom);
            g.fillStyle = common(this.first, x, w, bottom);
            g.fillRect(x, bottom, w, max);
          }
        }
        return c;
      }
    }
    const common = (c, x, w, h) => {
      const d = c.getContext("2d").getImageData(x, 0, w, h).data, n = {};
      let top = "#fff", most = 0;
      for (let i = 0; i < d.length; i += 52) {
        const k = `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`;
        if ((n[k] = (n[k] || 0) + 1) > most) {
          most = n[k];
          top = k;
        }
      }
      return top;
    };
    let cap = null, got = null, only = false;
    const TITLE = document.title;
    async function frames(track, on) {
      if (window.MediaStreamTrackProcessor) {
        const r = new MediaStreamTrackProcessor({ track }).readable.getReader();
        for (; ; ) {
          const { value: f, done } = await r.read();
          if (done) return;
          try {
            on(f, f.displayWidth, f.displayHeight);
          } finally {
            f.close();
          }
        }
      }
      const v = el("video", { muted: true, srcObject: new MediaStream([track]) });
      await v.play();
      const u = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),120)"], { type: "text/javascript" })), w = new Worker(u);
      await new Promise((r) => {
        w.onmessage = () => {
          if (track.readyState === "ended") return r();
          if (v.videoWidth) on(v, v.videoWidth, v.videoHeight);
        };
      });
      w.terminate();
      URL.revokeObjectURL(u);
    }
    async function capture() {
      let stream;
      const ctl = window.CaptureController && CaptureController.prototype.setFocusBehavior ? new CaptureController() : null;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "window", cursor: "never", width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 12, max: 15 } }, audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "exclude", monitorTypeSurfaces: "exclude", ...ctl ? { controller: ctl } : {} });
      } catch (e) {
        console.warn(e);
        throw new Oops(e.name === "NotAllowedError" ? "沒有開始截圖。可能是按了取消，或這台電腦的設定不允許擷取畫面。" : "無法擷取畫面，請換一個視窗再試一次。");
      }
      const track = stream.getVideoTracks()[0], kind = track.getSettings().displaySurface;
      if (kind === "monitor") {
        track.stop();
        throw new Oops("請選「視窗」或「分頁」。整個螢幕會把這個工具也截進去。");
      }
      for (const how of ["no-focus-change", "focus-capturing-application"]) try {
        ctl == null ? void 0 : ctl.setFocusBehavior(how);
        break;
      } catch (e) {
        console.warn(e);
      }
      got = null;
      const me = cap = { s: null, track, panel: null, view: canvasOf(1, 1), box: null, error: null };
      showShot();
      track.addEventListener("ended", () => finish(me));
      frames(track, (f, w, h) => {
        if (cap !== me) return;
        if (me.s) {
          if (w !== me.w || h !== me.h) {
            if (me.s.max) {
              me.s.lost = true;
              return status();
            }
            me.box = null;
            me.w = w;
            me.h = h;
            me.s = new Stitch();
          }
          const b = me.box || { x: 0, y: 0, w, h };
          me.s.push(f, b);
          status();
          if (me.s.full) finish(me);
          return;
        }
        const v = me.view;
        if (v.width !== w || v.height !== h) {
          v.width = w;
          v.height = h;
          me.w = w;
          me.h = h;
          me.box = null;
          frameBox();
        }
        v.getContext("2d").drawImage(f, 0, 0, w, h);
        $("go2") && ($("go2").disabled = false);
      }).catch((e) => {
        console.error(e);
        if (cap === me) {
          me.error = e;
          finish(me);
        }
      });
    }
    function frameBox() {
      const f = $("frame"), b = cap == null ? void 0 : cap.box;
      if (!f) return;
      f.hidden = !b;
      $("whole").disabled = !b;
      $("go2").textContent = b ? "開始截框內的範圍" : "開始截整個視窗";
      if (b) f.style.cssText = `left:${b.x / cap.w * 100}%;top:${b.y / cap.h * 100}%;width:${b.w / cap.w * 100}%;height:${b.h / cap.h * 100}%`;
    }
    function picker() {
      const me = cap, pad = el("div", { className: "shotbox" }, me.view, el("div", { id: "frame", hidden: true })), at = (e) => {
        const r = pad.getBoundingClientRect();
        return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * me.w, Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * me.h];
      };
      pad.onpointerdown = (e) => {
        if (e.button || !me.w) return;
        e.preventDefault();
        pad.setPointerCapture(e.pointerId);
        const [x0, y0] = at(e);
        pad.onpointermove = (e2) => {
          const [x, y] = at(e2);
          me.box = { x: Math.round(Math.min(x, x0)), y: Math.round(Math.min(y, y0)), w: Math.round(Math.abs(x - x0)), h: Math.round(Math.abs(y - y0)) };
          frameBox();
        };
        pad.onpointerup = pad.onpointercancel = () => {
          pad.onpointermove = pad.onpointerup = pad.onpointercancel = null;
          if (me.box && (me.box.w < 96 || me.box.h < 96)) {
            me.box = null;
            say("框的範圍太小，請再框一次。", 4e3);
          }
          frameBox();
        };
      };
      $("body").replaceChildren(el("p", { className: "ok", textContent: "拖曳框出要截的範圍，不框就是整個視窗" }), pad, el("div", { className: "bar" }, el("button", { className: "go", id: "go2", disabled: !me.w, onclick: () => attempt(roll) }), el("button", { id: "whole", textContent: "清除框線", onclick: () => {
        me.box = null;
        frameBox();
      } }), el("button", { textContent: "取消", onclick: () => finish(me) })), el("p", { className: "sm", textContent: "固定不動的標題列和側邊欄不要框進去，效果最好。" }));
      frameBox();
    }
    async function roll() {
      const me = cap, b = me.box || { x: 0, y: 0, w: me.w, h: me.h };
      me.s = new Stitch();
      me.s.push(me.view, b);
      showShot();
      if (!window.documentPictureInPicture) return;
      let w;
      try {
        w = await documentPictureInPicture.requestWindow({ width: 340, height: 170 });
      } catch (e) {
        return console.warn(e);
      }
      if (cap !== me) return w.close();
      me.panel = w;
      w.addEventListener("pagehide", () => {
        me.panel = null;
      });
      w.document.documentElement.lang = "zh-Hant-TW";
      w.document.title = "長截圖";
      w.document.head.append(el("style", { textContent: 'body{margin:0;padding:16px;font:16px/1.6 "Microsoft JhengHei",sans-serif;background:#fdf6fb;color:#3b1f50}p{margin:0 0 12px;font-weight:700}.er{color:#b3234f}button{font:inherit;padding:6px 16px;border-radius:99px;border:1px solid #cdb7d6;background:#fff;color:inherit;cursor:pointer;margin:0 6px 6px 0}.go{background:#a82a55;border-color:#a82a55;color:#fff}button:focus-visible{outline:3px solid #7a4b9e;outline-offset:2px}' }));
      w.document.body.append(el("p", { id: "st", textContent: words(me.s) }), el("div", { className: "bar" }, ...buttons()));
    }
    const words = (s) => !s.W ? "準備中…" : s.lost ? "接不起來，請往回捲一點，再慢慢往下" : s.max ? `已接到 ${s.height} 像素，可以繼續往下捲` : "可以開始往下捲了";
    function status() {
      var _a;
      const t = words(cap.s);
      document.title = cap.s.lost ? "請往回捲一點" : `截圖中 ${cap.s.height || ""}`;
      for (const d of [document, (_a = cap.panel) == null ? void 0 : _a.document]) {
        const p = d == null ? void 0 : d.getElementById("st");
        if (p && p.textContent !== t) {
          p.textContent = t;
          p.className = cap.s.lost ? "ok er" : "ok";
        }
      }
    }
    function finish(me) {
      var _a, _b, _c;
      if (!me || cap !== me) return;
      cap = null;
      me.track.stop();
      (_a = me.panel) == null ? void 0 : _a.close();
      document.title = TITLE;
      if (window.touched) window.touched();
      if ((_b = me.s) == null ? void 0 : _b.W) {
        got = me.s;
        only = false;
      }
      say(me.error ? "擷取中斷了，已保留目前接好的部分。" : ((_c = me.s) == null ? void 0 : _c.full) ? "已經到長度上限，先截到這裡。" : "");
      showShot();
    }
    const buttons = () => [el("button", { className: "go", textContent: "完成", onclick: () => finish(cap) }), el("button", { textContent: "從這裡重新開始", onclick: () => {
      const o = cap.s;
      if (!o.W) return;
      cap.s = new Stitch();
      cap.s.push(o.now, { x: 0, y: 0, w: o.W, h: o.H });
      status();
    } })];
    const attempt = async (f) => {
      say("");
      try {
        await f();
      } catch (e) {
        console.error(e);
        say(e instanceof Oops ? e.message : "無法開始截圖，請再試一次。");
      }
    };
    function begin() {
      var _a;
      if (!((_a = navigator.mediaDevices) == null ? void 0 : _a.getDisplayMedia)) return say("這個瀏覽器不能擷取畫面。請在電腦上用 Chrome 或 Edge 開啟。");
      attempt(capture);
    }
    function showShot() {
      if (tab !== "shot") return;
      const b = $("body");
      if (cap && !cap.s) return picker();
      if (cap) return b.replaceChildren(el("div", { className: "panel" }, el("p", { id: "st", className: "ok", textContent: words(cap.s) }), el("p", { className: "sm", textContent: "慢慢往下捲，到底後按「完成」或瀏覽器的「停止共用」。" }), el("div", { className: "bar" }, ...buttons())));
      if (!got) return b.replaceChildren(el("ol", { className: "how" }, ...["按「開始截圖」。截網頁請選「分頁」，截其他程式請選「視窗」。", "在預覽圖上框出要截的範圍，按「開始」。", "回到那個視窗慢慢往下捲，框內的畫面會自動接成一張。不捲動就是一般截圖。", "按「完成」，再打馬賽克或存檔。"].map((t) => el("li", { textContent: t }))), el("div", { className: "bar" }, el("button", { className: "go", id: "shoot", textContent: "開始截圖", onclick: begin })));
      const c = got.result(only), view = el("div", { className: "view", tabIndex: 0, ariaLabel: "截圖預覽，可以捲動" }, c), name = `截圖_${stampNow()}`;
      b.replaceChildren(
        el("p", { className: "ok", textContent: `截圖完成，${c.width}×${c.height}` }),
        ...got.framed ? [el("label", { className: "only" }, el("input", { type: "checkbox", id: "only", checked: only, onchange: (e) => {
          only = e.target.checked;
          showShot();
          $("only").focus();
        } }), "只留捲動的內容，去掉固定的標題列和側邊欄")] : [],
        view,
        el("div", { className: "bar" }, el("button", { className: "go", id: "toedit", textContent: "打馬賽克和編輯", onclick: () => {
          pic = { id: ++uid, name: name + ".png", bytes: 0, ext: "png", src: c, pages: 1 };
          location.hash = "#edit";
        } }), el("button", { id: "shsave", textContent: "直接存檔", onclick: () => working("處理中…", async () => save(name + ".png", await blobOf(c, MIME.png))) }), el("button", { textContent: "重新截圖", onclick: begin }))
      );
    }
    const stampNow = () => {
      const d = /* @__PURE__ */ new Date(), p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    };
    const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }, MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
    const MAX = 4e7;
    let heif = null;
    const heifWorker = () => {
      const inline = $("heif");
      return new Worker(inline ? URL.createObjectURL(new Blob([inline.textContent], { type: "text/javascript" })) : "heif.js?v=03e1f7cb");
    };
    async function readHeic(f) {
      const buf = await f.arrayBuffer(), head = new TextDecoder("latin1").decode(new Uint8Array(buf, 0, Math.min(buf.byteLength, 1e5)));
      if (!/^[^]{4}ftyp(he[iv][cmsx]|mif1|msf1)/.test(head)) return null;
      const r = await new Promise((ok, no) => {
        heif = heif || heifWorker();
        heif.onmessage = (e) => ok(e.data);
        heif.onerror = no;
        heif.postMessage(buf, [buf]);
      }).catch(() => {
        throw new Oops("HEIC 解碼程式沒有載入。請確認網路正常，或改用較新的 Chrome、Edge 再試。");
      });
      if (r.error) throw new Oops(`無法讀取「${f.name}」，HEIC 檔案可能已損壞，或瀏覽器版本太舊。`);
      const p3 = /D\0i\0s\0p\0l\0a\0y\0 \0P\0?3|colrnclx\0\x0c/.test(head), c = canvasOf(r.w, r.h);
      c.getContext("2d").putImageData(new ImageData(r.data, r.w, r.h, p3 ? { colorSpace: "display-p3" } : void 0), 0, 0);
      return c;
    }
    async function read(f) {
      const url = URL.createObjectURL(f);
      let im = new Image();
      im.src = url;
      try {
        await im.decode();
      } catch {
        URL.revokeObjectURL(url);
        im = await readHeic(f);
        if (!im) throw new Oops(`無法讀取「${f.name}」，可能不是圖片或檔案已損壞。`);
      }
      const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, Math.sqrt(MAX / (w * h)));
      const c = im.getContext && k === 1 ? im : canvasOf(Math.max(1, w * k), Math.max(1, h * k));
      if (c !== im) c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const ext = EXT[f.type] || (f.type === "image/gif" ? "png" : "jpg");
      return { id: ++uid, name: f.name || "貼上的圖片.png", bytes: f.size, ext, src: c, w: c.width, h: c.height, pages: 1, gif: f.type === "image/gif", shrunk: k < 1 };
    }
    function scaled(c, max) {
      const k = max ? Math.min(1, max / Math.max(c.width, c.height)) : 1;
      if (k === 1) return c;
      let s = c;
      const W = Math.max(1, Math.round(c.width * k)), H = Math.max(1, Math.round(c.height * k));
      while (s.width > W) {
        const w = Math.max(W, Math.ceil(s.width / 2)), h = w === W ? H : Math.max(H, Math.ceil(s.height / 2)), t = canvasOf(w, h), g = t.getContext("2d");
        g.imageSmoothingQuality = "high";
        g.drawImage(s, 0, 0, w, h);
        s = t;
      }
      return s;
    }
    const blobOf = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => b && b.type === type ? ok(b) : no(new Oops("這個瀏覽器無法存成這種格式，請改選 JPG。")), type, q));
    async function encode(c, ext, q) {
      if (ext === "png") {
        if (q >= 1) return blobOf(c, MIME.png);
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, colors = q > 0.8 ? 256 : q > 0.6 ? 192 : q > 0.3 ? 96 : 32, small = new Blob([UPNG.encode([d.buffer], c.width, c.height, colors)], { type: MIME.png }), full = await blobOf(c, MIME.png);
        return small.size < full.size ? small : full;
      }
      if (ext === "jpg") {
        const [w, g] = canvas(c.width, c.height);
        g.drawImage(c, 0, 0);
        c = w;
      }
      return blobOf(c, MIME[ext], q);
    }
    async function squeeze(src, ext, o, before) {
      let c = scaled(src, o.dim);
      if (!o.target) {
        let q = o.q, b = await encode(c, ext, q);
        while (before && ext !== "png" && c === src && b.size >= before && q > 0.5) {
          q -= 0.1;
          b = await encode(c, ext, q);
        }
        return { b, w: c.width, h: c.height };
      }
      if (before && before <= o.target * 1e3) {
        const r = await squeeze(src, ext, { ...o, target: 0, q: 0.88 }, before);
        if (r.b.size <= o.target * 1e3) return r;
      }
      const goal = o.target * 1e3;
      let best = null;
      for (let round = 0; round < 14; round++) {
        if (ext === "png") {
          for (const q of round ? [0.7, 0.25] : [1, 0.85, 0.7, 0.4]) {
            const b = await encode(c, ext, q);
            best = !best || b.size < best.b.size ? { b, w: c.width, h: c.height } : best;
            if (b.size <= goal) return { b, w: c.width, h: c.height };
          }
        } else {
          const top = await encode(c, ext, 0.92);
          if (top.size <= goal) return { b: top, w: c.width, h: c.height };
          let lo = 0.45, hi = 0.92, hit = null;
          const low = await encode(c, ext, lo);
          best = { b: low, w: c.width, h: c.height };
          if (low.size <= goal) {
            hit = low;
            for (let i = 0; i < 6; i++) {
              const m = (lo + hi) / 2, b = await encode(c, ext, m);
              if (b.size <= goal) {
                hit = b;
                lo = m;
              } else hi = m;
            }
            return { b: hit, w: c.width, h: c.height };
          }
        }
        if (Math.max(c.width, c.height) < 200) break;
        c = scaled(src, Math.round(Math.max(c.width, c.height) * Math.max(0.6, Math.min(0.9, Math.sqrt(goal / best.b.size)))));
        await tick();
      }
      return { ...best, over: true };
    }
    function save(name, blob) {
      const a = el("a", { href: URL.createObjectURL(blob), download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
      say(`已送到瀏覽器的下載項目：${name}`, 6e3);
    }
    const lists = { compress: [], convert: [] };
    let uid = 0, tab = "", items = lists.compress, pic = null, ed = null, busy = false;
    const settings = () => {
      const t = $("q").value === "t", n = +$("target").value;
      if (t && !(n >= 10)) throw new Oops("檔案大小請填 10 KB 以上。");
      return { q: +$("q").value, target: t ? n : 0, dim: +$("dim").value };
    };
    const extFor = (it) => $("fmt").value === "same" ? it.ext : $("fmt").value;
    const working = async (t, fn) => {
      if (busy) return;
      busy = true;
      document.body.classList.add("busy");
      $("run").disabled = $("copy").disabled = true;
      say(t);
      await tick();
      try {
        await fn();
      } catch (e) {
        console.error(e);
        say(e instanceof Oops ? e.message : "處理失敗。圖片可能太大，請先縮小尺寸再試一次。");
      }
      if (heif) heif.terminate();
      heif = null;
      busy = false;
      document.body.classList.remove("busy");
      $("run").disabled = $("copy").disabled = false;
    };
    function route() {
      const t = { "#edit": "edit", "#shot": "shot", "#convert": "convert" }[location.hash] || "compress", many = t === "compress" || t === "convert", conv = t === "convert";
      if (t === tab) return;
      tab = t;
      items = lists[t] || items;
      say("");
      document.querySelectorAll(".tabs a").forEach((a) => a.hash === "#" + t ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
      document.querySelector(".drop").hidden = t === "shot";
      $("fm").multiple = many;
      $("dl").textContent = many ? "選擇圖片，或拖到這裡" : "選擇一張圖片，或拖到這裡";
      $("run").textContent = conv ? "開始轉檔" : many ? "開始壓縮" : "存檔";
      for (const id of ["q", "dim", "fmt"]) $(id).parentNode.hidden = conv;
      $("to").parentNode.hidden = !conv;
      $("q").value = t === "compress" ? "0.76" : "0.88";
      $("tbox").hidden = true;
      draw();
      if (t === "edit") openEditor();
      else if (t === "shot") {
        document.body.classList.remove("editing");
        showShot();
      } else {
        $("body").replaceChildren();
        document.body.classList.remove("editing");
      }
    }
    function draw() {
      const c = tab === "compress" || tab === "convert", conv = tab === "convert", any = c ? items.length > 0 : tab === "edit" && !!pic;
      $("list").hidden = !c;
      $("opts").hidden = $("acts").hidden = !any;
      $("copy").hidden = c;
      $("clear").hidden = !c;
      $("zip").hidden = !c || items.filter((i) => i.out).length < 2;
      $("sum").hidden = true;
      if (!c) return;
      const done = items.filter((i) => i.out);
      if (done.length) {
        const a = done.reduce((s, i) => s + i.bytes, 0), b = done.reduce((s, i) => s + i.out.b.size, 0);
        $("sum").textContent = conv ? `${done.length} 張轉好了，按「存檔」存到電腦` : `${done.length} 張完成，總共 ${size(a)} 變成 ${size(b)}${b < a ? `，少了 ${Math.round((1 - b / a) * 100)}%` : ""}`;
        $("sum").hidden = false;
      }
      $("list").replaceChildren(...items.map((it) => {
        const o = it.out, info = el("div", {}, el("div", { className: "nm", textContent: it.name }), el("div", { className: "sm", textContent: `${it.w}×${it.h}，${size(it.bytes)}` }));
        if (it.gif) info.append(el("div", { className: "sm", textContent: "動畫 GIF 只會保留第一格" }));
        if (it.shrunk) info.append(el("div", { className: "sm", textContent: "圖片太大，已先縮小到 4 千萬像素" }));
        if (o) info.append(el("div", { className: "ok", textContent: conv ? `已轉成 ${{ jpg: "JPG", png: "PNG", webp: "WebP" }[o.name.split(".").pop()]}，${size(o.b.size)}` : `壓縮後 ${size(o.b.size)}，${o.w}×${o.h}` }));
        if (o == null ? void 0 : o.over) info.append(el("div", { className: "er", textContent: "已縮到最小，仍超過指定大小" }));
        else if (o && !conv && o.b.size >= it.bytes) info.append(el("div", { className: "sm", textContent: "原檔已經很小，建議直接用原檔" }));
        const li = el("div", { className: "im" }, el("img", { src: it.small, alt: "" }), info, el("div", { className: "bar" }, ...o ? [el("button", { textContent: "存檔", className: "sv", onclick: () => save(o.name, o.b) }), el("button", { textContent: it.open ? "收起" : "檢視", onclick: () => {
          it.open = !it.open;
          draw();
        } })] : [], ...conv ? [] : [el("button", { textContent: "編輯", onclick: () => {
          pic = it;
          location.hash = "#edit";
        } })], el("button", { textContent: "移除", onclick: () => {
          drop(it);
          draw();
        } })));
        if (o && it.open) li.append(el("img", { className: "big1", src: o.url, alt: `${it.name} ${conv ? "轉檔" : "壓縮"}後的畫面` }));
        return li;
      }));
    }
    const forget = (it) => {
      if (it.out) URL.revokeObjectURL(it.out.url);
      it.out = null;
      it.open = false;
    };
    const drop = (it) => {
      forget(it);
      items.splice(items.indexOf(it), 1);
    };
    function openEditor() {
      const b = $("body");
      b.replaceChildren();
      b.onkeydown = null;
      ed = null;
      document.body.classList.toggle("editing", !!pic);
      if (!pic) return;
      pic = { ...pic, out: null };
      ed = stage(pic, IMAGE, b, () => {
        if (window.touched) window.touched();
      });
    }
    async function add(files) {
      files = [...files];
      if (!files.length) return;
      if (tab === "shot") {
        location.hash = "#edit";
        await new Promise((r) => setTimeout(r, 50));
      }
      const bad = [], list = items, conv = tab === "convert";
      await working("讀取中…", async () => {
        if (tab === "edit") {
          pic = await read(files[0]);
          openEditor();
        } else for (const [i, f] of files.entries()) {
          say(`讀取中：${i + 1} / ${files.length}`);
          try {
            const it = await read(f), t = scaled(it.src, 220);
            it.small = t.toDataURL("image/png");
            if (conv) Object.assign(it, { file: f, src: null });
            list.push(it);
          } catch (e) {
            bad.push(e instanceof Oops ? e.message : `無法讀取「${f.name}」。`);
          }
        }
        draw();
        say(bad.join("\n"));
      });
    }
    function finished() {
      const c = canvasOf(pic.src.width, pic.src.height), g = c.getContext("2d"), k = unit(c);
      g.drawImage(pic.src, 0, 0);
      paintAll(g, c.width, c.height, { width: c.width * k, height: c.height * k }, ed()[0]);
      return c;
    }
    $("run").onclick = () => working("處理中…", async () => {
      const conv = tab === "convert", o = conv ? { q: 0.92, target: 0, dim: 0 } : settings(), used = {};
      if (tab === "edit") {
        const c = finished(), ext = extFor(pic), r = await squeeze(c, ext, ext === "png" && !o.target && o.q > 0.8 ? { ...o, q: 1 } : o);
        $("sum").textContent = `${r.w}×${r.h}，${size(r.b.size)}${r.over ? "。已縮到最小，仍超過指定大小" : ""}`;
        $("sum").hidden = false;
        return save(`${cleanName(pic.name)}_編輯.${ext}`, r.b);
      }
      const to = $("to").value;
      for (const [i, it] of items.entries()) {
        say(`${conv ? "轉檔" : "壓縮"}中：${i + 1} / ${items.length}`);
        await tick();
        forget(it);
        const ext = conv ? to : extFor(it), r = conv ? await squeeze((await read(it.file)).src, ext, ext === "png" ? { ...o, q: 1 } : o) : await squeeze(it.src, ext, o, it.bytes);
        let n = cleanName(it.name) + (conv ? "" : "_壓縮"), m = n;
        for (let k = 2; used[m + ext]; k++) m = `${n}_${k}`;
        used[m + ext] = 1;
        it.out = { ...r, name: `${m}.${ext}`, url: URL.createObjectURL(r.b) };
      }
      draw();
      say("");
    });
    $("zip").onclick = () => working("打包中…", async () => {
      const z = {};
      for (const i of items) if (i.out) z[i.out.name] = [new Uint8Array(await i.out.b.arrayBuffer()), { level: 0 }];
      save(tab === "convert" ? "圖片_轉檔.zip" : "圖片_壓縮.zip", new Blob([zipSync(z)], { type: "application/zip" }));
    });
    $("copy").onclick = () => working("複製中…", async () => {
      try {
        const b = await blobOf(finished(), MIME.png);
        await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
        say("已複製，可以直接貼到 Word、信件或通訊軟體。", 6e3);
      } catch (e) {
        console.warn(e);
        throw new Oops("這個瀏覽器不允許複製圖片，請改用「存檔」。");
      }
    });
    $("clear").onclick = () => {
      items.forEach(forget);
      items.length = 0;
      draw();
      say("");
    };
    $("q").onchange = () => $("tbox").hidden = $("q").value !== "t";
    $("fm").onchange = (e) => {
      const f = [...e.target.files];
      e.target.value = "";
      add(f);
    };
    addEventListener("paste", (e) => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
      const f = [...e.clipboardData.files].filter((f2) => f2.type.startsWith("image/") || /\.hei[cf]$/i.test(f2.name));
      if (f.length) {
        e.preventDefault();
        add(f.map((x, i) => new File([x], `截圖_${uid + i + 1}.${EXT[x.type] || "png"}`, { type: x.type })));
      }
    });
    addEventListener("keydown", (e) => {
      if (tab !== "edit" || !ed || !(e.ctrlKey || e.metaKey) || !/^Key[ZY]$/.test(e.code) || $("body").contains(e.target) || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      e.preventDefault();
      $("body").dispatchEvent(new KeyboardEvent("keydown", { code: e.code, ctrlKey: true, shiftKey: e.shiftKey }));
    });
    addEventListener("dragover", (e) => {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        document.body.classList.add("over");
      }
    });
    addEventListener("dragleave", (e) => {
      if (!e.relatedTarget) document.body.classList.remove("over");
    });
    addEventListener("drop", (e) => {
      document.body.classList.remove("over");
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      add(e.dataTransfer.files);
    });
    addEventListener("hashchange", route);
    Object.assign(MARKS, {
      crop: ["裁切", "K", MARKS.crop[2], "框出要保留的範圍，可選證件照比例"],
      turn: ["向右轉", "P", "M19 12a7 7 0 1 1-2-5M17 3v4h-4", "順時針轉 90 度"],
      flip: ["左右翻轉", "F", "M12 3v18M9 7l-6 10h6zM15 7l6 10h-6z", "左右對調，像照鏡子"],
      dim: ["調整尺寸", "Z", "M4 4h16v16H4zM8 16l8-8M12 8h4v4M12 16H8v-4", "改變圖片的寬和高"],
      light: ["亮度與對比", "G", "M12 8a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2", "調亮、調暗、加強對比或轉成黑白"]
    });
    const form = (p, title, ...kids) => {
      p.replaceChildren(el("b", { textContent: title }), ...kids);
      p.hidden = false;
      p.scrollIntoView({ block: "nearest" });
    };
    const close = (p) => el("button", { textContent: "取消", onclick: () => p.hidden = true });
    const IMAGE = {
      id: "image",
      marks: ["crop", "turn", "flip", "dim", "light", "text", "mark", "ink", "rect", "oval", "line", "arrow", "check", "image", "sign", "mosaic", "black"],
      acts: {
        turn: (a) => {
          const c = a.baked(), t = canvasOf(c.height, c.width), g = t.getContext("2d");
          g.translate(t.width, 0);
          g.rotate(Math.PI / 2);
          g.drawImage(c, 0, 0);
          a.swap(t);
        },
        flip: (a) => {
          const c = a.baked(), t = canvasOf(c.width, c.height), g = t.getContext("2d");
          g.translate(t.width, 0);
          g.scale(-1, 1);
          g.drawImage(c, 0, 0);
          a.swap(t);
        },
        dim: (a) => {
          const W = pic.src.width, H = pic.src.height, w = el("input", { type: "number", min: 1, max: 12e3, value: W, id: "dw" }), h = el("input", { type: "number", min: 1, max: 12e3, value: H, id: "dh" }), lock = el("input", { type: "checkbox", checked: true });
          w.oninput = () => {
            if (lock.checked) h.value = Math.max(1, Math.round(w.value * H / W));
          };
          h.oninput = () => {
            if (lock.checked) w.value = Math.max(1, Math.round(h.value * W / H));
          };
          form(a.panel, "調整尺寸", el("div", { className: "bar" }, el("label", { className: "pen" }, "寬", w), el("label", { className: "pen" }, "高", h), el("label", { className: "pen" }, lock, "固定比例")), el("div", { className: "bar" }, el("button", { className: "go", textContent: "套用", id: "dimok", onclick: () => {
            const x = Math.round(+w.value), y = Math.round(+h.value);
            if (!(x > 0 && y > 0 && x * y <= MAX)) return say("尺寸不正確，或超過 4 千萬像素。", 5e3);
            const c = a.baked(), s = x < c.width && y < c.height ? scaled(c, Math.max(c.width, c.height) * Math.max(x / c.width, y / c.height)) : c, t = canvasOf(x, y), g = t.getContext("2d");
            g.imageSmoothingQuality = "high";
            g.drawImage(s, 0, 0, x, y);
            a.panel.hidden = true;
            a.swap(t);
          } }), close(a.panel)));
        },
        light: (a) => {
          const r = (id, name) => {
            const i = el("input", { type: "range", min: -60, max: 60, value: 0, id });
            return [i, el("label", {}, name, i)];
          }, [b, bl] = r("lb", "亮度"), [c, cl] = r("lc", "對比"), g = el("input", { type: "checkbox", id: "lg" }), shown = () => document.querySelector("#body .sheet>canvas"), css = () => `brightness(${1 + b.value / 100}) contrast(${1 + c.value / 100}) grayscale(${g.checked ? 1 : 0})`, off = () => {
            const s = shown();
            if (s) s.style.filter = "";
          };
          b.oninput = c.oninput = g.oninput = () => {
            shown().style.filter = css();
          };
          form(a.panel, "亮度與對比", bl, cl, el("label", {}, g, "轉成黑白"), el("div", { className: "bar" }, el("button", { className: "go", textContent: "套用", id: "lok", onclick: () => {
            off();
            const s = a.baked(), t = canvasOf(s.width, s.height), x = t.getContext("2d");
            x.filter = css();
            x.drawImage(s, 0, 0);
            a.panel.hidden = true;
            a.swap(t);
          } }), el("button", { textContent: "取消", onclick: () => {
            off();
            a.panel.hidden = true;
          } })));
        }
      }
    };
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
})();
