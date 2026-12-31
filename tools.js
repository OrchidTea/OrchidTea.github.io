/* 要新增工具，在適合的分類裡照同樣格式多加一段就好。圖片用 image，沒有圖片時用 icon（40×40 的線條圖）。links 的第一個連結是主要按鈕，download 是下載後的檔名，copy 是按下去會複製的文字。 */
const GROUPS = [
  {
    title: '辦公室工具區',
    tools: [
      {
        name: 'PDF 工具書',
        image: 'assets/logo.webp',
        text: '合併、拆分、壓縮、轉檔、編輯、簽名、馬賽克和加密，共 26 種 PDF 工具。',
        note: '檔案不存在網路空間，只存在自己的電腦裡。身分證、成績單等含有個資的文件，建議下載單機版，拔掉網路線也能使用。',
        links: [
          { text: '開啟工具', href: 'pdf-tools/' },
          { text: '下載單機版（約 17 MB）', href: 'pdf-tools/pdf-toolbox-offline.html', download: 'PDF工具書_單機版.html' }
        ]
      },
      {
        name: 'PDF AI 助手',
        icon: 'M10 8h14l6 6v18H10zM15 19h10M15 24h7M31 5v6M28 8h6',
        text: '摘要、翻譯長文件，也能自己下指示。',
        note: '需要網路和自己的 API 金鑰，文件的文字會送到你選的 AI 服務。含有個資的文件請不要使用。',
        links: [
          { text: '開啟工具', href: 'pdf-tools/ai.html' },
          { text: '下載網頁檔', href: 'pdf-tools/pdf-ai-offline.html', download: 'PDF工具書_AI助手_需要網路.html' }
        ]
      },
      {
        name: '圖片工具書',
        image: 'assets/image-tools.svg',
        text: 'HEIC、GIF 等圖片可以轉成 JPG。壓縮圖片可以一次多張，也能指定檔案大小。編輯器有裁切、旋轉、調整尺寸、文字、箭頭、馬賽克和塗黑。',
        note: '檔案不存在網路空間，只存在自己的電腦裡。不用安裝，較舊的 Chrome 和 Edge 也能使用。',
        links: [
          { text: '開啟工具', href: 'image-tools/' },
          { text: '下載單機版（約 2.5 MB）', href: 'image-tools/image-toolbox-offline.html', download: '圖片工具書_單機版.html' }
        ]
      },
      {
        name: '簡報轉可編輯',
        image: 'slide-tools/icon.svg',
        text: '把 NotebookLM 匯出的圖片簡報變成可以改字的 PowerPoint，並去掉右下角看得見的標記。',
        note: '檔案不會上傳。第一次使用要下載約 46 MB。數字、劑量和標點請核對過再用。',
        links: [
          { text: '開啟工具', href: 'slide-tools/' }
        ]
      },
      {
        name: '去個資工具書',
        image: 'assets/deid.svg',
        text: '把 Excel、csv、txt、Word 裡的姓名、身分證、病歷號等個資換成代號或假資料，之後可以還原。',
        note: '檔案不會上傳。對照表不可外傳；姓名可能漏抓，存檔後請自己看過。',
        links: [
          { text: '開啟工具', href: 'deid-tools/' },
          { text: '下載單機版（約 0.6 MB）', href: 'deid-tools/deid-toolbox-offline.html', download: '去個資工具書_單機版.html' }
        ]
      },
      {
        name: 'QR code 產生器',
        image: 'qr-tools/icon.svg',
        text: '把網址或文字做成 QR code，可以加 logo、換顏色，也能選圖片大小和 PNG、JPG、WebP、SVG 格式。',
        note: '內容和 logo 不會上傳。做好會自動試讀一次，掃不到會提醒你調整。',
        links: [
          { text: '開啟工具', href: 'qr-tools/' },
          { text: '下載單機版（約 0.4 MB）', href: 'qr-tools/qr-code-offline.html', download: 'QR_code產生器_單機版.html' }
        ]
      }
    ]
  },
  {
    title: 'ST工具區',
    lead: '酒館帳本和自訂模型管理要裝進 SillyTavern 才能用。在酒館的「擴充」面板按 Install Extension，貼上安裝網址，再重新整理頁面。',
    tools: [
      {
        name: '酒館角色卡工具書',
        image: 'assets/working.webp',
        text: '把簡體的 SillyTavern 角色卡和 Preset 轉成台灣繁體中文，世界書、開場白和正則畫面會一起轉換。',
        note: '轉換在自己的瀏覽器裡完成。只有自行設定並使用 AI 校正時，卡片文字才會送到所選的 AI 服務。',
        links: [
          { text: '開啟工具', href: 'https://orchidtea.github.io/st-card-zhtw/' },
          { text: '使用說明', href: 'https://github.com/OrchidTea/st-card-zhtw' }
        ]
      },
      {
        name: '酒館帳本',
        icon: 'M10 8h20v24H10zM15 8v24M19 26v-5M23 26v-9M27 26v-7',
        text: '記錄每次生成用的模型、token 和花費，可以看每日、每週、每月支出，也能匯出 Excel。',
        note: '支援 OpenRouter，這個版本另外加上 Claude 的花費記錄。修改自 ha810505ha 的 Tavern Ledger。',
        links: [
          { text: '複製安裝網址', copy: 'https://github.com/OrchidTea/tavern-ledger' },
          { text: '安裝說明', href: 'https://github.com/OrchidTea/tavern-ledger/blob/main/FORK.zh-TW.md' }
        ]
      },
      {
        name: '自訂模型管理',
        icon: 'M8 11h24M8 20h14M8 29h14M29 19v12M23 25h12',
        text: '酒館選單還沒收錄的新模型，輸入模型名稱就能加進下拉選單。',
        note: '支援 Vertex AI、Google AI Studio、Claude、OpenAI 和 Mistral。修改自 Minijinai75 的 st-vertex-extra-models。',
        links: [
          { text: '複製安裝網址', copy: 'https://github.com/OrchidTea/st-custom-model-manager' },
          { text: '安裝說明', href: 'https://github.com/OrchidTea/st-custom-model-manager' }
        ]
      }
    ]
  }
];
const make = (tag, props, ...kids) => { const x = Object.assign(document.createElement(tag), props); x.append(...kids); return x; };
const link = l => {
  if (!l.copy) return make('a', { textContent: l.text, href: l.href, ...(l.download ? { download: l.download } : {}) });
  const b = make('button', { type: 'button', textContent: l.text });
  b.onclick = async () => { try { await navigator.clipboard.writeText(l.copy); b.textContent = '已複製'; setTimeout(() => b.textContent = l.text, 2000); } catch { prompt('請複製這個安裝網址', l.copy); } };
  return b;
};
const picture = t => {
  if (t.image) return make('img', { src: t.image, alt: '' });
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 40 40'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', t.icon); s.append(p); return s;
};
const card = t => make('article', {}, picture(t), make('div', {}, make('h3', { textContent: t.name }), make('p', { textContent: t.text }), make('p', { className: 'note', textContent: t.note }), make('div', { className: 'go' }, ...t.links.map(link))));
document.getElementById('tools').append(...GROUPS.map(g => make('section', {}, make('h2', { textContent: g.title }), ...(g.lead ? [make('p', { className: 'lead', textContent: g.lead })] : []), make('div', { className: g.tools.length > 1 ? 'two' : 'solo' }, ...g.tools.map(card)))));
