# 金旺昇 車行叫料系統

合作車行從金旺昇 LINE 官方帳號（LIFF）打開，依車款、年份型號、車色找山葉原廠料號，勾選後送出叫料單。

- `index.html` / `app.js`：LIFF 叫料網站（LIFF ID `2013101106-sHed4fMk`）
- `order.html`：暫存網址，經銷商打開看料號叫料（保留 30 天）
- `ymmis.html`：安裝「帶入叫料單」書籤，把叫料單的料號和數量逐列填進 ymmis 訂單輸入（不會送出訂單）
- 後端：Supabase Edge Function `parts-order`；料號目錄存在 Supabase `parts_catalog`（不放在這個公開 repo）
- 送單後自動產生 PDF，推播到「車行叫料領牌群」並回傳一份給車行
