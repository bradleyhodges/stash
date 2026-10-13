drop index public.precious_metal_price_latest;
create index precious_metal_price_latest on public.precious_metal_price(currency,metal,observed_at desc,price_date desc);
