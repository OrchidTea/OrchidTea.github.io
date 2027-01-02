/* 畫面在 switcher.js。要新增工具，在適合的分類裡照同樣格式多加一段就好。圖片用 image，沒有圖片時用 icon（40×40 的線條圖）。tip 是首頁圖示下面的短說明，可以不寫。links 的第一個連結是主要按鈕，分類寫了 direct: true，首頁按工具就直接打開它，不先跳選單；download 是下載後的檔名，copy 是按下去會複製的文字。 */
const GROUPS = [
  {
    title: '辦公室工具區',
    direct: true,
    art: 'assets/office.webp',
    hint: '處理 PDF、圖片、影音、簡報和個資，上班常用的都在這裡。',
    tools: [
      {
        name: 'PDF 工具書',
        image: 'assets/i-pdf.webp',
        tip: '合併、轉檔等 26 種功能',
        text: '合併、拆分、壓縮、轉檔、編輯、簽名、馬賽克和加密，共 26 種 PDF 工具。',
        note: '檔案不存在網路空間，只存在自己的電腦裡。身分證、成績單等含有個資的文件，建議下載單機版，拔掉網路線也能使用。',
        links: [
          { text: '開啟工具', href: 'pdf-tools/' },
          { text: '下載單機版（約 17 MB）', href: 'pdf-tools/pdf-toolbox-offline.html', download: 'PDF工具書_單機版.html' }
        ]
      },
      {
        name: '圖片工具書',
        image: 'assets/i-photo.webp',
        tip: '長截圖、轉檔和編輯',
        text: 'HEIC、GIF 等圖片可以轉成 JPG。壓縮圖片可以一次多張，也能指定檔案大小。長截圖可以先框選範圍，再一邊往下捲、一邊接成一張。編輯器有裁切、旋轉、調整尺寸、文字、箭頭、馬賽克和塗黑。',
        note: '檔案不存在網路空間，只存在自己的電腦裡。不用安裝，較舊的 Chrome 和 Edge 也能使用。',
        links: [
          { text: '開啟工具', href: 'image-tools/' },
          { text: '下載單機版（約 2.5 MB）', href: 'image-tools/image-toolbox-offline.html', download: '圖片工具書_單機版.html' }
        ]
      },
      {
        name: '影音轉檔工具',
        image: 'assets/i-media.webp',
        tip: '轉成 MP4、MP3 並壓縮',
        text: 'MKV、MOV、AVI、WMV 等影片可以轉成 MP4，WAV、FLAC、M4A 等音樂可以轉成 MP3，順便把檔案變小，不用另外裝解碼器就能播放。',
        note: '檔案不會上傳。比較少見的格式第一次要下載約 12 MB 的備援核心，轉檔也會比較慢。',
        links: [
          { text: '開啟工具', href: 'media-tools/' }
        ]
      },
      {
        name: '簡報轉可編輯',
        image: 'assets/i-slide.webp',
        tip: '圖片簡報變成可改字',
        text: '把 NotebookLM 匯出的圖片簡報變成可以改字的 PowerPoint，並去掉右下角看得見的標記。',
        note: '檔案不會上傳，只有你用 AI 修字時，文字才會送到你選的 AI。第一次使用要下載約 46 MB。數字、劑量和標點請核對過再用。',
        links: [
          { text: '開啟工具', href: 'slide-tools/' }
        ]
      },
      {
        name: '名冊比對工具',
        image: 'assets/i-roster.webp',
        tip: '把施打、簽到紀錄對回全院名單',
        text: '用身分證字號或員工編號，把疫苗、施打日期、簽到時間這些紀錄接回全院名單，也會列出誰還沒有。可以一次放好幾份，流感和新冠會分開顯示。',
        note: '檔案不會上傳。單機版下載後，沒有網路也能用。',
        links: [
          { text: '開啟工具', href: 'roster-tools/' },
          { text: '下載單機版（約 0.3 MB）', href: 'roster-tools/roster-toolbox-offline.html', download: '名冊比對工具_單機版.html' }
        ]
      },
      {
        name: '去個資工具書',
        image: 'assets/i-idcard.webp',
        tip: '個資換成代號，可還原',
        text: '把 Excel、csv、txt、Word 裡的姓名、身分證、病歷號等個資換成代號或假資料，之後可以還原。',
        note: '檔案不會上傳。對照表不可外傳；姓名可能漏抓，存檔後請自己看過。',
        links: [
          { text: '開啟工具', href: 'deid-tools/' },
          { text: '下載單機版（約 0.6 MB）', href: 'deid-tools/deid-toolbox-offline.html', download: '去個資工具書_單機版.html' }
        ]
      },
      {
        name: 'QR code 產生器',
        image: 'assets/i-qr.webp',
        tip: '可以加 logo、換顏色',
        text: '把網址或文字做成 QR code，可以加 logo、換顏色，也能選圖片大小和 PNG、JPG、WebP、SVG 格式。',
        note: '內容和 logo 不會上傳。做好會自動試讀一次，掃不到會提醒你調整。',
        links: [
          { text: '開啟工具', href: 'qr-tools/' },
          { text: '下載單機版（約 0.4 MB）', href: 'qr-tools/qr-code-offline.html', download: 'QR_code產生器_單機版.html' }
        ]
      },
      {
        name: '短網址解析器',
        image: 'assets/i-link.webp',
        tip: '看短網址通到哪裡',
        text: '把短網址還原成原本的長網址，先看它通到哪個網站，再決定要不要開。輸入同仁通行碼後，還能掃描有沒有惡意程式或釣魚的紀錄、預覽網站畫面。',
        note: '網址會送到查詢程式（Cloudflare），掃描和看畫面時也會送給 Google，請不要貼含有個資或密碼的連結。沒查到風險不代表安全。',
        links: [
          { text: '開啟工具', href: 'url-tools/' }
        ]
      }
    ]
  },
  {
    title: 'ST工具區',
    art: 'assets/tavern.webp',
    hint: '整理角色卡、記帳、管理模型，給 SillyTavern 用的工具。',
    lead: '酒館帳本和自訂模型管理要裝進 SillyTavern 才能用。在酒館的「擴充」面板按 Install Extension，貼上安裝網址，再重新整理頁面。',
    tools: [
      {
        name: '酒館角色卡工具書',
        image: 'assets/i-card.webp',
        tip: '簡體卡片轉台灣繁體',
        text: '把簡體的 SillyTavern 角色卡和 Preset 轉成台灣繁體中文，世界書、開場白和正則畫面會一起轉換。',
        note: '轉換在自己的瀏覽器裡完成。只有自行設定並使用 AI 校正時，卡片文字才會送到所選的 AI 服務。',
        links: [
          { text: '開啟工具', href: 'https://orchidtea.github.io/st-card-zhtw/' },
          { text: '使用說明', href: 'https://github.com/OrchidTea/st-card-zhtw' }
        ]
      },
      {
        name: '酒館帳本',
        image: 'assets/i-ledger.webp',
        tip: '記錄每次生成的花費',
        text: '記錄每次生成用的模型、token 和花費，可以看每日、每週、每月支出，也能匯出 Excel。',
        note: '支援 OpenRouter，這個版本另外加上 Claude 的花費記錄。修改自 ha810505ha 的 Tavern Ledger。',
        links: [
          { text: '複製安裝網址', copy: 'https://github.com/OrchidTea/tavern-ledger' },
          { text: '安裝說明', href: 'https://github.com/OrchidTea/tavern-ledger/blob/main/FORK.zh-TW.md' }
        ]
      },
      {
        name: '自訂模型管理',
        image: 'assets/i-tune.webp',
        tip: '把新模型加進選單',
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
