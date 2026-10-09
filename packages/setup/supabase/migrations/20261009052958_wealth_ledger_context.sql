-- Preserve the existing ULID implementation while qualifying its helper calls.
-- An empty caller search_path must not break defaults on existing financial tables.
do $$ declare definition text; begin
 select pg_get_functiondef('public.generate_ulid(text)'::regprocedure) into definition;
 definition:=replace(definition,' := to_base32(', ' := public.to_base32(');
 definition:=replace(definition,' := bytea_to_numeric(', ' := public.bytea_to_numeric(');
 execute definition;
end $$;
alter function public.generate_ulid(text) set search_path='';

-- History rows carry their own display context, independent of parent-list pagination.
create or replace view public.wealth_trade_dto with(security_invoker=true) as
 select t."user",t.id,jsonb_build_object('id',t.id,'holdingId',t.holding_id,'holdingName',h.name,'currency',h.currency,'side',t.side,'units',t.units,'price',t.price,'fees',t.fees,'date',t.date) data from public.wealth_trade t join public.wealth_holding h on h.id=t.holding_id and h."user"=t."user";
create or replace view public.wealth_dividend_dto with(security_invoker=true) as
 select d."user",d.id,jsonb_build_object('id',d.id,'holdingId',d.holding_id,'holdingName',h.name,'currency',h.currency,'amount',d.amount,'franking',d.franking,'withheld',d.withheld,'date',d.date) data from public.wealth_dividend d join public.wealth_holding h on h.id=d.holding_id and h."user"=d."user";
create or replace view public.wealth_super_contribution_dto with(security_invoker=true) as
 select c."user",c.id,jsonb_build_object('id',c.id,'accountId',c.account_id,'accountName',a.name,'currency',a.currency,'type',c.type,'amount',c.amount,'tax',c.tax,'date',c.date) data from public.wealth_super_contribution c join public.wealth_super_account a on a.id=c.account_id and a."user"=c."user";
create or replace view public.wealth_payment_dto with(security_invoker=true) as
 select p."user",p.id,jsonb_build_object('id',p.id,'liabilityId',p.liability_id,'liabilityName',coalesce(l.name,'Liability'),'currency',l.currency,'principal',p.principal,'interest',p.interest,'fees',p.fees,'date',p.date) data from public.wealth_liability_payment p join public.liability l on l.id=p.liability_id and l."user"=p."user";
create or replace view public.wealth_valuation_dto with(security_invoker=true) as
 with assets as (select "user",id,'property' kind,coalesce(name,'Property') name,currency from public.property union all select "user",id,'vehicle',coalesce(name,'Vehicle'),currency from public.vehicle union all select "user",id,'other',name,currency from public.wealth_other_asset)
 select v."user",v.id,jsonb_build_object('id',v.id,'assetId',v.asset_id,'assetName',a.name,'currency',a.currency,'kind',v.kind,'value',v.value,'date',v.date) data from public.wealth_valuation v join assets a on a.id=v.asset_id and a.kind=v.kind and a."user"=v."user";
