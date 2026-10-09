-- Private scheduling state makes automatic history bounded, observable and retryable.
create table public.wealth_snapshot_job (
 "user" text primary key references public."User"(id) on delete cascade,
 last_attempt_at timestamptz not null,
 snapshot_date date not null,
 status text not null check(status in ('complete','failed')),
 error_code text
);
alter table public.wealth_snapshot_job enable row level security;
revoke all on public.wealth_snapshot_job from public,anon,authenticated;
grant select,insert,update,delete on public.wealth_snapshot_job to service_role;

create function public.wealth_capture_daily_snapshots(p_limit integer default 100) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare candidate record; v_today date:=(now() at time zone 'Australia/Perth')::date; captured integer:=0; failures integer:=0; v_code text;
begin
 if p_limit<1 or p_limit>500 then raise exception 'Invalid batch limit' using errcode='22023'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('wealth:daily-snapshots',0)) then return jsonb_build_object('captured',0,'failed',0,'status','busy'); end if;
 for candidate in
  select u.id from public."User" u
  left join public.wealth_snapshot_job j on j."user"=u.id
  where not exists(select 1 from public.wealth_snapshot s where s."user"=u.id and s.date=v_today and s.currency='AUD')
   and (j.last_attempt_at is null or j.last_attempt_at<now()-interval '30 minutes')
   and (exists(select 1 from public.redbark_account a where a."user"=u.id and a.deleted_at is null)
    or exists(select 1 from public.wealth_asset_dto a where a."user"=u.id)
    or exists(select 1 from public.wealth_liability_dto l where l."user"=u.id)
    or exists(select 1 from public.wealth_holding h where h."user"=u.id)
    or exists(select 1 from public.wealth_super_account s where s."user"=u.id))
  order by j.last_attempt_at nulls first,u.id limit p_limit
 loop
  begin
   perform public.wealth_command(candidate.id,jsonb_build_object('action','snapshot.create','requestId',gen_random_uuid(),'date',v_today));
   captured:=captured+1;
   insert into public.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status) values(candidate.id,now(),v_today,'complete')
   on conflict("user") do update set last_attempt_at=excluded.last_attempt_at,snapshot_date=excluded.snapshot_date,status='complete',error_code=null;
  exception when others then
   get stacked diagnostics v_code=returned_sqlstate;
   failures:=failures+1;
   insert into public.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status,error_code) values(candidate.id,now(),v_today,'failed',v_code)
   on conflict("user") do update set last_attempt_at=excluded.last_attempt_at,snapshot_date=excluded.snapshot_date,status='failed',error_code=excluded.error_code;
  end;
 end loop;
 return jsonb_build_object('captured',captured,'failed',failures,'status',case when captured+failures=p_limit then 'pending' else 'complete' end);
end $$;
revoke all on function public.wealth_capture_daily_snapshots(integer) from public,anon,authenticated;
grant execute on function public.wealth_capture_daily_snapshots(integer) to service_role;
