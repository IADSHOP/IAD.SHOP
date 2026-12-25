# IAD SHOP 2.0：本輪交付與營運切換紀錄

## Lookbook 手感與營運驗收

- 商品主圖的上下與左右手勢、照片按鈕及左側滑塊每次只移動一格。商品與照片各用 300 ms 吸附轉場。滾輪及觸控板的連續事件在 280 ms 安靜間隔前視為同一次操作，連續事件跨商品切換也不重複觸發。商品牆、資訊面板仍正常捲動。
- 新版滿 NT$299 免運，未滿仍為超商 NT$70 或宅配 NT$150。前後端共用設定，驗證 298／299／300 兩種配送、後端訂單及通知。正式切換時，切換設定保留舊 GitHub 來源搭配指定的舊 catalog 版本使用原 NT$999 門檻。已成立訂單維持原金額。
- 福袋上架沿用商品來源資料夾及 `product.json`。設定 `kind: "lucky-bag"`、店家核准的 `status: "approved"`、`pieceCount`、商品說明、圖檔及明確的色碼與尺寸庫存後，建置才允許購買並自動列入 YEAR-END SALE。規格初始庫存沿用現有目錄；每筆訂單保留、取消釋回及超賣防護由訂單庫執行。目前 NT$599 福袋預告尚未核准，不會成為可買商品。
- MY IAD 的已連結訂單可開啟既有付款與訂單狀態頁。伺服器先驗證登入與訂單歸屬，再發出既有格式的限時私人存取識別。驗證信、MY IAD 與評價功能已做隔離驗證。正式 Gmail Relay 的驗證信版本與實信驗證仍待啟用，正式銷售可獨立進行。
- 新正式站與收單 Worker 設定已通過部署乾跑。舊 GitHub 轉址產物已備妥，驗收站以瀏覽器模擬保留原分類、商品、UTM 與私人訂單片段。正式切換前要用店家持有的一筆既有正式訂單原始私人連結，唯讀確認能連回原始資料庫；隔離訂單驗證不能取代此檢查。
- 已重新唯讀匯出正式資料庫並檢查完整性。新程式在私人副本升級及還原測試通過，含 3 筆原訂單及流水號 90。備份存於被 Git 忽略的本機備份區。切換如需回復，先回復 Cloudflare 程式和前端版本並保持同一訂單庫；若已發布搬遷頁，以原版靜態產物回復 GitHub Pages。舊資料庫備份只做災難復原，不能直接覆蓋切換後新增的訂單。

以下為前兩階段紀錄，運費及功能以本節為準。

## 第二階段驗收

- 商品頁、商品牆、活動頁的頂部保留首頁、ALL 或 SALE、MENU、BAG。ORDER TRACKING 在 MENU 內。商品牆名稱完整換行，桌面與手機沿用原瀏覽方式。
- YEAR-END SALE 有活動首屏與商品牆。選品規則為已有正式折扣且可購買，現有七款符合，沿用原售價、規格及庫存。599 元福袋只顯示預告，未進貨架、購物袋或正式訂單目錄。
- Email 免密碼登入、MY IAD、顧客歷史、消費統計、每筆已完成購買一次的評價及後台審核已完成程式與隔離測試。既有訂單以已驗證 Email 加原始私人訂單憑證連結。已登入的新訂單使用相同 Email 時可直接連結。手機查詢產生的短期憑證只能恢復單筆付款。
- 驗證碼八位、十分鐘有效、單次使用、每次最多五次錯誤。寄信設 IP、收件地址、冷卻與全站上限。Gmail Relay 使用固定信件模板、每日最多 20 封驗證信，保留至少 30 名收件人額度給店家通知。Cloudflare 與 Apps Script 都要顯式啟用，並先完成店家信箱實寄。未啟用時仍可用原訂單查詢和結帳。
- 已重新匯出正式 SQLite，完整性、離線升級及還原均通過，保留 3 筆訂單與流水號 90。正式備份只含原始憑證雜湊。舊私人付款連結以隔離訂單執行從轉址到付款回報的瀏覽器測試。既有正式訂單的原始連結需由店家或持有人提供，才能做正式唯讀通路驗證。
- 通過五種螢幕寬度（320、360、390、768、1440 px），以及舊首頁／SUMMER／WINTER／商品牆／活動 UTM 轉址演練和三種付款回報。沒有真實扣款或 LINE Pay App 操作。正式收單 Worker、既有 GitHub Pages 和寄信 Relay 仍使用目前版本。

第二階段切換設定由 `server/wrangler.cutover.toml`、`server/wrangler.storefront.toml` 和 `node scripts/stage-site.mjs --storefront` 產生。舊站及新站的商品價格、規格與庫存規則一致，所以切換期間可用舊站原有版本繼續結帳，後端仍逐筆核對金額。GitHub Pages 搬遷改為從 main 手動執行，待新正式站接回原庫並驗證再啟動。

以下保留第一階段紀錄，功能狀態以本節為準。

## 驗收入口

- Cloudflare 測試站：https://iad-shop-v2-preview.iad-shop.workers.dev/
- STÜSSY：https://iad-shop-v2-preview.iad-shop.workers.dev/collections/stussy/
- YEAR-END SALE：https://iad-shop-v2-preview.iad-shop.workers.dev/collections/year-end-sale/
- 測試後台：https://iad-shop-v2-preview.iad-shop.workers.dev/admin
- 本機密鑰複製入口：http://127.0.0.1:4173/__preview/v2-access （需本機 `node scripts/server.mjs` 啟動）

測試站顯示 TEST，使用全新隔離資料庫，不會保留正式庫存、使用正式流水號、寄信或收款。不要填真實個資。正式 GitHub Pages 及 iad-shop-orders Worker 未切換。

## 實際架構與已完成項目

沿用原生 HTML/CSS/JavaScript、商品 catalog 建置器、BAG、兩步 Checkout、手勢與資訊面板。GitHub 保留版本控制。新站使用 Cloudflare Workers Static Assets 免費可用架構、同源 Worker API 與 SQLite Durable Object。正式端維持原 Worker、原 SQLite namespace、原 Gmail Relay 與六小時排程。

分類定義、品牌比對、商品手動歸屬及福袋草稿集中於 collection-config.js。網址為 /collections/stussy/、iad-originals/、selected-goods/、year-end-sale/、all/，均可直連而不經首頁影片。首頁保留兩部影片，EXPLORE 後先 STÜSSY。MENU 只在主動點擊時開啟。沒有實際商品的分類明確顯示準備中，不編造商品。

599 元福袋僅為不可購買模板，內容、件數、尺寸、圖片、庫存待店家確認。已建立 kind、實際尺寸庫存及 preferenceOptions 結構，可透過原 product.json 匯入流程使用；色系與版型僅偏好，不能取代實際尺寸。偏好會進入購物袋、訂單、Email 及後台。尚未確認的模板不加入正式可購買 catalog。

每筆未驗證訂單建立獨立的顧客記錄；不以相同手機或未驗證 Email 自動合併。付款完成後更新可辨識的消費統計，未付款不計。保留 identityVerified、verified_identities、customer_orders 作未來安全身分整合基礎。目前回購統計結構已備妥，但未啟用跨訂單驗證合併，不能將未去重紀錄宣稱為真實獨立顧客數。

新增最小必要第一方 UTM source/medium/campaign/content/term、入口路徑與分類，只用 sessionStorage 保存當次導流，再隨訂單送後端。沒有廣告像素或第三方追蹤。不保存原始 URL query、訂單 token 或完整 referrer。後台依建立／實際確認付款計算活動訂單數及營收；沒有廣告費資料，因此不虛構成交成本。

新增個資告知、預設不勾選的行銷同意、可用單筆私人憑證停止通知、同意紀錄及未成交資料 180 天去識別化。此期限為系統預設營運政策，可在 privacy-config.js 調整；未聲稱為法律規定的固定期限。已付款、有付款回報、退款或爭議相關紀錄不走未成交自動清理。取消訂單仍保留編號及交易摘要。

私人中文後台新增顧客紀錄、導流成效及完整私有 JSON 備份匯出。密鑰不在公開程式中。已做新本機 SQLite 的備份還原演練；restore-local-backup.mjs 僅允許在被忽略的 .tools 新建檔案，不覆寫既有資料，不連遠端還原。

## 尚未開放

MY IAD 的 Email 驗證登入、經驗證的跨訂單顧客合併及真正評價提交未完成上線。MY IAD、REVIEWS 入口明確顯示準備中，不公開歷史個資、不生成假評價。

現有 GmailRelay.gs 僅允許店家收件地址及訂單通知鍵，無法寄 OTP 給顧客。後續需要擴充並重新部署既有 Relay、加入寄信日額保留與限流，再開發並驗證一次性登入流程。新寄件用途未授權完成前保持關閉，不必買網域或使用付費 Email 服務。

## 免費容量與限制（已查官方文件）

本輪測試產物約 22.3 MiB、86 個檔案，最大單檔約 1.90 MiB，保留原網頁版影片畫質。

- Static Assets：免費方案每版本 20,000 檔、每檔 25 MiB；靜態請求免費且不計算一般動態 Worker 請求。
- 動態 Worker 免費日額 100,000 次，CPU 10 ms／請求；與同帳戶其他 Worker 共用免費額度。
- SQLite Durable Objects 免費：每日 100,000 請求、5,000,000 列讀取、100,000 列寫入、總儲存 5 GB；超額會失敗。不是無限容量或保證 SLA。
- 個人 Gmail Apps Script：每日收件人配額一般為 100；未啟用會員信前仍保留店家通知機制。
- Static Assets 原生不處理 Range；已為首頁 MP4 加入 Worker byte-range 支援，供 Safari 等播放器使用。這些動態影片請求計入 Worker 額度。
- 庫存輪詢與目前 JSON 訂單掃描在訂單量增加時會放大讀取量，需要持續觀察；未宣稱已做壓力測試或可承受任意廣告流量。

沒有變更訂閱、購買網域或新增付費服務。既有 OAuth 沒有帳務讀取權限（Subscriptions API 回覆 403），因此未能獨立核對帳戶即時帳單及剩餘額度，不能把官方上限當成此帳戶當前剩餘量。

官方參考：

- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.google.com/apps-script/guides/services/quotas

## 舊 QR／網址過渡

新站可處理 #summer、#winter、#all 歷史連結、已知舊商品 id／商品牆，以及 #order=...&token=... 私人付款連結；不存在的舊商品安全回到 ALL 第一件，不虛構對應。測試站隔離資料庫不含正式訂單，既有正式私人付款連結只能驗證路由及識別保留；正式端到端讀取需在驗收後接回原資料庫時驗證。

scripts/build-transition.mjs 只產生獨立 _transition/index.html 及 404.html，尚未發布。產物保留 UTM、hash、私人付款識別及允許的分類路徑，只導向指定 Cloudflare 網域，沒有任意外部轉址參數。已測試首頁、分類、舊季節與私人付款連結。無 JavaScript 提供可點擊備用連結，不能保證自動跳轉。

GitHub Pages 明定不作電商主機。舊 QR 的 GitHub 位址由 GitHub 平台控制；簡單搬遷頁是否可長期維持無永久保證，也不能由我們提供真正 HTTP 301。正式切換後僅保留最小搬遷頁，並更新所有可修改的 IG、廣告及新包裹 QR；如需長期保留，應向 GitHub 支援確認可接受用途。

https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features

## 備份、測試與部署狀態

修改前 tag：backup/pre-v2-20261225。開發分支：codex/iad-shop-v2-20261225。私人 .tools 備份包含 Git bundle、原核心程式、現有訂單／庫存快照、Cloudflare 官方冷儲存 SQLite＋WAL＋BOOKMARK。匯出沒有 INCOMPLETE 標記，SQLite quick_check 通過。冷儲存可能落後最新寫入，因此切換前仍需再取最新快照／bookmark。

在私人副本執行舊資料升級：3 筆 orders 原列內容保持不變、流水號維持 90。又將完整 JSON 還原至全新本機 SQLite，3 筆訂單及流水號 90 一致。沒有對正式資料執行遷移、還原或清除。

程式測試涵蓋既有付款／庫存、分類、模板防誤售、來源資料清理、CRM 不誤合併、消費統計、通知同意與撤回、保留期限、私人權限、完整備份及影片 Range。Chrome 手機 390、窄螢幕 320、桌面 1440 測試：首頁影片、分類直連、MENU、舊網址、BAG 合併、兩步 Checkout、期限恢復、付款回報、私人後台、CRM／導流。所有送單為隔離 TEST，完成後取消並釋回測試保留。

未執行真實扣款、實機 Safari／iPhone LINE Pay App 或廣告流量壓力測試；測試站不寄真實通知信。原正式 Gmail 通知寄信架構未替換。

## 驗收後切換次序（現在未執行）

1. 再備份正式 DB 與部署版本，核對最新 catalog、bank、來源資料、隱私政策及免費額度。
2. 更新原 iad-shop-orders Worker，沿用相同 Orders namespace／名稱與 Secret，加入新正式來源 CORS／STOREFRONT_URL，先完成相容資料表升級與唯讀驗證。
3. 使用 wrangler.storefront.toml 建立正式 Cloudflare 靜態站；Service Binding 仍呼叫原 iad-shop-orders，不複製／重建正式 DB。不把預覽 TEST 資料或 ADMIN_TOKEN 複製到正式 DB。
4. 驗證分類、舊私人連結、付款、庫存及管理登入後，才發布指向正式 Cloudflare 網址的 GitHub 搬遷頁。不能把指向 preview 的測試轉址產物直接當正式版上傳。
5. 保留可回復 Worker 版本與前端產物。若新站故障，優先回復前端／Worker 程式；未經明確確認不可回復整份舊 DB 覆蓋後來新訂單。

下一階段：補齊福袋內容及尺寸庫存；安全 Email 一次性登入與驗證合併；MY IAD；每筆已完成訂單限一次的真實購買評價與合理內容管理；評估訪問量後優化庫存聚合與輪詢。
