# IAD SHOP — ALL Collection

2026-12-06 ALL Collection 改版與人工對帳付款流程。實際發布以 GitHub Pages 與 Cloudflare 的部署結果為準。

保留兩支首頁影片、原本比例與成對播放／回退封面邏輯、轉場、手機框、字體、商品 Viewer、兩欄 Grid、INFO、雙軸手勢、BAG、兩步 Checkout、付款回報與 Gmail 寄信架構。首頁只有中央 EXPLORE COLLECTION，進入第一件商品；頂部 ALL 開啟全部商品牆，HOME 回影片首頁。

## 本機預覽

```powershell
node scripts/build-catalog.mjs
node scripts/export-order-catalog.mjs
node --test --test-isolation=none scripts/catalog.test.mjs scripts/orders.test.mjs
node scripts/server.mjs
```

開啟 http://127.0.0.1:4173/ 。本機訂單 API 使用記憶體 SQLite，停止預覽即清除測試訂單與暫存寄信佇列。不載入正式 Secret、不連正式 Worker、不執行寄信 alarm、不消耗正式流水號。測試完成頁明確標示測試訂單；請勿付款。瀏覽器最近測試單在伺服器重啟後會查不到，可清除該瀏覽器的測試資料。

localhost / 127.0.0.1 的 order-api.js 自動使用 `/__preview/orders`；正式網域繼續使用 checkout-config.js 原有 API、銀行資料與付款 QR。三種人工付款；全店滿 999 免運，未滿店到店 70／宅配 150。

## 商品來源與新增商品

唯一來源為專案根目錄 `2026 1205-0228/`。建置器辨識以至少三位數字開始的商品資料夾，依數字排序，容許缺號，不寫死商品數量。不再讀取舊商品資料夾。

新增 013、014 等資料夾，放入圖片及商品資訊後，重新執行上述前兩個建置命令，再重啟本機預覽即可；不必修改 HTML。

目前 001～006、009～012 共 10 件；007、008 經店家確認暫時缺號。缺必要資料的商品停止購買，不從清單永久移除。最新資料以 catalog-audit.json 為準，不能沿用舊的價格及庫存摘要。

建置器遞迴讀取 `.txt`、商品圖片及根目錄可選 product.json。已支援實際出現的商品資訊.txt、商品.txt、新文字文件.txt，以及 011 內層圖片資料夾。商品資訊以文字檔的最新價格、顏色、尺寸及庫存為準。product.json 可補名稱、圖片順序、主圖、描述等；遺留 id/sort 不覆蓋新編號與排序。

圖片以檔名前數字排序（含 00），未編號的圖片採既有 metadata 或檔名自然順序並列出待確認警告。任何建置操作都不寫入或改名來源商品／影片資料夾，不裁切、壓縮或重製素材。

## 資料與可購買條件

catalog.js 統一為 `{all:[...]}`。每件資料包含 id、number、sort、brand、name/nameZh/nameEn、圖片、價格、描述、材質、尺寸表、顏色、尺寸、inventory、purchasable、missingRequired、missingOptional、warnings。保留訂單協定的 season 欄位，值固定為 `all`，不作季節分類。舊訂單記錄仍保持原值。

需要明確的有效價格、圖片、商品資訊、顏色、尺寸及可售庫存才能購買。庫存必須能對應實際規格，例如單一灰色商品可寫 `L*1`、`XL*1`；單一 F 尺寸商品可寫 `深藍*1`；多色多尺寸可寫 `黑色 L*1`。無法對應的庫存不猜測。未列出的顏色／尺寸停止購買，不當成有貨；未知總庫存為 null。

未提供的描述、材質、版型、尺寸表等留空。缺價不顯示 0 元，不補假原價。只有同幣別且高於售價的正式原價才顯示刪除線及折扣。011 的 USD 60 保存在 referencePrice，不作台幣折扣基準；蝦皮售價不當成官網原價。

catalog-audit.json 每次建置重新輸出讀取結果、缺號、必填／選填缺漏及警告，方便補齊來源後重新上架。詳細驗收頁由 `node scripts/build-review.mjs` 產生。

## 購物與舊網址

商品左右滑動不循環、同商品圖片上下切換循環；圖片比例、INFO、價格及購買按鈕位置沿用。加入按鈕改為「加入」；NEXT 與 PHOTOS 疊在原圖片內。ALL 保留既有商品牆，點商品回 Viewer。

舊季節入口安全轉到 ALL；可識別的舊商品網址導向對應新商品，不存在的舊商品回 ALL 第一件。已識別的舊購物袋品項會轉成新 id 與最新名稱／價格；已下架的舊品保留可移除，但不能結帳。最近正式訂單及私人付款回報連結沿用原機制。

前後端都驗證可購買狀態、規格、數量及價格。伺服器在原有 SQLite 建單交易內檢查已保留的庫存，避免最後一件被兩筆不同訂單買走；待付款保留六小時，未回報由後端 Alarm＋Cron 自動取消釋回。已回報不逾期；已付款取消不直接恢復庫存，需人工退款與退回可售確認。既有資料庫名稱、流水號、寄信與付款狀態邏輯不變。

## 人工付款與恢復訂單

新訂單僅接受銀行匯款、無卡存款及通過收款核對的 LINE Pay；新訂單不接受信用卡。既有歷史訂單記錄仍可用私人驗證碼讀取及回報，不刪除舊記錄。

先建立訂單，再顯示付款資料。銀行匯款必填末五碼；無卡存款可提供交易序號或其他 ATM／分行識別資訊；LINE Pay 交易序號選填。回報保存實際付款金額，與應付不同時通知店家人工核對，不修改原訂單總額、不自動確認收款。

送單識別同時持久保存於 localStorage，成功後保留訂單能力驗證碼並可複製私人付款回報連結。重新整理、離開付款 App 或送單回覆遺失時可恢復原訂單；商品版本變更也不會讓已保存的重試建立另一單。若清除瀏覽資料，可透過 ORDER 使用訂單編號＋手機驗證取回有限摘要與繼續付款；有查詢限制，不公開完整個資。

LINE Pay 沿用原付款圖解碼所得網址；`checkout-config.js` 的 linePayVerified 與 Worker 的 LINE_PAY_ENABLED 必須在店家核對收款入口後同步啟用。此入口不自動帶入應付金額，付款頁會清楚提示自行輸入。未核對時前後端都禁止新的 LINE Pay 訂單。

## 發布程序

`.github/workflows/pages.yml` 仍只在 main push 或人工觸發執行。改用 scripts/stage-site.mjs 僅複製網站引用的公開圖片、兩支網頁版影片及封面；不發布原始影片、商品記事本、metadata、audit、server 或 Secret。

核對必要收款資料、最新庫存並完成測試後，同步部署新的 Worker catalog 與前端。不要只發布前端，否則正式訂單服務會拒絕不同 catalogVersion。2026-12-06 原有 Gmail relay 寄信驗證已獲成功回覆；完整實際收件仍以店家 Gmail 為準。正式服務沿用既有資料庫、Secret 與遞增流水號，不重設訂單。

回復標記 `backup/pre-all-20261206` 保存修改前已提交版本；`.tools/backups/year-end-20261206/` 保存本機原碼、原商品 ZIP 與資源 SHA-256。工作分支 `codex/year-end-all-20261206`。所有備份受 Git 忽略，請勿公開密鑰或客戶資料。詳細既有訂單操作請見 ORDER-SETUP.md。

## 2026-12-07 兩步結帳與訂單管理

前後端共用 shop-settings.js：999 免運、六小時期限、ABOUT。立即購買合併全部 BAG。ORDER 找回原單，截止時間不重設。私人 /admin 使用環境管理密碼登入，提供狀態、物流、付款回報、取消／退款紀錄與失敗郵件重送。詳見 ORDER-SETUP.md。

備份標記 backup/pre-checkout2-20261207。未執行真實扣款測試；LINE Pay 手機實際付款由店家確認可用。
