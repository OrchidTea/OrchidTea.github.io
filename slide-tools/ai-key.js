// 選哪一家就只顯示那一家的步驟；網址帶 #claude 或 #openai 時直接打開那一家
const picks = [...document.querySelectorAll('.pick')], parts = [...document.querySelectorAll('[data-s]')];
function show(p) {
  for (const a of picks) { const on = a.dataset.p === p; a.classList.toggle('on', on); a.setAttribute('aria-current', on); }
  for (const s of parts) s.hidden = s.id !== p;
}
const named = () => { const h = location.hash.slice(1); return parts.some(s => s.id === h) ? h : ''; };
for (const a of picks) a.addEventListener('click', e => {
  e.preventDefault(); show(a.dataset.p); history.replaceState(null, '', a.hash);
  document.getElementById(a.dataset.p).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
});
addEventListener('hashchange', () => { if (named()) { show(named()); document.getElementById(named()).scrollIntoView(); } });
show(named() || 'gemini'); if (named()) document.getElementById(named()).scrollIntoView();
