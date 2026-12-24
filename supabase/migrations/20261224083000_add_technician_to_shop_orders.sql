-- 叫料技師：我們在叫料單頁送出交貨單時必填，舊單留空
alter table public.parts_shop_orders add column if not exists technician text;
