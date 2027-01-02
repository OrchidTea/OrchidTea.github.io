# OrchidTea 工具書

個人小工具的入口網頁：https://orchidtea.github.io/

- `tools.js`：工具清單，要新增工具就改這個檔案。
- `switcher.js`：首頁的兩個 banner、切換工具的浮動視窗、工具頁的橫幅（點右邊人物回首頁），以及往下捲時浮在左上角的工具圖示和右下角的回首頁徽章、「切換工具」按鈕。工具頁有內容還沒存檔就要離開時，也由它跳出提示；工具用按鈕或拖曳改內容時要呼叫 `touched()`，新工具要在 `guard` 裡加上判斷。改了它或 `tools.js`，每一頁載入處 `?v=` 後面的版本碼都要跟著換。單機版不載入。
- `index.html`：首頁。最下面的「私人區」連到只有我能開的 Claude 頁面，這裡不放那一頁的內容。
- `pdf-tools/`：PDF 工具書。檔案只在使用者自己的瀏覽器裡處理，不會上傳。
- `pdf-tools/pdf-toolbox-offline.html`：單機版，下載後用 Edge 或 Chrome 開啟，不需要網路。
- `media-tools/`：影音轉檔工具，影片轉成 MP4、音樂轉成 MP3 並壓縮。檔案不會上傳。用到的開放原始碼元件寫在 `media-tools/LICENSES.txt`。
- `slide-tools/`：簡報轉可編輯，把 NotebookLM 匯出的圖片簡報變成可以編輯的 PowerPoint。檔案不會上傳。使用者可以自己選擇用 AI 修字，這時文字才會送到選定的 AI 服務，金鑰由使用者自己輸入，網站不保管。
- `roster-tools/`：名冊比對工具，把施打、簽到這類紀錄接回全院名單，也列出誰還沒有。檔案不會上傳。`roster-toolbox-offline.html` 是單機版。
- `deid-tools/`：去個資工具書，把檔案裡的個資換成代號或假資料，之後可以還原。檔案不會上傳。
- `qr-tools/`：QR code 產生器，可以加 logo、選大小和格式。內容不會上傳。
- `url-tools/`：短網址解析器，把短網址還原成長網址。網址會送到查詢程式（Cloudflare）；輸入同仁通行碼後才能掃描風險和預覽畫面，這兩項會送給 Google。通行碼和金鑰都不放在這個儲存庫。

使用的開放原始碼元件列在各工具資料夾的 `LICENSES.txt`。網頁都有 `noindex` 標記，不讓搜尋引擎收錄；新增網頁時也要加。

這個儲存庫只放工具，請不要放入任何個人文件。
