# IAD SHOP 訂單操作

正式網站：https://iadshop.github.io/IAD.SHOP/
私人管理：https://iad-shop-orders.iad-shop.workers.dev/admin

## 店家登入

使用既有 Worker ADMIN_TOKEN 作為管理密碼，並非 Gmail 密碼。密碼只存於私人環境，不放進網站或 Git。登入 Cookie 為 Secure、HttpOnly、SameSite，8 小時到期；錯誤登入有次數限制。公用電腦使用完請登出。

後台提供訂單搜尋、六種狀態篩選、配送及付款回報、確認收款、物流單號、完成、取消、備註及退款紀錄。先到銀行或 LINE Pay 核對實際款項，再確認付款。管理操作不執行真實扣款或退款。

## 買家流程

1. CHECKOUT：所有商品、聯絡資料、配送、付款方式、備註及金額在同一頁。Email 選填。確認後才建單、保留庫存。
2. PAYMENT：同頁顯示訂單編號、截圖提醒、固定六小時倒數、付款資訊、可展開明細及付款回報。三種付款均人工核對，回報不等於收款。

立即購買選規格及數量後，合併原 BAG 進入結帳。加入 BAG 不占庫存、不開始倒數。
重新整理或返回付款 App 後可恢復原單。清除瀏覽資料或換裝置可使用 ORDER 輸入訂單編號＋訂購人手機找回。查詢有次數限制，不公開完整電話、Email、地址；成功後取得限該單、24 小時有效的付款存取識別。

## 六小時與庫存

後端保存固定截止時間，由 Durable Object Alarm 執行逾期取消，每五分鐘 Cron 補充，庫存查詢與建單也先檢查到期。不依賴買家或店家電腦開機。
未回報到期：取消、保留紀錄、庫存只釋回一次。已回報：待確認付款，持續保留庫存。確認收款將保留轉為銷售，不重扣。
已收款或出貨訂單取消，保留退款紀錄，不立即恢復庫存。人工全額退款並確認商品已退回可售後，才勾選恢復庫存。逾期後才確認收款，可在取消單補登實際收款及識別說明，不會強制取回已釋放庫存；人工安排退款或另行處理。

## 設定與商品更新

運費由 `官網重要資訊/運費狀況.txt` 建置，前後端規則納入 catalogVersion。首購資格在正式後端以買家手機及可用的已驗證會員連結核對。需要首購優惠的待付款單會先保留資格，逾時或未收款取消後即可再使用。
商品來源為 `商品資訊/`，依資料夾數字排序。更新後執行：

```powershell
node scripts/build-shop-info.mjs
node scripts/build-catalog.mjs
node scripts/export-order-catalog.mjs
node scripts/verify-catalog.mjs
node --test --test-isolation=none scripts/catalog.test.mjs scripts/orders.test.mjs scripts/lifecycle.test.mjs
```

原始規格庫存為基準數量，後端扣除既有保留與銷售。補貨時不可將已扣後剩餘數量直接覆寫基準，避免重扣。未知規格或庫存不能購買。

店家的既有 IAD STOCK 試算表可用綁定的 Apps Script 載入 `server/StockSheet.gs`，以店家帳號執行一次 `setupIadStock` 並授權存取試算表及連線。每五分鐘讀取正式站公開 `/stock`，以 STOCK、SKU、SOLD OUT、HISTORY 四個分頁記錄最新狀態和快照間的變化。

## 通知與維護

沿用 Google Apps Script Gmail Relay，通知 iad.og.2022@gmail.com。新訂單含付款截止時間，付款回報沿用同單號。先保存訂單與寄信佇列，失敗自動重試，最終失敗可在管理頁重送。買家確認信維持關閉。
Secret：MAIL_RELAY_URL、MAIL_RELAY_SECRET、ADMIN_TOKEN，只放私人環境變數。LINE Pay 使用店家確認手機可用的原連結與 QR，不自動帶金額，提醒手動核對。未執行真實扣款測試。
部署沿用同 Worker、Orders 類別、iad-orders-production 資料庫及 Secret。相容新增資料表，流水號 INSERT OR IGNORE，不清空訂單、不重設計數器。Worker 與 Pages 同步更新 catalogVersion。
本機為獨立記憶體資料庫，不寄信、不占正式流水號。本機管理密碼 local-preview-admin-key 只適用 localhost。TEST 測試資料與時間完全隔離，不縮短正式六小時、不進行真實付款。
