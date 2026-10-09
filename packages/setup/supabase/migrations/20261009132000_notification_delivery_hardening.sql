-- Keep the delivery audit when a device expires or is removed.
alter table public.notification_delivery drop constraint notification_delivery_device_id_fkey;
alter table public.notification_delivery add constraint notification_delivery_device_id_fkey
 foreign key(device_id) references public.push_subscription(id) on delete set null;
create index notification_delivery_created_idx on public.notification_delivery(created_at desc);
create table public.notification_job (
 id boolean primary key default true check(id),
 last_started_at timestamptz,
 last_finished_at timestamptz,
 status text not null default 'never_run' check(status in ('never_run','running','complete','failed')),
 processed integer not null default 0,
 failures integer not null default 0
);
insert into public.notification_job(id) values(true);
alter table public.notification_job enable row level security;
revoke all on public.notification_job from public,anon,authenticated;
grant select,insert,update,delete on public.notification_job to service_role;

create function public.notification_prune() returns void language plpgsql security invoker set search_path='' as $$ begin
 -- Bound housekeeping so a backlog cannot consume a whole delivery run.
 delete from public.notification_delivery where id in (select id from public.notification_delivery where created_at<now()-interval '90 days' and status not in ('pending','sending') order by created_at limit 500);
 delete from public.application_audit where id in (select id from public.application_audit where created_at<now()-interval '1 year' order by created_at limit 500);
end $$;
revoke all on function public.notification_prune() from public,anon,authenticated;
grant execute on function public.notification_prune() to service_role;
