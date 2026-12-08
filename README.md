# Routebook

**把每天要去哪、下一站怎麼走、到了看什麼，放進同一本旅行手冊。**

Routebook 是一款以手機使用為主的繁體中文開源旅行規劃 App。出發前可以安排每天的景點和停留時間，旅途中打開當天的時間軸，就能查看下一站的路線、景點介紹和現場提醒。

- **每日行程與路線** — 新增、編輯或重排停靠點，查看每一段交通，並開啟 Google Maps 導航。
- **景點指南與附近探索** — 在景點頁查看遊覽重點與順路建議，也能用目前位置或行程中的景點搜尋附近店家。附近搜尋需設定 Google Places。
- **離線查看與旅伴共用** — 下載行程後可離線查看，並在手機上勾選旅行清單。設定同步服務後，兩位旅人可共用行程和清單。

內建六天的虛構東京行程，可換成自己的目的地。

## 開始使用

安裝 Node.js 22.18 或更新版本，在專案根目錄執行：

```sh
npm run dev
```

開啟 http://127.0.0.1:4173 。本機模式可直接查看、編輯行程與勾選清單，資料儲存在目前瀏覽器。此模式使用 Node.js 內建模組，無須金鑰或安裝套件。地圖連結會開啟 Google Maps。

## 驗證

```sh
npm ci
npm test
npm run test:runtime
npm run build
```

執行期測試會建立暫時的 Miniflare Worker 與 D1，測試兩個帳號、登入、同步、衝突和限流。建置預設讀取範例設定，產出位於已忽略的 `.cloudflare/`。

## 自訂及部署

- 在 `app/data/itinerary.js` 修改每日行程、集合點與清單，並在 `app/data/guide-catalog.js` 綁定景點指南。編輯流程與資料相容規則見 [AGENTS.md](AGENTS.md)。
- 多裝置同步需要自己的 Cloudflare Worker 與 D1。將 `cloudflare.example.ts` 複製為 `cloudflare.config.ts`，填入自己的帳戶 ID、D1 ID 與 Worker 名稱。依序在自己的 D1 執行 `backend/migrations/0001_initial.sql` 至 `0003_places_usage.sql`。
- 設定 Worker 的 `SETUP_KEY` secret。附近搜尋、地點解析和照片需要已啟用 Google Places API 的 `GOOGLE_PLACES_API_KEY`。只使用同步功能時，可從自己的部署設定移除 Google secret 宣告。
- 登入自己的 Cloudflare CLI 後，執行 `npm run deploy:check` 檢查產物，再以 `npx cf deploy --prebuilt` 部署。第一次以 HTTPS 對自己的 Worker 發送 `POST /api/setup`，在 `X-Setup-Key` 標頭傳入初始化密鑰。JSON 內的 `users` 陣列須包含兩組 `name` 和各自不同的 4–8 位數字字串 `pin`。初始化後可撤除初始化密鑰。
- 同步會將行程修改與清單送到自己的 D1。執行附近搜尋或地點查詢時，相關座標或地點名稱會傳給 Google Places。行程和待同步修改也會留在瀏覽器供離線使用。共用裝置若要移除這些資料，請先同步未上傳的修改，再登出並清除該網站的瀏覽器資料。公開 fork 請保留虛構資料。

## 授權

[MIT](LICENSE)
