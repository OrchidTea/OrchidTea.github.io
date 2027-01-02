(() => {
  const API = 'https://orchidtea-short-url.pages.dev'; /* 組頁面時由 build.py 填入查詢程式的網址 */
  const $ = id => document.getElementById(id);
  let turn = 0, shotTurn = 0, now = null, seen = null, engine = null;

  const LIMIT = { minute: '用得太快了，請過一分鐘再試。', mine: '今天的使用次數已經用完，請明天再試。', day: '今天所有人的使用次數已經用完，請明天再試。' };
  const KEYS = { code: '通行碼不對，請再確認一次。', locked: '通行碼打錯太多次，請等 10 分鐘再試。', setup: '通行碼驗證還沒設定好，現在不能掃描或看畫面。' };
  const NEED = '請先輸入同仁通行碼。';
  const STOP = {
    badurl: '這不像網址，請再檢查一次。', scheme: '只能查 http 或 https 開頭的網址。', toolong: '這個網址太長了，沒辦法查。',
    port: '這個網址指定了特別的連接埠，為了安全不去開。', ipv6: '這個網址用的是 IPv6 位址，這裡沒辦法查。', private: '這個網址指向內部網路，為了安全不去開。',
    origin: '這個網頁沒有使用查詢程式的權限。'
  };
  const HALF = {
    stuck: '沒有還原成功。這個短網址沒有直接轉址，可能要先按按鈕、等倒數或輸入密碼。', gone: '沒有還原成功。這個短網址不存在，或已經失效。',
    refused: '沒有還原成功。短網址服務拒絕了這次查詢。', timeout: '沒有還原成功。對方太久沒有回應，可以等一下再試。', dns: '沒有還原成功。找不到這個網站，請確認有沒有打錯。',
    network: '沒有還原成功。連不上短網址服務，可以等一下再試。', tls: '沒有還原成功。這個網站的安全憑證有問題，請不要開。',
    loop: '沒有還原成功。這個網址一直繞回自己，請不要開。', many: '沒有還原成功。轉址超過 10 次，這不正常，請不要開。',
    ip: '這個網址直接用數字位址，查詢程式不能開，沒有再往下查。', port: '後面的網址指定了特別的連接埠，為了安全沒有再查。', ipv6: '後面的網址用的是 IPv6 位址，沒辦法再查。', private: '這個網址指向內部網路，為了安全不去開。', toolong: '後面的網址太長，沒有再查。'
  };
  /* 這幾種沒還原成功的，Google 可能還是開得了，所以照樣可以看畫面 */
  const TRY = new Set(['stuck', 'timeout', 'refused', 'network']);
  const THREAT = {
    MALWARE: ['這個網站可能含有惡意程式，會傷害你的電腦或手機。', 'https://developers.google.com/search/docs/advanced/security/malware', '認識惡意程式'],
    SOCIAL_ENGINEERING: ['這可能是釣魚或詐騙網站，會騙你輸入密碼、卡號或安裝軟體。', 'https://www.antiphishing.org/', '認識釣魚網站'],
    UNWANTED_SOFTWARE: ['這個網站可能會讓你裝到不想要的軟體。', 'https://www.google.com/about/company/unwanted-software-policy.html', '認識不受歡迎的軟體'],
    POTENTIALLY_HARMFUL_APPLICATION: ['這個網站可能會提供有害的手機 App。', 'https://developers.google.com/search/docs/advanced/security/malware', '認識惡意程式']
  };
  const SIGN = {
    private: () => '網址指向內部網路，正常的連結不會這樣。', lookalike: s => `網域裡有「${s.name}」的字樣，但不是這個工具認得的官方網域，可能是冒名。`,
    punycode: s => `網域用了特殊字母，看起來像「${s.shown}」，容易和別的網站搞混。`, ip: () => '直接用數字位址，沒有網站名稱。', program: () => '網址指向程式檔，開啟後可能會安裝軟體。',
    download: () => '一打開就會要你下載檔案。', tls: () => '網站的安全憑證有問題。', onward: s => `這個網站還會再把人帶到 ${s.to}，請按「再往下查一次」。`, shared: () => '架在任何人都能免費申請的平台上，請確認是不是你認識的單位。', hops: s => `中間轉了 ${s.n} 次。`, http: () => '連線沒有加密，不要在上面輸入資料。'
  };
  const MILD = new Set(['hops', 'http', 'shared', 'onward']);

  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const say = (t, bad) => { $('note').textContent = t || ''; $('note').hidden = !t; $('note').className = bad ? 'bad' : ''; };
  const link = (href, text) => { const a = el('a', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };

  async function ask(kind, body) {
    if (window.resolverDemo) return window.resolverDemo(kind, body);
    if (!API) return { state: 'off' };
    try {
      const r = await fetch(`${API}/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' });
      return await r.json();
    } catch { return { state: 'down' }; }
  }
  const trouble = r => KEYS[r.state] || (r.state === 'limit' ? LIMIT[r.which] : r.state === 'off' ? '查詢程式還沒接上，現在不能查。' : r.state === 'down' || r.state === 'error' ? '查詢程式沒有回應，請等一下再試。' : '');

  /* 通行碼：兩個格子內容同步。對了才記在這個分頁，關掉分頁就忘記。 */
  const KEEP = 'short-url-code', boxes = [...document.querySelectorAll('.code')];
  const store = (f, d) => { try { return f(sessionStorage); } catch { return d; } };
  let passed = false;
  const code = () => boxes[0].value.trim();
  const fill = v => { for (const b of boxes) b.value = v; };
  const gate = () => { $('gate').hidden = !$('scan').checked || passed; $('gate2').hidden = passed; $('go').textContent = $('scan').checked ? '還原並掃描' : '還原'; };
  function answer(r) {
    if (r.state === 'code') { passed = false; store(s => s.removeItem(KEEP)); }
    else if (!['locked', 'setup', 'limit', 'off', 'down', 'error', 'badurl'].includes(r.state)) { passed = true; store(s => s.setItem(KEEP, code())); }
    gate();
  }
  for (const b of boxes) b.oninput = () => fill(b.value);
  fill(store(s => s.getItem(KEEP), '') || ''); passed = !!code();

  /* 從貼上的整段訊息裡挑出第一個網址 */
  function pick(t) {
    const m = /https?:\/\/[^\s<>"「」『』（），。、；]+/i.exec(t);
    if (m) return m[0];
    t = t.trim();
    return t && !/\s/.test(t) && !/^[a-z][a-z\d+.-]*:/i.test(t) && /^[^/]+\.[^/]+/.test(t) ? 'https://' + t : t;
  }

  /* 只有真正的網站名稱用深色，前面的子網域用淺色 */
  function showSite(host, main) {
    const p = $('site'); p.textContent = '';
    if (main && host.endsWith(main)) p.append(host.slice(0, -main.length), el('b', main)); else p.append(el('b', host));
  }

  async function run(url) {
    const mine = ++turn, scan = $('scan').checked; shotTurn++; now = seen = engine = null;
    $('out').hidden = true; $('go').disabled = true; say('正在還原……');
    const r = await ask('resolve', { url });
    if (mine !== turn) return;
    $('go').disabled = false;
    const t = trouble(r);
    if (t) return say(t, true);
    if (r.state === 'userinfo' && !r.steps) return say(`這個網址的「@」前面是障眼法，真正會到的網站是 ${r.host}。這是常見的騙人寫法，請不要開。`, true);
    if (!r.steps) return say(STOP[r.state] || STOP.badurl, true);
    now = r;
    say(r.state === 'ok' ? '' : r.state === 'same' ? '這個網址沒有轉到別的地方，它本身就是最後的網址。'
      : r.state === 'app' ? `這個短網址會叫手機或電腦開啟 App，不是一般網頁：${r.to}`
      : r.state === 'userinfo' ? `後面的網址用「@」當障眼法，真正會到的網站是 ${r.host}。這是常見的騙人寫法，請不要開。`
      : (HALF[r.state] || '沒有還原成功。') + (TRY.has(r.state) ? '也可以按下面的「看網站畫面」，讓 Google 代替你開，看它會到哪個網站。' : ''), !['ok', 'same', 'app'].includes(r.state));
    const good = r.state === 'ok' || r.state === 'same', host = new URL(r.url).hostname;
    $('h-long').textContent = good ? '原本的長網址' : '只查到這裡';
    $('long').value = r.url; showSite(host, ''); $('ptitle').hidden = true;
    $('again').hidden = r.state !== 'ok';
    $('way').hidden = r.steps.length < 2; $('way').open = false;
    $('way').firstElementChild.textContent = `看中間經過的 ${r.steps.length} 個網址`;
    $('steps').replaceChildren(...r.steps.map(s => el('li', s)));
    $('look').hidden = !good && !TRY.has(r.state); clearShot();
    now.good = good; $('signbox').hidden = true; showRisk();
    $('out').hidden = false;
    if (scan) runScan();
    const c = await ask('check', { steps: r.steps });
    if (mine === turn) { seen = c; showRisk(); }
  }

  async function runScan() {
    const mine = turn, steps = now.steps;
    engine = { state: 'busy' }; showRisk();
    const r = await ask('scan', { steps, code: code() });
    if (mine !== turn) return;
    answer(r); engine = r; showRisk();
  }

  function verdict(cls, head, lines) {
    const v = $('verdict'); v.className = cls;
    v.replaceChildren(el('b', head), ...lines.map(l => { const p = el('p'); p.append(...[].concat(l)); return p; }));
  }

  /* 還原後的檢查（seen）和病毒掃描（engine）各自回來，哪個先到就先更新。 */
  function showRisk() {
    const c = seen || {}, good = now.good, signs = c.signs || [], strong = signs.some(s => !MILD.has(s.id)), e = engine?.state;
    if (c.host) showSite(c.host, c.site);
    if (c.page?.title) { $('ptitle').textContent = `網頁標題：${c.page.title}`; $('ptitle').hidden = false; }
    if (e === 'hit') {
      const list = engine.types.map(t => THREAT[t]).filter(Boolean);
      verdict('hit', '發現可能的風險，建議不要開', [...list.map(([t, href, name]) => [t, link(href, name)]), [link('https://developers.google.com/safe-browsing/v4/advisory', 'Advisory provided by Google'), '（由 Google 提供的警示）']]);
    } else if (e === 'clear' && !good) {
      verdict('care', '還不知道最後會到哪個網站', ['只查得到上面這個網址，Google Safe Browsing 沒有它的紀錄，但它後面的網站沒有查到。不認識的話請不要開。']);
    } else if (e === 'clear') {
      verdict(strong ? 'care' : 'none', strong ? '有可疑跡象，請小心' : '目前未發現已知風險', [strong ? 'Google Safe Browsing 沒有這個網址的紀錄，但下面的跡象值得注意。' : 'Google Safe Browsing 沒有這個網址的紀錄。查不到不代表安全，新的釣魚網站常常還沒被收錄。']);
    } else if (e === 'private' || c.page?.why === 'private') verdict('care', '有可疑跡象，請不要開', ['這個網址指向內部網路，所以沒有送去掃描。']);
    else if (e === 'busy') verdict('', '正在掃描……', []);
    else if (!e) verdict(strong ? 'care' : '', !seen ? '正在檢查……' : strong ? '有可疑跡象，請小心' : '還沒有做病毒掃描', seen ? [strong ? '還沒有做病毒掃描，但下面的跡象值得注意。' : '這次只還原網址，還沒有和 Google 的惡意網址資料庫比對，不能當作安全。', ...(trouble(c) ? [trouble(c)] : [])] : []);
    else if (KEYS[e]) verdict('care', '沒有掃描', [KEYS[e]]);
    else verdict('care', '資料庫沒有查成', [trouble(engine) || '這次沒有得到 Google Safe Browsing 的結果，請當作還沒檢查。', ...(strong ? ['下面另外有可疑跡象，請小心。'] : [])]);
    const items = signs.filter(s => SIGN[s.id]).map(s => el('li', SIGN[s.id](s)));
    if (c.page && !c.page.read && c.page.why !== 'private') items.push(el('li', '查詢程式讀不到這個網頁，所以沒辦法確認它會不會要你下載檔案。'));
    if (signs.some(s => s.id === 'onward')) $('again').hidden = false;
    $('signs').replaceChildren(...items); $('signbox').hidden = !items.length;
    if (c.page?.why === 'private') $('look').hidden = true;
    $('scanbar').hidden = !seen || ['busy', 'hit', 'clear', 'private'].includes(e) || c.page?.why === 'private';
  }

  function clearShot() { shotTurn++; $('frame').hidden = $('moved').hidden = $('wait').hidden = true; $('pic').removeAttribute('src'); $('shoot').disabled = false; }

  async function shoot() {
    if (!now) return;
    if (!code()) { clearShot(); $('wait').hidden = false; $('wait').textContent = NEED; return boxes[1].focus(); }
    clearShot(); const mine = shotTurn, view = $('view').value, url = now.url;
    $('shoot').disabled = true; $('wait').hidden = false; $('wait').textContent = 'Google 正在開網站拍畫面，通常要等十幾秒到半分鐘……';
    const r = await ask('shot', { url, view, code: code() });
    if (mine !== shotTurn) return;
    answer(r);
    $('shoot').disabled = false;
    if (r.state !== 'ok') { $('wait').textContent = trouble(r) || (r.state === 'busy' ? '畫面預覽現在太多人用，請等一下再試。' : '拍不到這個網站的畫面。網站可能打不開、擋住了 Google，或不是一般網頁。'); return; }
    $('wait').hidden = true;
    const start = new URL(url).hostname; let end = start;
    try { end = new URL(r.end).hostname; } catch { /* 沒有回報最後的網址 */ }
    $('fhost').textContent = end; $('pic').src = r.image; $('pic').alt = `${end} 的網站畫面`;
    $('frame').className = view === 'desktop' ? 'wide' : ''; $('frame').hidden = false;
    if (end.replace(/^www\./, '') !== start.replace(/^www\./, '')) {
      $('moved').firstElementChild.textContent = `打開後又被帶到另一個網站：${end}。上面的檢查還沒有查過它。`;
      $('moved').hidden = false; $('follow').onclick = () => { $('link').value = r.end; run(r.end); };
    }
  }

  $('form').onsubmit = e => {
    e.preventDefault();
    const u = pick($('link').value);
    if (!u) { say('請先貼上短網址。', true); return $('link').focus(); }
    if ($('scan').checked && !code()) { say('請先輸入同仁通行碼，或把「病毒掃描」的勾拿掉。', true); return boxes[0].focus(); }
    run(u);
  };
  $('again').onclick = () => { if (now) { $('link').value = now.url; run(now.url); } };
  $('scan').checked = false; gate();
  $('scan').onchange = gate;
  $('rescan').onclick = () => {
    if (!now) return;
    $('scan').checked = true; gate();
    if (!code()) { say(NEED, true); return boxes[0].focus(); }
    say(''); runScan();
  };
  $('shoot').onclick = shoot;
  boxes[1].onkeydown = e => { if (e.key === 'Enter') shoot(); };
  $('view').onchange = () => { if (!$('frame').hidden) shoot(); };
  $('copy').onclick = async () => {
    const b = $('copy');
    try { await navigator.clipboard.writeText($('long').value); b.textContent = '已複製'; }
    catch { $('long').select(); b.textContent = document.execCommand('copy') ? '已複製' : '請按 Ctrl+C 複製'; }
    setTimeout(() => { b.textContent = '複製長網址'; }, 2000);
  };
})();
