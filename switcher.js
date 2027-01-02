/* 工具切換視窗。工具清單在 tools.js，這裡只管畫面。
   樣式名稱用 sw 開頭加長，避免和各工具頁自己的 .sw、.seg、.on 撞名。
   首頁有 <main id="tools">，會畫成兩個工具區；其他頁面會把橫幅排成「標題、工具圖示、人物」，點人物回首頁；右下角有「切換工具」，橫幅捲出畫面後旁邊會多一顆回首頁的圓形徽章，左上角浮出現在用的工具圖示和名稱。 */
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
.swbox .pick>:first-child{width:44px;height:44px;border-radius:11px;object-fit:contain;padding:2px;background:linear-gradient(140deg,#7b4a94,#b3386a)}.swbox .pick svg{padding:6px;color:#fffaf3}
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
.swb{display:inline-flex;align-items:center;gap:8px;min-height:52px;padding:8px 20px 8px 14px;border:1px solid #f0c9a0;border-radius:28px;background:linear-gradient(135deg,#4a2a63,#971b46);color:#fff;font:700 17px/1.3 "Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;cursor:pointer;box-shadow:0 10px 26px -8px #000a}.swb svg{width:30px;height:30px}
.swfix{position:fixed;right:16px;bottom:16px;z-index:8;display:flex;align-items:center;gap:10px;pointer-events:none}.swfix>*{pointer-events:auto}
.swgo{position:relative;width:56px;height:56px;border-radius:50%;flex:none;box-shadow:0 0 0 1px #f0c9a0,0 10px 26px -8px #000a;background:#260b31;transition:opacity .2s,transform .2s,visibility .2s}.swgo img{display:block;width:100%;height:100%}.swgo.off{opacity:0;visibility:hidden;transform:translateY(10px)}.swgo:hover{box-shadow:0 0 0 3px #f0cf95,0 10px 26px -8px #000a}.swgo:focus-visible{outline:3px solid #971b46;outline-offset:4px}
/* 滑鼠移到徽章上，徽章上方跳出對話框。 */
.swtip{position:absolute;left:50%;bottom:calc(100% + 15px);padding:7px 16px;border:2px solid #f0c9a0;border-radius:18px;background:#fffaf2;color:#4a2a63;font:700 17px/1.35 "Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;white-space:nowrap;box-shadow:0 10px 24px -8px #000a;pointer-events:none;opacity:0;visibility:hidden;transform:translate(-50%,8px) scale(.7);transform-origin:50% calc(100% + 10px);transition:opacity .15s,transform .25s cubic-bezier(.3,1.45,.5,1),visibility .15s}
.swtip::after{content:"";position:absolute;left:50%;bottom:-8px;width:12px;height:12px;background:inherit;border:solid #f0c9a0;border-width:0 2px 2px 0;transform:translateX(-50%) rotate(45deg)}
.swgo:focus-visible .swtip{opacity:1;visibility:visible;transform:translate(-50%,0)}@media(hover:hover){.swgo:hover .swtip{opacity:1;visibility:visible;transform:translate(-50%,0)}}.swgo.off .swtip{visibility:hidden}
.swnow{position:fixed;left:12px;top:8px;z-index:8;display:flex;align-items:center;gap:6px;max-width:calc(100vw - 24px);box-sizing:border-box;min-height:50px;padding:3px 13px 3px 5px;border:1px solid #f0c9a0;border-radius:27px;background:#fffaf2;color:#4a2a63;box-shadow:0 10px 26px -10px #000a;font:700 15px/1.25 "Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;text-wrap:balance;word-break:keep-all;overflow-wrap:anywhere;pointer-events:none;transition:opacity .2s,transform .2s,visibility .2s}.swnow img{display:block;width:42px;height:42px;flex:none;object-fit:contain}.swnow.off{opacity:0;visibility:hidden;transform:translateY(-10px)}
@media(min-width:701px){.swnow{left:16px;font-size:16px}}
/* 圖示浮在左上角：窄畫面把會黏在上緣的東西往下讓，寬畫面讓內容往右讓。 */
@media(max-width:1259px){html:has(.swnow){scroll-padding-top:62px}body:has(.swnow) main .ed{height:clamp(560px,calc(100vh - 76px),1100px)}body:has(.swnow) main .see{top:64px}}
@media(min-width:1260px){.swnow{left:8px;top:16px;width:clamp(92px,7.2vw,138px);flex-direction:column;gap:4px;padding:0;border:0;background:none;box-shadow:none;text-align:center;font-size:clamp(14px,.95vw,17px)}.swnow img{width:82%;height:auto;filter:drop-shadow(0 6px 9px #12051f66)}.swnow b{max-width:100%;padding:4px 3px;min-width:80%;border:1px solid #f0c9a0;border-radius:14px;background:#fffaf2;box-shadow:0 6px 16px -8px #000a}
body.editing main,body:has(.ed) main{--mw:1500px}body:has(.swnow) main{padding-left:max(2vw,16px,calc(clamp(92px,7.2vw,138px) + 22px - max(0px,(100vw - var(--mw,1120px))/2)))}}
header.swhd.swhd{--h:clamp(176px,15.5vw,232px);padding:0 max(4vw,16px);background:#260b31}body:has(#tool:not([hidden])) header.swhd.swhd{--h:clamp(132px,11vw,160px)}
.swhd::before{content:"";position:absolute;z-index:1;inset:0;pointer-events:none;background:radial-gradient(38% 95% at 78% 62%,#c9487a73,transparent),radial-gradient(34% 90% at 50% 30%,#7b4ab066,transparent)}
.swhd.swhd .bn{inset:0;width:100%;height:100%;object-fit:cover;object-position:0 50%;opacity:1}
.swhd.swhd.swhd .hero{position:relative;z-index:2;max-width:1600px;height:var(--h);margin:auto;padding:0;display:grid;grid-template:100%/auto minmax(0,1fr) calc(var(--h)*1.16);gap:clamp(10px,2vw,32px);align-items:center}
.swhd.swhd.swhd .hero>.swti{padding:0;min-width:0}.swhd.swhd.swhd h1{display:flex;align-items:center;gap:.35em;margin:0 0 12px;word-break:keep-all;text-wrap:balance;font-size:clamp(28px,3vw,44px);line-height:1.2}.swhd.swhd.swhd h1 a{display:flex;align-items:center;gap:.35em;color:inherit;text-decoration:none}
.swhd.swhd.swhd .hero h1 img{width:1.75em;height:1.75em;max-width:none;margin:0;flex:none;object-fit:contain;justify-self:auto;filter:drop-shadow(0 5px 8px #12051f80)}
.swhd.swhd .local{margin:0}
.swpop{position:relative;align-self:stretch;container-type:size;pointer-events:none}.swpop span{position:absolute;left:calc(var(--x)*1%);top:calc(var(--y)*1%);width:min(var(--w)*1.3cqw,var(--w)*3.9cqh);translate:-50% -50%;rotate:calc(var(--r)*1deg)}.swhd.swhd.swhd .swpop img{display:block;width:100%;max-width:none;filter:drop-shadow(0 6px 9px #12051f80)}
.swme{position:relative;display:block;align-self:stretch;color:#fff1d6;text-decoration:none;touch-action:manipulation}.swhd.swhd.swhd .swme img{display:block;position:absolute;top:8px;left:0;width:100%;height:auto;max-width:none;filter:drop-shadow(0 10px 18px #12051f99);transform-origin:50% 90%;transition:transform .25s cubic-bezier(.3,1.45,.5,1)}.swme:hover img{transform:scale(1.04)}
.swme b{position:absolute;left:50%;bottom:10px;translate:-50% 0;white-space:nowrap;padding:5px 14px;border:1px solid #f0c9a0;border-radius:20px;background:linear-gradient(135deg,#4a2a63,#971b46);font:700 15px/1.4 "Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;box-shadow:0 6px 16px -6px #000a}.swme:hover b{border-color:#fff}.swme:focus-visible{outline:3px solid #f0cf95;outline-offset:-4px;border-radius:18px}
@media(min-width:701px) and (max-width:1000px){.swpop{display:flex;flex-wrap:wrap;align-content:center;justify-content:space-around;gap:12px 4px}.swpop span{position:static;translate:none;width:min(29%,74px)}.swpop span:nth-child(n+7){display:none}}
@media(max-width:700px){.swhd.swhd.swhd .hero{height:auto;grid-template:auto 62px/minmax(0,1fr) 34%;gap:0 8px}.swhd.swhd.swhd .hero>.swti{grid-area:1/1;padding:16px 0 2px}.swhd.swhd.swhd h1{font-size:clamp(23px,6.7vw,28px);margin-bottom:8px}.swhd.swhd .local{font-size:14px;line-height:1.45;padding:5px 12px}.swhd .intro{display:none}
.swpop{grid-area:2/1;container-type:normal;display:flex;gap:4px;align-items:center}.swpop span{position:static;translate:none;width:min(20%,52px)}.swpop span:nth-child(n+6){display:none}.swpop span:nth-child(even){margin-top:-10px}.swme{grid-area:1/2/3/3;min-height:150px}.swhd.swhd.swhd .swme img{width:calc(100% + 14px)}.swme b{bottom:8px;font-size:14px;padding:4px 11px}.swgo{width:50px;height:50px}.swfix{right:12px;bottom:12px;gap:8px}}
@media(prefers-reduced-motion:no-preference){.swpop span{animation:swpop .6s calc(var(--k)*55ms + .1s) cubic-bezier(.3,1.45,.5,1) backwards}.swpop img{animation:swbob calc(3.4s + var(--k)*.17s) calc(var(--k)*-.6s) ease-in-out infinite alternate}@keyframes swpop{from{opacity:0;transform:translateX(60px) scale(.15) rotate(50deg)}}@keyframes swbob{from{transform:translateY(-4px) rotate(-2deg)}to{transform:translateY(4px) rotate(2deg)}}}
@media(prefers-reduced-motion:reduce){.swme img,.swgo,.swtip,.swnow{transition:none!important}}
.swask{width:min(420px,calc(100vw - 32px));box-sizing:border-box;padding:24px 24px 20px;border:1px solid #f0c9a0;border-radius:18px;background:#fffaf2;color:#4a2a63;box-shadow:0 24px 60px -12px #000c;font-family:"Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;text-align:center}.swask::backdrop{background:#12051ab3}.swask p{margin:0 0 20px;font-size:19px;font-weight:700;line-height:1.6;color:inherit;text-wrap:balance;word-break:keep-all;overflow-wrap:anywhere}.swask div{display:flex;gap:10px}.swask button{flex:1;min-height:48px;margin:0;padding:8px 12px;border:1.5px solid #971b46;border-radius:12px;background:#fff;color:#971b46;font-family:inherit;font-size:17px;font-weight:700;line-height:1.3;cursor:pointer}.swask .stay{background:#971b46;color:#fff}.swask button:hover{box-shadow:0 0 0 3px #f0cf95}.swask button:focus-visible{outline:3px solid #4a2a63;outline-offset:3px}
@media print{.swfix,.swnow{display:none}}
@media(max-width:700px){
.swb{min-height:48px;padding:6px 16px 6px 10px;font-size:16px}.swb svg{width:26px;height:26px}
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

  /* 還沒存檔就要離開時先問一聲。
     有放檔案、打字或編輯就記成「還沒存」，真的送出下載才算存好；複製不算。工具用按鈕或拖曳改內容時，會自己呼叫 touched()。 */
  const guard = path => {
    const $ = id => document.getElementById(id), full = id => !!$(id)?.value.trim(), seen = id => !!$(id) && !$(id).hidden;
    const page = path.replace(at('./'), ''), hint = ['l2', 'l3'].map(id => $(id)?.textContent);
    // 同一頁裡互不相干的內容分開記，例如圖片的「壓縮」和「編輯」。
    const part = () => page === 'image-tools/' ? { '#edit': 'edit', '#convert': 'convert', '#shot': 'shot' }[location.hash] || 'compress' : page === 'deid-tools/' && location.hash === '#restore' ? 'restore' : '';
    // 畫面上現在有沒有會不見、而且可以存的東西。
    const has = p => ({
      'pdf-tools/': () => seen('tool') && $('list').childElementCount > 0 && !(seen('mo') && !$('mo').querySelector('#save,#savez')),
      'image-tools/': () => p === 'edit' ? !!$('body').firstChild : p === 'shot' ? !!$('body').querySelector('.view,#st') : $('list').childElementCount > 0,
      'deid-tools/': () => p ? ['l2', 'l3'].some((id, i) => $(id).textContent !== hint[i]) && !($('undone').firstChild && !$('save3')) : seen('setup') && !($('result').firstChild && !$('save1')),
      'qr-tools/': () => full('text') || seen('logorow'),
      'slide-tools/': () => seen('work') || seen('prog'),
      'media-tools/': () => $('list').childElementCount > 0,
      'roster-tools/': () => seen('setup')
    }[page]?.() ?? false);
    // 要存幾個檔才算存完：一次做出好幾個檔時，要全部存過，或存成一個 ZIP。
    const need = () => page === 'deid-tools/' ? document.querySelectorAll('#save1,#save2').length || 1 : page === 'pdf-tools/' ? document.querySelectorAll('#mo .fl').length || 1 : page === 'image-tools/' && !/edit|shot/.test(part()) ? $('list').childElementCount : page === 'media-tools/' ? document.querySelectorAll('#list .fl:not(.bad)').length || 1 : 1;
    const todo = new Set(), kept = new Set(); let now = part(), going = false;
    const settle = () => { if (!has(now)) todo.delete(now); return todo.size > 0; };
    const stop = e => { if (!going && settle()) { e.preventDefault(); e.returnValue = true; } };
    const touch = window.touched = () => { todo.add(now); kept.clear(); addEventListener('beforeunload', stop); };
    const saved = name => { kept.add(name); if (/\.zip$/i.test(name) || kept.size >= need()) todo.delete(now); if (!todo.size) removeEventListener('beforeunload', stop); };
    let box, leave;
    const ask = f => {
      leave = f;
      if (!box) {
        box = make('dialog', { className: 'swask', 'aria-labelledby': 'swask' }, make('p', { id: 'swask', textContent: '目前尚未存檔，是否離開頁面？' }), make('div', {}, make('button', { type: 'button', className: 'stay', textContent: '留下', onclick: () => box.close() }), make('button', { type: 'button', textContent: '離開', onclick: () => { box.close(); leave(); } })));
        document.body.append(box);
      }
      if (!box.open) box.showModal(); box.firstChild.nextSibling.firstChild.focus();
    };
    const mine = e => e.target.closest?.('main') && !e.target.closest('#pgn,#jump');
    for (const k of ['input', 'change']) addEventListener(k, e => { if (mine(e)) touch(); }, true);
    for (const k of ['drop', 'paste']) addEventListener(k, e => { if ((e.dataTransfer || e.clipboardData)?.files.length) touch(); }, true);
    addEventListener('click', e => {
      const a = e.target.closest?.('a[href]'), b = e.target.closest?.('main button');
      if (a?.download && a.href.startsWith('blob:')) return saved(a.download);
      if (b?.matches('#run,#mask,#undo,#nologo')) touch();
      if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target && a.target !== '_self' || a.hasAttribute('download')) return;
      if (a.href.split('#')[0] === location.href.split('#')[0] && a.href.includes('#') || !settle()) return;
      e.preventDefault(); ask(() => { going = true; location.href = a.href; });
    }, true);
    // 只換網址的 # 也會清掉內容的兩個地方：PDF 工具書換功能、離開圖片編輯。
    addEventListener('hashchange', e => {
      // 長截圖送進編輯器，還沒存檔的記號跟著過去。
      if (now === 'shot' && part() === 'edit' && todo.delete('shot')) { kept.clear(); now = 'edit'; return touch(); }
      const loses = page === 'pdf-tools/' || now === 'edit';
      if (loses && has(now) && todo.has(now)) { e.stopImmediatePropagation(); const to = e.newURL; history.pushState(null, '', e.oldURL); return ask(() => { todo.delete(now); location.href = to; }); }
      settle(); kept.clear(); now = part();
    }, true);
    addEventListener('pageshow', () => { going = false; });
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
  // 首頁點某個工具時，name 只用來先選好那一個，不算「目前開著」。
  const open = (i, name = '', inside = 1) => { here = inside ? name : ''; if (!box) build(); const f = show(i, name); if (!box.open) box.showModal(); f.focus({ preventScroll: true }); };

  // 首頁兩個工具區的樣式和按鈕放在同一個檔案，瀏覽器暫存了舊的首頁也不會跑版。
  if (home) document.head.append(make('style', { textContent: `
.ban{position:relative;overflow:hidden;display:grid;grid-template:auto 1fr/minmax(0,1.1fr) minmax(0,1fr);border:1px solid #f0c9a0;border-radius:26px;color:#fff;background:radial-gradient(closest-side,#ffd9a847,transparent) 104% 50%/60% 130% no-repeat,radial-gradient(#ffffff17 1.5px,transparent 2px) 0 0/26px 26px,linear-gradient(115deg,#2b1548,#6b3a8a);box-shadow:0 18px 40px -24px #2a1447}
.ban+.ban{background:radial-gradient(closest-side,#ffc98a5c,transparent) 104% 50%/60% 130% no-repeat,radial-gradient(#ffffff17 1.5px,transparent 2px) 0 0/26px 26px,linear-gradient(115deg,#4a0f2c,#a5325f)}
.say{padding:clamp(18px,2.2vw,32px) 0 0 clamp(18px,2.2vw,34px);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 16px;align-items:center}.say h2{margin:0;font:900 clamp(29px,3vw,44px)/1.15 Kai,"Noto Serif TC","PMingLiU",serif;color:#fff1d6;word-break:keep-all}.say p{margin:0;grid-row:2;color:#f3e2ee;line-height:1.5}
.ban button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}.bits a{box-sizing:border-box;color:inherit;text-decoration:none;touch-action:manipulation}
.tap{grid-column:2;grid-row:1/3;display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:6px 20px 6px 12px;border:1px solid #f0c9a0;border-radius:26px;background:#1b0b2bb3}.ban .tap{font-weight:700}.tap svg{width:28px;height:28px}.tap path{fill:none;stroke:#f0cf95;stroke-width:2.6;stroke-linejoin:round}
.bits{list-style:none;margin:0;padding:clamp(12px,1.4vw,20px) 0 clamp(18px,2.2vw,32px) clamp(18px,2.2vw,34px);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:1fr;gap:clamp(8px,.9vw,14px)}.bits[data-n="7"],.bits[data-n="8"]{grid-template-columns:repeat(4,minmax(0,1fr))}
.bits :is(a,button){width:100%;height:100%;padding:8px 8px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border:1px solid #ffffff2e;border-radius:20px;background:#1b0b2b6b;line-height:1.35;transition:background .2s,border-color .2s}
.bits img,.bits svg{width:clamp(70px,6.5vw,118px);aspect-ratio:1;margin-bottom:6px;transition:transform .25s cubic-bezier(.3,1.6,.5,1)}.bits[data-n="3"] img{width:clamp(96px,10.5vw,190px)}.bits svg path{fill:none;stroke:#f0cf95;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.bits b{text-wrap:balance}.bits small{font-size:14px;color:#f0d9e6}
.ban::before{content:"";position:absolute;right:5%;top:-16%;width:36%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 42% 38%,#ffe9c43d,#ffc9a81f 60%,#ffc9a812);box-shadow:0 0 90px #ffd9a833;pointer-events:none}.say,.bits{position:relative}.art{grid-column:2;grid-row:1/3;align-self:end;justify-self:center;display:block;position:relative;width:97%;margin-top:14px;filter:drop-shadow(0 0 22px #12051f66)}
.ban :focus-visible{outline-color:#ffd9a8}
@media(hover:hover){.bits :is(a,button):hover{background:#1b0b2bb3;border-color:#f0c9a0}.bits :is(a,button):hover img{transform:scale(1.1) rotate(-4deg)}.tap:hover{background:#1b0b2b}}
@media(prefers-reduced-motion:reduce){.bits *{transition:none}}
@media(max-width:1000px){.say{grid-template-columns:minmax(0,1fr)}.bits small{display:none}.tap{grid-column:1;grid-row:3;justify-self:start;margin-top:8px}.ban{grid-template:auto auto/minmax(0,1fr) 50%}.say{align-self:center;padding:14px 0 12px clamp(16px,3vw,28px)}.say p{text-wrap:balance}.art{grid-row:1;width:100%;max-width:400px;margin:12px 0 0}.ban::before{top:-40%}.bits,.bits[data-n]{grid-column:1/3;padding:12px;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:auto;background:#1b0b2b80;border-top:2px solid #d9b878}.bits :is(a,button){justify-content:start}}
@media(min-width:761px) and (max-width:1000px){.bits[data-n="6"]{grid-template-columns:repeat(6,minmax(0,1fr))}.bits[data-n="7"]{grid-template-columns:repeat(7,minmax(0,1fr))}.bits[data-n="8"]{grid-template-columns:repeat(4,minmax(0,1fr))}.bits[data-n="3"] img{width:110px}}
@media(max-width:760px){.say h2{font-size:clamp(25px,7.4vw,34px)}.say p{font-size:15px}.bits :is(a,button){padding:8px 4px 10px;border-radius:16px}.bits img,.bits svg,.bits[data-n="3"] img{width:min(72px,100%)}.bits b{font-size:15px}}` }));
  if (home) home.append(...GROUPS.map((g, i) => {
    const bits = make('ul', { className: 'bits' }, ...g.tools.map((t, k) => make('li', { style: `--k:${k}` }, (g.direct && t.links[0].href ? (...kids) => make('a', { href: at(t.links[0].href) }, ...kids) : (...kids) => make('button', { type: 'button', 'aria-haspopup': 'dialog', onclick: () => open(i, t.name, 0) }, ...kids))(picture(t), make('b', { textContent: t.name }), t.tip ? make('small', { textContent: t.tip }) : null))));
    bits.dataset.n = g.tools.length;
    return make('section', { className: 'ban' },
      make('div', { className: 'say' }, make('h2', { textContent: g.title }), make('p', { textContent: g.hint || '' }), make('button', { type: 'button', className: 'tap', 'aria-haspopup': 'dialog', 'aria-label': `${g.title}，選工具`, onclick: () => open(i) }, draw(GRID), '選工具')),
      bits, make('img', { className: 'art', src: at(g.art), alt: '' }));
  }));
  else {
    // 頁尾留一點空間，按鈕才不會蓋住最下面的連結。
    document.body.style.paddingBottom = '84px';
    const path = location.href.split(/[?#]/)[0].replace(/index\.html$/, '');
    const gi = Math.max(0, GROUPS.findIndex(g => g.tools.some(t => t.links[0].href && at(t.links[0].href) === path)));
    const tool = GROUPS[gi].tools.find(t => t.links[0].href && at(t.links[0].href) === path), cur = tool?.name || ' ';
    const head = document.querySelector('header'), hero = head?.querySelector('.hero');
    const back = (cls, ...kids) => make('a', { className: cls, href: at('./'), title: '回首頁', 'aria-label': '回首頁' }, ...kids);
    const tip = make('span', { className: 'swtip', textContent: '回首頁' }), badge = back('swgo off', make('img', { src: at('assets/mark.webp'), alt: '', width: 56, height: 56 }), tip);
    badge.removeAttribute('title'); // 徽章有自己的對話框，不再跳出瀏覽器的小字。
    // 往下捲時浮在左上角，讓人知道現在用的是哪個工具；標題已經有名稱，所以不重複唸給螢幕報讀軟體聽。
    const name = make('b', { textContent: cur }), now = tool && make('div', { className: 'swnow off', 'aria-hidden': 'true' }, picture(tool), name);
    if (hero) {
      // 橫幅：左邊標題、中間跳出其他工具的圖示、右邊人物。點人物回首頁。
      const h1 = hero.querySelector('h1'), side = make('div', { className: 'swti' }, h1, ...[...hero.querySelectorAll('.intro,.local,.trial')]);
      if (tool) (h1.querySelector('a') || h1).replaceChildren(picture(tool), tool.name);
      const spots = [[8, 30, 12, -10], [25, 27, 12, 7], [42, 31, 11, -6], [59, 27, 12, 8], [76, 31, 11, -8], [16, 74, 11, 9], [34, 75, 12, -5], [51, 74, 11, 8], [68, 75, 12, -6], [85, 73, 11, 7], [93, 27, 10, 9]];
      const bits = ['pdf', 'photo', 'qr', 'card', 'slide', 'ledger', 'idcard', 'sign', 'tune', 'cut', 'lock', 'media'].map(n => `assets/i-${n}.webp`).filter(f => f !== tool?.image).slice(0, spots.length);
      hero.replaceChildren(side,
        make('div', { className: 'swpop', 'aria-hidden': 'true' }, ...bits.map((f, k) => { const [x, y, w, r] = spots[k]; return make('span', { style: `--k:${bits.length - k};--x:${x};--y:${y};--w:${w};--r:${r}` }, make('img', { src: at(f), alt: '' })); })),
        back('swme', make('img', { src: at('assets/guide.webp'), alt: '', width: 760, height: 904 }), make('b', { textContent: '回首頁' })));
      head.classList.add('swhd');
      // 橫幅捲出畫面後，才出現回首頁的徽章和現在的工具。
      new IntersectionObserver(([e]) => { for (const x of [badge, now]) x?.classList.toggle('off', e.isIntersecting); }).observe(head);
    } else badge.classList.remove('off');
    guard(path);
    const last = () => {
      const wide = getComputedStyle(document.querySelector('main') || document.body).maxWidth; if (wide.endsWith('px')) document.body.style.setProperty('--mw', wide);
      // PDF 工具書打開其中一項功能時，顯示那一項的名稱，例如「合併 PDF」。
      const sub = document.getElementById('tool'), title = sub?.querySelector('h2'), say = () => { name.textContent = !sub.hidden && title.textContent.trim() || cur; };
      if (now && title) { const watch = new MutationObserver(say); watch.observe(sub, { attributes: true, attributeFilter: ['hidden'] }); watch.observe(title, { childList: true, characterData: true, subtree: true }); say(); }
      document.body.append(now || '', make('div', { className: 'swfix' }, badge, make('button', { type: 'button', className: 'swb', 'aria-haspopup': 'dialog', onclick: () => open(gi, cur) }, draw(GRID), '切換工具')));
    };
    document.readyState === 'loading' ? addEventListener('DOMContentLoaded', last) : last();
  }
  window.openTools = open;
}
