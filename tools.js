/* 要新增工具，照同樣格式多加一段就好。links 的第一個連結會是主要按鈕，download 是下載後的檔名。 */
const TOOLS = [
  {
    name: 'PDF 工具書',
    image: 'assets/logo.webp',
    text: '合併、拆分、壓縮、轉檔、編輯、簽名、加密和塗黑，共 26 種 PDF 工具。',
    note: '檔案不存在網路空間，只存在自己的電腦裡。身分證、成績單等含有個資的文件，建議下載單機版，拔掉網路線也能使用。AI 摘要和翻譯是分開的頁面，需要自己的 API 金鑰。',
    links: [
      { text: '開啟工具', href: 'pdf-tools/' },
      { text: '下載單機版（約 17 MB）', href: 'pdf-tools/pdf-toolbox-offline.html', download: 'PDF工具書_單機版.html' },
      { text: '開啟 AI 助手', href: 'pdf-tools/ai.html' },
      { text: '下載 AI 助手', href: 'pdf-tools/pdf-ai-offline.html', download: 'PDF工具書_AI助手_需要網路.html' }
    ]
  },
  {
    name: '酒館角色卡工具書',
    image: 'assets/working.webp',
    text: '把簡體的 SillyTavern 角色卡和 Preset 轉成台灣繁體中文，世界書、開場白和正則畫面會一起轉換。',
    note: '轉換在自己的瀏覽器裡完成。只有自行設定並使用 AI 校正時，卡片文字才會送到所選的 AI 服務。',
    links: [{ text: '開啟工具', href: 'https://orchidtea.github.io/st-card-zhtw/' }]
  }
];
const make = (tag, props, ...kids) => { const x = Object.assign(document.createElement(tag), props); x.append(...kids); return x; };
document.getElementById('tools').append(...TOOLS.map(t => make('article', {}, make('img', { src: t.image, alt: '' }), make('div', {}, make('h2', { textContent: t.name }), make('p', { textContent: t.text }), make('p', { className: 'note', textContent: t.note }), make('div', { className: 'go' }, ...t.links.map(l => make('a', { textContent: l.text, href: l.href, ...(l.download ? { download: l.download } : {}) })))))));
