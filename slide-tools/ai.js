// AI 修字的畫面和連線。規則和比對在 fix.js；金鑰只在這個網頁的記憶體裡，勾了才存在這台電腦。
import { RULE, pack, read, diff } from './fix.js';
const $ = id => document.getElementById(id);
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
class Oops extends Error {}

// ---- 建議模型：要換模型改這裡就好 ----
const MODELS = {
  gemini: { name: 'Google Gemini', list: [['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite'], ['gemini-3.8-flash', 'Gemini 3.8 Flash']], hint: '有免費額度。但是用免費額度時，你送出的文字會被 Google 用來改進產品，審查人員也可能看到，只適合公開的內容。' },
  anthropic: { name: 'Claude', list: [['claude-haiku-5-5', 'Claude Haiku 5.5'], ['claude-sonnet-5-6', 'Claude Sonnet 5.6']], hint: '付費服務，和 Claude 的月費分開計算。請先在後台設定每月上限。' },
  openai: { name: 'OpenAI', list: [['gpt-6-luna', 'GPT-6 Luna'], ['gpt-6.2-sol', 'GPT-6.2 Sol']], hint: '付費服務，和 ChatGPT 的月費分開計算。請先在後台設定每月上限。' }
};
const STORE = 'orchidtea-slide-ai-v1', COPY = 15000, keys = {}; let host, was = 'gemini', stopper = null, was1 = '', items = [], last = null;

export function setup(h) {
  host = h;
  for (const b of document.querySelectorAll('#ways button')) b.onclick = () => way(b.dataset.w);
  $('prov').onchange = () => { provider(); store(); }; $('model').onchange = $('key').onchange = $('keep').onchange = store;
  $('scope').onchange = preview; $('forget').onclick = () => { $('key').value = ''; for (const k in keys) delete keys[k]; $('keep').checked = false; store(); host.say('已清除這台電腦上的金鑰。', 5000); };
  $('back').oninput = () => { $('check').disabled = !$('back').value.trim(); };
  $('check').onclick = () => { const r = read($('back').value, host.pages()); if (!r.list.length && !r.none && !r.rows) return host.say('看不懂這段回答。請確認貼的是 AI 的整段回覆，每行都有「1-2｜文字」這樣的編號。', 12000); report(r); };
  $('test').onclick = () => guard(async () => { host.say('測試連線中，只會送出一句測試文字…'); await once('只回答 OK。', '測試'); store(); host.say('連線成功，可以使用。', 6000); });
  $('run').onclick = () => guard(run); $('halt').onclick = () => stopper?.abort(); $('apply').onclick = apply; $('undo').onclick = undo;
  let s = null; try { s = JSON.parse(localStorage.getItem(STORE)); } catch { /* 沒有存過，或瀏覽器不允許 */ }
  if (s && MODELS[s.prov]) { $('prov').value = was = s.prov; $('key').value = s.key || ''; $('keep').checked = true; }
  provider(s?.model); way('copy');
}
export function reset() { stopper?.abort(); items = []; last = null; $('fixes').replaceChildren(); $('found').hidden = true; $('back').value = ''; $('check').disabled = true; $('undo').hidden = true; $('agree').checked = false; }
export function ready() { const on = host.ready(); $('aibody').hidden = !on; $('aiwait').hidden = on; if (on) preview(); }

function way(w) { for (const b of document.querySelectorAll('#ways button')) b.setAttribute('aria-pressed', b.dataset.w === w); $('wayCopy').hidden = w !== 'copy'; $('wayKey').hidden = w !== 'key'; }
function provider(model) {
  const p = $('prov').value, m = MODELS[p]; keys[was] = $('key').value; if (p !== was) $('key').value = keys[p] || ''; was = p;
  $('model').replaceChildren(...m.list.map(([id, name]) => el('option', { value: id, textContent: name }))); $('model').value = m.list.some(x => x[0] === model) ? model : m.list[0][0];
  $('hint').textContent = m.hint; $('agreeText').textContent = `我看過要送出的文字，同意傳給 ${m.name}`; $('agree').checked = false;
}
function store() { try { if ($('keep').checked && $('key').value) localStorage.setItem(STORE, JSON.stringify({ prov: $('prov').value, model: $('model').value, key: $('key').value })); else localStorage.removeItem(STORE); } catch { /* 瀏覽器不允許保存時，只留在記憶體 */ } }

// ---- 要送出的文字 ----
const chosen = () => $('scope').value === 'one' ? [host.page()].filter(Boolean) : host.pages();
export function preview() {
  if (!host.ready()) return; const k = pack(chosen(), 8000, host.blocks), n = pack(chosen(), COPY, host.blocks).parts.length, all = k.parts.join('');
  if (all !== was1) { was1 = all; $('agree').checked = false; $('sent').textContent = all || '沒有可以送出的文字。'; }
  $('size').textContent = `共 ${k.n} 行，約 ${k.size.toLocaleString()} 字。` + (k.skip.length ? `有 ${k.skip.length} 行看起來有證號、電話、信箱或長號碼，不會送出：${k.skip.slice(0, 8).join('、')}${k.skip.length > 8 ? '等' : ''}。` : '');
  // 按鈕的數量沒變就不重畫：剛改完字直接按，按鈕才不會在按下的瞬間被換掉
  if ($('copies').childElementCount !== n) $('copies').replaceChildren(...Array.from({ length: n }, (_, i) => { const b = el('button', { type: 'button', className: 'go', textContent: n > 1 ? `複製第 ${i + 1} 份，共 ${n} 份` : '複製要修的文字' }); b.onclick = () => copy(`${RULE}\n\n以下是要校對的文字：\n\n${pack(chosen(), COPY, host.blocks).parts[i] || ''}`); return b; }));
  $('run').disabled = !!stopper || !k.n;
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); } catch { const a = el('textarea', { value: t }); a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) return host.say('瀏覽器不讓網頁複製。請打開「看看會送出的文字」自己選取複製。', 10000); }
  host.say('已複製。到 ChatGPT、Claude 或 Gemini 貼上送出，再把回答貼回這裡。', 9000);
}

// ---- 用自己的金鑰連線 ----
async function guard(fn) {
  if (stopper) return; if (!$('key').value.trim()) return host.say('請先輸入 API 金鑰。', 6000);
  const mine = stopper = new AbortController(); $('run').disabled = $('test').disabled = true; document.body.classList.add('busy');
  try { await fn(mine); } catch (e) { if (e.name === 'AbortError') host.say('已停止。', 5000); else host.say(e instanceof Oops ? e.message : '處理失敗，請再試一次。', 15000); }
  stopper = null; $('run').disabled = $('test').disabled = false; $('halt').hidden = true; document.body.classList.remove('busy');
}
async function run(mine) {
  if (!$('agree').checked) throw new Oops('請先看過要送出的文字，再勾選同意。');
  const { parts } = pack(chosen(), 8000, host.blocks), all = { list: [], lost: 0, rows: 0 }; let cut = false; store(); $('halt').hidden = false;
  for (const [i, s] of parts.entries()) {
    const t = parts.length > 1 ? `AI 正在看第 ${i + 1} 份，共 ${parts.length} 份…` : 'AI 正在看前後文…'; host.say(t); const a = await call(RULE, s, t); if (mine.signal.aborted) throw new DOMException('', 'AbortError');
    const r = read(a.text, host.pages()); if (!r.rows && !r.none) throw new Oops('AI 的回答格式不對，沒辦法對回原本的行。請再試一次，或換一個模型。');
    all.list.push(...r.list); all.lost += r.lost; cut ||= a.cut;
  }
  report(all); host.say(cut ? '完成，但回答太長被截斷，後面可能還有沒列出來的。可以改成一次只修一頁。' : '看完了，修改建議列在下面。', cut ? 0 : 6000);
}
const nap = ms => new Promise((ok, no) => { const t = setTimeout(ok, ms); stopper?.signal.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('', 'AbortError')); }); });
async function call(system, user, text) { for (let i = 0; ; i++) try { return await once(system, user); } catch (e) { if (!e.wait || i >= 2) throw e; host.say(`服務忙碌或達到每分鐘上限，${e.wait} 秒後再試…`); await nap(e.wait * 1000); host.say(text); } }
async function once(system, user) {
  const p = $('prov').value, model = $('model').value, key = $('key').value.trim(); let url, headers, body;
  if (p === 'gemini') { url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`; headers = { 'x-goog-api-key': key }; body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }; }
  else if (p === 'anthropic') { url = 'https://api.anthropic.com/v1/messages'; headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }; body = { model, max_tokens: 16000, system, messages: [{ role: 'user', content: user }] }; }
  else { url = 'https://api.openai.com/v1/chat/completions'; headers = { authorization: 'Bearer ' + key }; body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }; }
  let r; try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: stopper?.signal, referrerPolicy: 'no-referrer', credentials: 'omit' }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Oops('連不上 AI 服務。請檢查網路和金鑰，或確認公司網路沒有封鎖。'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const why = String(d.error?.message || '').replaceAll(key, '［金鑰］').slice(0, 200), daily = /per ?day|billing|credit|limit: 0\b/i.test(why);
    const e = new Oops(({ 400: '服務拒絕這個請求，請檢查金鑰', 401: '金鑰無效', 403: '金鑰沒有權限', 404: '找不到這個模型', 413: '文字太長，請一次只修一頁', 429: '額度用完或請求太頻繁' }[r.status] || 'AI 服務暫時無法使用') + `（${r.status}）。${why}`);
    if ((r.status === 429 && !daily) || r.status === 503 || r.status === 529) e.wait = Math.min(60, Math.ceil(+r.headers.get('retry-after') || +/retry in ([\d.]+)s/i.exec(why)?.[1] || 15)); throw e;
  }
  const c = d.candidates?.[0], ch = d.choices?.[0], text = p === 'gemini' ? (c?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join('') : p === 'anthropic' ? (d.content || []).filter(x => x.type === 'text').map(x => x.text).join('') : ch?.message?.content || '';
  const why = c?.finishReason || d.stop_reason || ch?.finish_reason || '';
  if (/refusal|safety|content_filter|prohibited/i.test(why) || d.promptFeedback?.blockReason) throw new Oops('AI 服務拒絕處理這段內容。可以改用另一家，或一次只修一頁。');
  if (!text) throw new Oops('AI 沒有回傳內容，請再試一次。'); return { text, cut: /length|max_?tokens/i.test(why) };
}

// ---- 修改建議 ----
const NOTE = { num: '數字、劑量或單位不一樣，不會自動改。請對照原圖，自己改。', ask: 'AI 請你核對這行的數字。', not: '「不、無、勿」這類字有增減，意思可能相反，請先對照原圖。', abc: '英文或藥名有變動，請先對照原圖。', big: '改動比較多，請先對照原圖。' };
function report({ list, lost }) {
  items = list.map(x => ({ ...x, pick: null })); last = null; $('undo').hidden = true; $('found').hidden = false;
  $('fixes').replaceChildren(...items.map(x => {
    const locked = x.flag === 'num' || x.flag === 'ask', name = `第 ${x.page} 頁第 ${x.line} 行`, go = el('button', { type: 'button', className: 'chip', textContent: '看這一行', ariaLabel: `看${name}` }); go.onclick = () => host.go(x.p, x.l);
    const text = el('p', { className: 'chg' }, ...diff(x.from, x.to).map(d => d.k ? el(d.k < 0 ? 'del' : 'ins', { textContent: d.t }) : d.t)), box = locked ? el('span', { className: 'flag', textContent: '核對' }) : x.pick = el('input', { type: 'checkbox', checked: !x.flag, ariaLabel: `套用${name}` }); box.onchange = tally;
    return x.row = el('li', {}, box, el('div', {}, el('b', { className: 'sm', textContent: name }), text, el('p', { className: x.flag ? 'er sm' : 'sm', textContent: [x.flag && NOTE[x.flag], x.why].filter(Boolean).join('　') })), go);
  }));
  $('lost').textContent = (items.length ? '' : 'AI 沒有找到需要修改的地方。還是要自己看過一遍。') + (lost ? `有 ${lost} 行對不上編號，已略過。` : ''); $('lost').hidden = !$('lost').textContent; tally(); $('found').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function tally() { const n = items.filter(x => x.pick?.checked && !x.done).length, c = items.filter(x => !x.pick).length; $('apply').textContent = n ? `套用勾選的 ${n} 處` : '套用勾選的修改'; $('apply').disabled = !n; $('apply').hidden = !items.length; $('tally').textContent = items.length ? `AI 提出 ${items.length} 處。` + (c ? `其中 ${c} 處和數字有關，只提醒你核對。` : '') : ''; }
function apply() {
  window.touched?.(); const now = items.filter(x => x.pick?.checked && !x.done); let skip = 0; last = [];
  for (const x of now) { if (x.l.text !== x.from || !x.l.on) { skip++; x.pick.checked = false; continue; } last.push({ x, runs: x.l.runs, seen: x.l.seen }); host.put(x.l, x.to); x.l.seen = true; x.done = true; x.pick.disabled = true; x.row.classList.add('done'); }
  host.fresh(); tally(); $('undo').hidden = !last.length; host.say(`已套用 ${last.length} 處。` + (skip ? `有 ${skip} 行你已經改過或取消勾選，沒有動。` : ''), 7000);
}
function undo() {
  let n = 0; for (const { x, runs, seen } of last || []) { if (x.l.text !== x.to) continue; Object.assign(x.l, { text: x.from, runs, seen }); x.done = false; x.pick.disabled = false; x.row.classList.remove('done'); n++; }
  last = null; $('undo').hidden = true; host.fresh(); tally(); host.say(`已復原 ${n} 處。`, 5000);
}
