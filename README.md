# Routebook

每日行程、景點路線與旅行指南。Routebook 是繁體中文的旅行規劃 PWA，可用於任何目的地。內建六天的虛構東京行程，示範景點導航、調整停靠順序、旅行清單、離線閱讀和兩位旅人的同步編輯。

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
- 同步會將行程修改與清單送到自己的 D1。使用附近搜尋時，相關座標或地點查詢會傳給 Google Places。公開 fork 請保留虛構資料，真實行程可在 App 內編輯。

## 授權

[MIT](LICENSE)
