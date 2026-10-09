-- Requires 20261009110000_domain_table_names.sql; public wealth RPCs remain unchanged.
begin;
set local role service_role;
-- Isolate the batch from real users for the duration of this rollback-only test.
insert into public.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status)
select id,now(),current_date,'complete' from public."User"
on conflict("user") do update set last_attempt_at=now();
do $$ declare owner_id text:='wealth-daily-'||gen_random_uuid(); result jsonb; today date:=(now() at time zone 'Australia/Perth')::date; begin
 begin
  perform public.wealth_capture_daily_snapshots(null);
  raise exception 'FAIL null limit accepted';
 exception when sqlstate '22023' then null;
 end;
 insert into public."User"(id,email,username) values(owner_id,owner_id||'@invalid.test',owner_id);
 perform public.wealth_command(owner_id,jsonb_build_object('action','asset.create','requestId',gen_random_uuid(),'asset',jsonb_build_object('kind','other','name','Test','currency','AUD','purchaseValue',100,'currentValue',125,'valuationDate',today,'isPrimaryResidence',false),'finance',jsonb_build_object('mode','outright')));
 result:=public.wealth_capture_daily_snapshots(10);
 if (result->>'captured')::int<>1 or (result->>'failed')::int<>0 then raise exception 'FAIL daily capture: %',result; end if;
 if not exists(select 1 from public.wealth_snapshot where "user"=owner_id and date=today and assets=125 and not incomplete) then raise exception 'FAIL daily recorded values'; end if;
 result:=public.wealth_capture_daily_snapshots(10);
 if (result->>'captured')::int<>0 or (select count(*) from public.wealth_snapshot where "user"=owner_id)<>1 then raise exception 'FAIL repeat-safe daily capture'; end if;
 if has_function_privilege('authenticated','public.wealth_capture_daily_snapshots(integer)','execute') or has_table_privilege('anon','public.wealth_snapshot_job','select') then raise exception 'FAIL private job access'; end if;
end $$;
rollback;
