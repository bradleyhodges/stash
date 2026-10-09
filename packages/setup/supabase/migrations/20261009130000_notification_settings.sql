-- NextAuth subjects are application User IDs, not Supabase auth.uid(). All access
-- goes through server-authorized routes and service-only invoker functions.
create table public.user_role (
 "user" text primary key references public."User"(id) on delete cascade,
 role text not null default 'user' check(role in ('admin','user')),
 updated_at timestamptz not null default now()
);
create table public.application_settings (
 id boolean primary key default true check(id),
 version integer not null default 0,
 config jsonb not null default '{}' check(jsonb_typeof(config)='object'),
 secrets jsonb not null default '{}' check(jsonb_typeof(secrets)='object'),
 updated_at timestamptz not null default now()
);
insert into public.application_settings(id) values(true);
create table public.application_audit (
 id uuid primary key default gen_random_uuid(),
 actor text references public."User"(id) on delete set null,
 action text not null,
 target text,
 created_at timestamptz not null default now()
);
create index application_audit_created_idx on public.application_audit(created_at desc);
create table public.notification_preference (
 "user" text primary key references public."User"(id) on delete cascade,
 version integer not null default 0,
 config jsonb not null default '{}' check(jsonb_typeof(config)='object'),
 discord_webhook text,
 next_scan_at timestamptz not null default now(),
 enabled_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index notification_preference_due_idx on public.notification_preference(next_scan_at);
create table public.push_subscription (
 id uuid primary key default gen_random_uuid(),
 "user" text not null references public."User"(id) on delete cascade,
 endpoint_hash text not null unique,
 subscription text not null,
 label text not null check(length(label) between 1 and 80),
 created_at timestamptz not null default now(),
 last_used_at timestamptz
);
create index push_subscription_user_idx on public.push_subscription("user");
create table public.notification_delivery (
 id uuid primary key default gen_random_uuid(),
 "user" text not null references public."User"(id) on delete cascade,
 channel text not null check(channel in ('email','push','discord','sms')),
 event text not null check(event in ('monthly_digest','bill_due','large_purchase','test')),
 dedupe_key text not null,
 device_id uuid references public.push_subscription(id) on delete cascade,
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 status text not null default 'pending' check(status in ('pending','sending','accepted','failed','uncertain','cancelled')),
 attempts integer not null default 0,
 available_at timestamptz not null default now(),
 lease_token uuid,
 lease_until timestamptz,
 error_code text,
 provider_id text,
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 unique("user",channel,dedupe_key)
);
create index notification_delivery_due_idx on public.notification_delivery(available_at) where status='pending';
create index notification_delivery_user_idx on public.notification_delivery("user",created_at desc);
do $$ declare t text; begin
 foreach t in array array['user_role','application_settings','application_audit','notification_preference','push_subscription','notification_delivery'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;

create function public.application_admin_command(p_actor text,p_action text,p_data jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare v_settings public.application_settings; begin
 -- Serialize role changes with configuration changes; never remove the last administrator.
 select * into v_settings from public.application_settings where id for update;
 if not exists(select 1 from public.user_role where "user"=p_actor and role='admin') then
  raise exception 'Administrator access required' using errcode='42501'; end if;
 if (select count(*) from public.application_audit where actor=p_actor and created_at>now()-interval '1 minute')>=30 then
  raise exception 'Too many settings changes' using errcode='P0001'; end if;
 if p_action='role' then
  if p_data->>'role' not in ('admin','user') or not exists(select 1 from public."User" where id=p_data->>'userId') then
   raise exception 'User is unavailable' using errcode='P0001'; end if;
  if p_data->>'role'='user' and exists(select 1 from public.user_role where "user"=p_data->>'userId' and role='admin')
   and (select count(*) from public.user_role where role='admin')<=1 then
   raise exception 'Keep at least one administrator' using errcode='P0001'; end if;
  insert into public.user_role("user",role) values(p_data->>'userId',p_data->>'role')
   on conflict("user") do update set role=excluded.role,updated_at=now();
 elsif p_action='settings' then
  if (p_data->>'version')::integer is distinct from v_settings.version then
   raise exception 'Settings changed. Reload before saving' using errcode='P0001'; end if;
  update public.application_settings set config=p_data->'config',secrets=p_data->'secrets',version=version+1,updated_at=now() where id;
 else raise exception 'Unknown settings action' using errcode='22023'; end if;
 insert into public.application_audit(actor,action,target) values(p_actor,p_action,case when p_action='role' then p_data->>'userId' end);
end $$;

create function public.notification_user_command(p_user text,p_action text,p_data jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare v_version integer; begin
 perform 1 from public."User" where id=p_user for update;
 if not found then raise exception 'User is unavailable' using errcode='42501'; end if;
 if p_action='preferences' then
  select version into v_version from public.notification_preference where "user"=p_user for update;
  if coalesce(v_version,0) is distinct from (p_data->>'version')::integer then
   raise exception 'Settings changed. Reload before saving' using errcode='P0001'; end if;
  insert into public.notification_preference("user",version,config,discord_webhook)
   values(p_user,1,p_data->'config',p_data->>'webhook')
   on conflict("user") do update set version=notification_preference.version+1,config=excluded.config,
    discord_webhook=excluded.discord_webhook,updated_at=now();
 elsif p_action='subscribe' then
  if exists(select 1 from public.push_subscription where endpoint_hash=p_data->>'hash' and "user"<>p_user) then
   raise exception 'This browser is registered to another account. Remove its subscription first' using errcode='P0001'; end if;
  if (select count(*) from public.push_subscription where "user"=p_user)>=10 and not exists(select 1 from public.push_subscription where endpoint_hash=p_data->>'hash' and "user"=p_user) then
   raise exception 'Remove a device before adding another' using errcode='P0001'; end if;
  insert into public.push_subscription("user",endpoint_hash,subscription,label) values(p_user,p_data->>'hash',p_data->>'subscription',p_data->>'label')
   on conflict(endpoint_hash) do update set subscription=excluded.subscription,label=excluded.label;
 elsif p_action='unsubscribe' then
  delete from public.push_subscription where id=(p_data->>'id')::uuid and "user"=p_user;
 else raise exception 'Unknown notification action' using errcode='22023'; end if;
end $$;

create function public.notification_enqueue(p_user text,p_channel text,p_event text,p_key text,p_payload jsonb,p_device uuid default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare v_count integer; begin
 perform 1 from public."User" where id=p_user for update;
 if not found then raise exception 'User is unavailable' using errcode='42501'; end if;
 if p_device is not null and not exists(select 1 from public.push_subscription where id=p_device and "user"=p_user) then raise exception 'Device is unavailable' using errcode='42501'; end if;
 if p_event='test' and exists(select 1 from public.notification_delivery where "user"=p_user and event='test' and created_at>now()-interval '10 minutes') then
  raise exception 'Wait ten minutes before sending another test' using errcode='P0001'; end if;
 -- Protect paid providers and avoid alert storms. Digests have their own monthly key.
 if p_event<>'monthly_digest' and (select count(*) from public.notification_delivery where "user"=p_user and channel=p_channel and created_at>now()-interval '1 day')>=20 then return false; end if;
 insert into public.notification_delivery("user",channel,event,dedupe_key,payload,device_id)
 values(p_user,p_channel,p_event,p_key,p_payload,p_device) on conflict("user",channel,dedupe_key) do nothing;
 get diagnostics v_count=row_count; return v_count=1;
end $$;

create function public.notification_claim() returns setof public.notification_delivery
language plpgsql security invoker set search_path='' as $$
declare v_row public.notification_delivery; begin
 -- Expired claims are uncertain, never blindly resent: SMS/Discord lack idempotency.
 update public.notification_delivery set status='uncertain',error_code='worker_interrupted',completed_at=now()
 where status='sending' and lease_until<now();
 select * into v_row from public.notification_delivery where status='pending' and available_at<=now()
 order by available_at,id limit 1 for update skip locked;
 if not found then return; end if;
 return query update public.notification_delivery set status='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 where id=v_row.id returning *;
end $$;

create function public.notification_finish(p_id uuid,p_lease uuid,p_status text,p_code text default null,p_provider text default null,p_retry_seconds integer default 60) returns void
language plpgsql security invoker set search_path='' as $$ begin
 if p_status not in ('pending','accepted','failed','uncertain','cancelled') or p_retry_seconds not between 1 and 86400 then raise exception 'Invalid delivery result' using errcode='22023'; end if;
 update public.notification_delivery set status=case when p_status='pending' and attempts>=4 then 'failed' else p_status end,
 error_code=left(p_code,80),provider_id=left(p_provider,200),available_at=now()+make_interval(secs=>p_retry_seconds),
 lease_token=null,lease_until=null,completed_at=case when p_status='pending' and attempts<4 then null else now() end
 where id=p_id and lease_token=p_lease and status='sending';
 if not found then raise exception 'Delivery lease expired' using errcode='P0001'; end if;
end $$;

do $$ declare f record; begin
 for f in select oid::regprocedure signature from pg_proc where pronamespace='public'::regnamespace
  and proname in ('application_admin_command','notification_user_command','notification_enqueue','notification_claim','notification_finish') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
