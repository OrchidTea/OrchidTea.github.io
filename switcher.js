/* 工具切換視窗。工具清單在 tools.js，這裡只管畫面。
   樣式名稱用 sw 開頭加長，避免和各工具頁自己的 .sw、.seg、.on 撞名。
   首頁有 <main id="tools">，會畫成兩個大按鈕；其他頁面載入後，右下角會多一顆「切換工具」。 */
{
  const base = document.currentScript?.src || '';
  const at = p => /^(https?:|data:)/.test(p) || !base ? p : new URL(p, base).href;
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const make = (tag, props = {}, ...kids) => { const x = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in x ? x[k] = v : x.setAttribute(k, v); x.append(...kids.filter(k => k != null)); return x; };
  const draw = (d, cls = '') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 40 40'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); p.setAttribute('d', d); s.append(p); return s; };
  const picture = t => t.image ? make('img', { src: at(t.image), alt: '' }) : draw(t.icon);
  const GO = 'M13 27L27 13M15 13h12v12', SHUT = 'M12 12l16 16M28 12L12 28', GRID = 'M9 9h8v8H9zM23 9h8v8h-8zM9 23h8v8H9zM23 23h8v8h-8z';

  document.head.append(make('style', { textContent: `
.swbox,.swbox *,.swb{box-sizing:border-box;min-width:0}
.swbox{--a:#ff9dbd;--g:#f0cf95;--t:#f9eef6;--s:#d9c4e2;--l:#ffffff24;color-scheme:dark;position:fixed;inset:0;margin:auto;width:min(940px,100vw - 32px);height:min(600px,100dvh - 32px);max-width:none;max-height:none;padding:0;border:1px solid #e58fb0;border-radius:20px;overflow:hidden;color:var(--t);background:#1b0b2b;font:17px/1.6 "Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;box-shadow:0 0 0 5px #ff9dbd1f,0 30px 80px -20px #000}
.swbox[open]{display:grid;grid-template-rows:auto minmax(0,1fr)}
.swbox::backdrop{background:#12051fcc}
.swbox::before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(#ffffff0a 1px,transparent 1px) 0 0/100% 28px,linear-gradient(90deg,#ffffff0a 1px,transparent 1px) 0 0/28px 100%,radial-gradient(90% 70% at 100% 0,#8a2a5c99,transparent),radial-gradient(80% 80% at 0 100%,#4b2a7c99,transparent)}
.swbox .run{position:absolute;top:0;left:0;width:34%;height:2px;background:linear-gradient(90deg,transparent,var(--g),transparent);pointer-events:none}
.swbox .scan{position:absolute;inset:0 0 auto;height:90px;background:linear-gradient(transparent,#ff9dbd38);border-bottom:1px solid #ffc4d7;pointer-events:none;opacity:0}
.swbox .top{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 48px;gap:10px;align-items:center;padding:14px 14px 12px;border-bottom:1px solid var(--l)}
.swbox button,.swbox a{font:inherit;color:inherit;touch-action:manipulation}
.swbox button{cursor:pointer;background:none;border:0}
.swbox :focus-visible,.swb:focus-visible{outline:3px solid var(--g,#f0cf95);outline-offset:2px}
.swbox .swseg{position:relative;display:grid;grid-template-columns:1fr 1fr;max-width:440px;border:1px solid var(--l);border-radius:14px;background:#0f0519}
.swbox .swseg::before{content:"";position:absolute;inset:3px 50% 3px 3px;border-radius:11px;background:linear-gradient(135deg,#c93b65,#8a1c4d);box-shadow:inset 0 0 0 1px #f0c9a0;transition:transform .28s cubic-bezier(.2,.8,.2,1)}
.swbox .swseg[data-i="1"]::before{transform:translateX(100%)}
.swbox .swseg button{position:relative;min-height:48px;padding:4px 6px;font-weight:700;color:var(--s);border-radius:12px}.swbox .swseg button[aria-pressed=true]{color:#fff}
.swbox .x{width:48px;height:48px;padding:0;border:1px solid var(--l);border-radius:14px;display:grid;place-items:center}.swbox .x:hover{border-color:var(--a)}
.swbox svg,.swb svg{padding:0;border-radius:0;background:none}
.swbox svg path,.swb svg path{fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.swbox .x svg,.swbox .jump svg{width:30px;height:30px}
.swbox .list{position:relative;margin:0;padding:14px;list-style:none;overflow-y:auto;overscroll-behavior:contain;display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);grid-template-rows:repeat(var(--n),auto) 1fr;column-gap:18px}
.swbox li{display:contents}
.swbox .row{grid-column:1;display:grid;grid-template-columns:minmax(0,1fr) auto;margin-bottom:8px;border:1px solid var(--l);border-radius:14px;background:#ffffff0d;overflow:hidden;transition:background .2s,border-color .2s}
.swbox .row:hover{background:#ffffff1a}.swbox .swon .row{border-color:var(--a);background:#c93b6540}
.swbox .pick{display:grid;grid-template-columns:44px minmax(0,1fr);gap:12px;align-items:center;min-height:62px;padding:8px 8px 8px 10px;text-align:left;font-weight:700;line-height:1.35}
.swbox .pick>:first-child{width:44px;height:44px;border-radius:11px;object-fit:cover;object-position:18% 50%;background:linear-gradient(140deg,#7b4a94,#b3386a)}.swbox .pick svg{padding:6px;color:#fffaf3}
.swbox .pick small{display:block;font-weight:400;font-size:14px;color:var(--g)}
.swbox .jump{width:56px;display:grid;place-items:center;border-left:1px solid var(--l);color:var(--a)}.swbox .jump:hover{background:#c93b65;color:#fff}
.swbox .more{grid-column:2;grid-row:1/-1;padding:18px 20px 20px;border:1px solid var(--l);border-radius:16px;background:#0f051966;align-self:stretch;display:flex;flex-direction:column}
.swbox .more[hidden]{display:none}
.swbox .art{height:132px;margin-bottom:14px;display:grid;place-items:center start}.swbox .art>*{height:132px;max-width:100%;object-fit:contain}.swbox .art svg{width:112px;height:112px;padding:14px;border-radius:26px;background:linear-gradient(140deg,#7b4a94,#b3386a);color:#fffaf3}
.swbox h3{margin:0 0 6px;font:900 25px/1.3 Kai,"Noto Serif TC","PMingLiU",serif;color:#fff1d6}
.swbox.in h3{font-family:inherit;font-weight:700}.swbox p{margin:0 0 10px}.swbox .note{font-size:15px;color:var(--s)}
.swbox .addr{display:block;margin:0 0 10px;padding:8px 12px;border-radius:10px;border:1px dashed #ffffff55;font:14px/1.5 Consolas,"SF Mono",monospace;overflow-wrap:anywhere;user-select:all}
.swbox .act{display:flex;flex-wrap:wrap;gap:10px;margin-top:auto;padding-top:8px}
.swbox .act>*{min-height:48px;display:inline-flex;align-items:center;padding:8px 20px;border:1.5px solid var(--a);border-radius:26px;font-size:16px;font-weight:700;text-decoration:none;color:var(--a)}
.swbox .act>:first-child{background:linear-gradient(135deg,#c93b65,#971b46);border-color:#f0c9a0;color:#fff}.swbox .act>:hover{border-color:#fff}
.swb{position:fixed;right:16px;bottom:16px;z-index:8;display:inline-flex;align-items:center;gap:8px;min-height:52px;padding:8px 20px 8px 14px;border:1px solid #f0c9a0;border-radius:28px;background:linear-gradient(135deg,#4a2a63,#971b46);color:#fff;font:700 17px/1.3 "Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;cursor:pointer;box-shadow:0 10px 26px -8px #000a}.swb svg{width:30px;height:30px}
@media print{.swb{display:none}}
@media(max-width:700px){
.swb{right:12px;bottom:12px;min-height:48px;padding:6px 16px 6px 10px;font-size:16px}.swb svg{width:26px;height:26px}
.swbox{width:calc(100vw - 20px);height:min(760px,100dvh - 24px)}.swbox .top{padding:10px;gap:8px}.swbox .list{display:block;padding:10px}.swbox li{display:block}
.swbox .more{margin:-2px 0 12px;padding:14px 14px 16px}.swbox .art{display:none}.swbox h3{display:none}.swbox .act>*{flex:1 1 auto;justify-content:center;padding:8px 14px}}
@media(prefers-reduced-motion:no-preference){
.swbox[open]{animation:swin .36s cubic-bezier(.2,.8,.2,1)}.swbox[open]::backdrop{animation:swf .25s}.swbox.bye{animation:swout .18s ease-in forwards}.swbox.bye::backdrop{animation:swf .18s reverse forwards}
.swbox .run{animation:swrun 3.6s linear infinite}.swbox[open] .scan{animation:swscan .75s .12s ease-out}
.swbox .row{animation:swrow .34s calc(var(--k)*45ms + 90ms) cubic-bezier(.2,.8,.2,1) backwards}.swbox .more{animation:swmore .26s ease-out}
@keyframes swin{from{opacity:0;transform:translateY(26px) scale(.94,.8)}}@keyframes swout{to{opacity:0;transform:translateY(14px) scale(.97)}}@keyframes swf{from{opacity:0}}
@keyframes swrun{from{transform:translateX(-100%)}to{transform:translateX(300%)}}@keyframes swscan{0%{opacity:1;transform:translateY(-90px)}100%{opacity:0;transform:translateY(560px)}}
@keyframes swrow{from{opacity:0;transform:translateX(-18px)}}@keyframes swmore{from{opacity:0;transform:translateX(12px)}}}
@media(prefers-reduced-motion:reduce){.swbox .swseg::before,.swbox .row{transition:none}}
@media(forced-colors:active){.swbox .swseg button[aria-pressed=true],.swbox .swon .row{outline:2px solid Highlight}}` }));

  const link = (l, away) => {
    if (!l.copy) return make('a', { textContent: l.text, href: at(l.href), ...(l.download ? { download: l.download } : away ? { target: '_blank', rel: 'noopener' } : {}) });
    const b = make('button', { type: 'button', textContent: l.text });
    b.onclick = async () => { try { await navigator.clipboard.writeText(l.copy); b.textContent = '已複製'; } catch { b.textContent = '請長按上面的網址複製'; } setTimeout(() => b.textContent = l.text, 2500); };
    return b;
  };

  const home = document.getElementById('tools');
  let box, seg, list, here = '';
  const build = () => {
    seg = make('div', { className: 'swseg', role: 'group', 'aria-label': '切換工具區' }, ...GROUPS.map((g, i) => make('button', { type: 'button', textContent: g.title, onclick: () => show(i) })));
    list = make('ul', { className: 'list' });
    box = make('dialog', { className: home ? 'swbox' : 'swbox in', 'aria-label': '切換工具' }, make('i', { className: 'scan' }), make('i', { className: 'run' }), make('div', { className: 'top' }, seg, make('button', { type: 'button', className: 'x', 'aria-label': '關閉', onclick: () => shut() }, draw(SHUT))), list);
    box.addEventListener('cancel', e => { e.preventDefault(); shut(); });
    // 只有按下和放開都在視窗外面才關閉，避免選字時誤關。
    let out = false;
    const beyond = e => { const r = box.getBoundingClientRect(); return e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
    box.addEventListener('pointerdown', e => out = beyond(e));
    box.addEventListener('click', e => { if (out && beyond(e)) shut(); });
    box.addEventListener('keydown', e => {
      const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!move) return;
      const side = /Left|Right/.test(e.key), all = [...(side ? seg : list).querySelectorAll(side ? 'button' : '.pick')];
      if (side && !seg.contains(e.target)) return;
      e.preventDefault(); const n = all.indexOf(e.target), to = all[(n + move + all.length) % all.length]; to.focus(); if (side) to.click();
    });
    document.body.append(box);
    addEventListener('hashchange', shut);
  };
  const shut = () => { if (!box.open || box.classList.contains('bye')) return; const end = () => { box.classList.remove('bye'); box.close(); }; if (calm.matches) return end(); box.classList.add('bye'); setTimeout(end, 180); };
  const choose = (li, open = true) => { for (const x of list.children) { const on = x === li && open; x.classList.toggle('swon', on); x.querySelector('.pick').setAttribute('aria-expanded', on); x.querySelector('.more').hidden = !on; } };
  const show = (i, name) => {
    const g = GROUPS[i]; seg.dataset.i = i; [...seg.children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
    list.style.setProperty('--n', g.tools.length); list.scrollTop = 0;
    list.replaceChildren(...g.tools.map((t, k) => {
      const now = t.name === here, first = t.links[0], id = `sw${i}-${k}`;
      const li = make('li', {},
        make('div', { className: 'row', style: `--k:${k}` },
          make('button', { type: 'button', className: 'pick', 'aria-controls': id }, picture(t), make('span', { textContent: t.name }, now ? make('small', { textContent: '目前開著' }) : null)),
          first.copy || now ? null : make('a', { className: 'jump', href: at(first.href), 'aria-label': `直接開啟${t.name}`, title: '直接開啟', ...(here ? { target: '_blank', rel: 'noopener' } : {}) }, draw(GO))),
        make('div', { className: 'more', id },
          make('div', { className: 'art' }, picture(t)), make('h3', { textContent: t.name }), make('p', { textContent: t.text }), make('p', { className: 'note', textContent: t.note }),
          first.copy && g.lead ? make('p', { className: 'note', textContent: g.lead }) : null, first.copy ? make('code', { className: 'addr', textContent: first.copy }) : null,
          make('div', { className: 'act' }, ...t.links.map(l => link(l, !!here)))));
      li.querySelector('.pick').onclick = () => { const wide = matchMedia('(min-width:701px)').matches; choose(li, wide || !li.classList.contains('swon')); if (!wide) li.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); };
      return li;
    }));
    const pick = Math.max(0, g.tools.findIndex(t => t.name === name)); choose(list.children[pick]); return list.children[pick].querySelector('.pick');
  };
  const open = (i, current = '') => { here = current; if (!box) build(); const f = show(i, current); if (!box.open) box.showModal(); f.focus({ preventScroll: true }); };

  if (home) home.append(...GROUPS.map((g, i) => make('button', { type: 'button', className: 'ban', 'aria-haspopup': 'dialog', onclick: () => open(i) },
    make('span', { className: 'say' }, make('b', { textContent: g.title }), make('span', { className: 'who', textContent: g.tools.map(t => t.name).join('、') }), make('span', { className: 'tap' }, draw(GRID), '選工具')),
    make('img', { src: at(g.art), alt: '' }))));
  else {
    // 頁尾留一點空間，按鈕才不會蓋住最下面的連結。
    document.body.style.paddingBottom = '84px';
    const path = location.href.split(/[?#]/)[0].replace(/index\.html$/, '');
    const gi = Math.max(0, GROUPS.findIndex(g => g.tools.some(t => t.links[0].href && at(t.links[0].href) === path)));
    const cur = GROUPS[gi].tools.find(t => t.links[0].href && at(t.links[0].href) === path)?.name || ' ';
    document.body.append(make('button', { type: 'button', className: 'swb', 'aria-haspopup': 'dialog', onclick: () => open(gi, cur) }, draw(GRID), '切換工具'));
  }
  window.openTools = open;
}
