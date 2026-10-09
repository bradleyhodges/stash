-- Isolated synthetic fixtures. Every change is rolled back; no messages are sent.
begin;
set local role service_role;
do $$ declare
 owner_a text:='notification-test-'||gen_random_uuid(); owner_b text:='notification-test-'||gen_random_uuid();
 bank_a text; bank_b text; acc_a text:='bank-'||gen_random_uuid(); acc_b text:='bank-'||gen_random_uuid();
 device uuid; job public.notification_delivery; result jsonb; rejected boolean; v integer; t text;
begin
 foreach t in array array['user_role','application_settings','application_audit','notification_preference','push_subscription','notification_delivery','notification_job'] loop
  if has_table_privilege('authenticated','public.'||t,'select') or has_table_privilege('anon','public.'||t,'select') then raise exception 'FAIL exposed table %',t; end if;
  if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'FAIL missing RLS %',t; end if;
 end loop;
 if has_function_privilege('authenticated','public.application_admin_command(text,text,jsonb)','execute') or has_function_privilege('anon','public.notification_digest(text,date)','execute') then raise exception 'FAIL exposed function'; end if;
 insert into public."User"(id,email,username) values(owner_a,owner_a||'@invalid.test',owner_a),(owner_b,owner_b||'@invalid.test',owner_b);
 rejected:=false; begin perform public.application_admin_command(owner_a,'role',jsonb_build_object('userId',owner_a,'role','admin')); exception when sqlstate '42501' then rejected:=true; end;
 if not rejected then raise exception 'FAIL self escalation'; end if;
 insert into public.user_role("user",role) values(owner_a,'admin');
 select version into v from public.application_settings where id;
 perform public.application_admin_command(owner_a,'settings',jsonb_build_object('version',v,'config','{}'::jsonb,'secrets','{}'::jsonb));
 rejected:=false; begin perform public.application_admin_command(owner_a,'settings',jsonb_build_object('version',v,'config','{}'::jsonb,'secrets','{}'::jsonb)); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL stale version overwrite'; end if;
 perform public.application_admin_command(owner_a,'role',jsonb_build_object('userId',owner_a,'role','user'));
 rejected:=false; begin perform public.application_admin_command(owner_a,'role',jsonb_build_object('userId',owner_b,'role','admin')); exception when sqlstate '42501' then rejected:=true; end;
 if not rejected then raise exception 'FAIL revoked admin'; end if;
 -- Fixture roles only; a nested subtransaction temporarily isolates last-admin behavior.
 begin
  update public.user_role set role='user' where role='admin';
  update public.user_role set role='admin' where "user"=owner_a;
  rejected:=false; begin perform public.application_admin_command(owner_a,'role',jsonb_build_object('userId',owner_a,'role','user')); exception when sqlstate 'P0001' then rejected:=true; end;
  if not rejected then raise exception 'FAIL last administrator removed'; end if;
  raise exception 'rollback_role_fixture' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null; end;
 perform public.notification_user_command(owner_a,'preferences','{"version":0,"config":{},"webhook":null}');
 rejected:=false; begin perform public.notification_user_command(owner_a,'preferences','{"version":0,"config":{},"webhook":null}'); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL preference conflict'; end if;
 perform public.notification_user_command(owner_a,'subscribe',jsonb_build_object('hash',owner_a,'subscription','encrypted-fixture','label','Test browser'));
 select id into device from public.push_subscription where "user"=owner_a;
 rejected:=false; begin perform public.notification_user_command(owner_b,'subscribe',jsonb_build_object('hash',owner_a,'subscription','hijack','label','Test browser')); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL device hijack'; end if;
 perform public.notification_user_command(owner_b,'unsubscribe',jsonb_build_object('id',device));
 if not exists(select 1 from public.push_subscription where id=device) then raise exception 'FAIL foreign device removal'; end if;
 rejected:=false; begin perform public.notification_enqueue(owner_b,'push','bill_due','foreign-device','{}',device); exception when sqlstate '42501' then rejected:=true; end;
 if not rejected then raise exception 'FAIL foreign device delivery'; end if;
 if not public.notification_enqueue(owner_a,'email','monthly_digest','digest:test','{}') or public.notification_enqueue(owner_a,'email','monthly_digest','digest:test','{}') then raise exception 'FAIL deduplication'; end if;
 perform public.notification_enqueue(owner_a,'email','test','test:1','{}');
 rejected:=false; begin perform public.notification_enqueue(owner_a,'sms','test','test:2','{}'); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL test throttle'; end if;
 -- Lock fixture delivery first without touching existing queue rows.
 update public.notification_delivery set available_at='2000-01-01' where "user"=owner_a and event='monthly_digest';
 select * into job from public.notification_claim();
 if job."user"<>owner_a or job.attempts<>1 or job.status<>'sending' then raise exception 'FAIL claim'; end if;
 rejected:=false; begin perform public.notification_finish(job.id,gen_random_uuid(),'accepted'); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL lease fence'; end if;
 perform public.notification_finish(job.id,job.lease_token,'pending','rate_limited',null,60);
 if not exists(select 1 from public.notification_delivery where id=job.id and status='pending' and lease_token is null and available_at>now()) then raise exception 'FAIL bounded retry'; end if;
 update public.notification_delivery set attempts=4,status='sending',lease_token=job.lease_token where id=job.id;
 perform public.notification_finish(job.id,job.lease_token,'pending','rate_limited',null,60);
 if not exists(select 1 from public.notification_delivery where id=job.id and status='failed') then raise exception 'FAIL retry ceiling'; end if;
 update public.notification_delivery set status='sending',lease_until=now()-interval '1 second' where id=job.id;
 perform public.notification_claim();
 if not exists(select 1 from public.notification_delivery where id=job.id and status='uncertain') then raise exception 'FAIL interrupted send safety'; end if;
 insert into public.user_redbark("user",account_id) values(owner_a,owner_a) returning id into bank_a;
 insert into public.user_redbark("user",account_id) values(owner_b,owner_b) returning id into bank_b;
 insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(acc_a,owner_a,bank_a,'Test AUD','transaction','aud'),(acc_b,owner_b,bank_b,'Foreign','transaction','aud');
 insert into public.redbark_transaction(user_redbark_id,account_id,id,payload,observed_at,changed_at) values
 (bank_a,acc_a,'one','{"amount":{"amount":-12345,"currency":"aud"},"description":"Grocer","status":"posted","date":"2026-09-01"}',now(),now()),
 (bank_a,acc_a,'two','{"amount":{"amount":-10000,"currency":"aud"},"description":"Rent","status":"posted","date":"2026-09-01"}',now(),now()),
 (bank_a,acc_a,'boundary','{"amount":{"amount":-100,"currency":"aud"},"description":"Grocer","status":"posted","date":"2026-08-31T20:00:00Z"}',now(),now()),
 (bank_a,acc_a,'prior','{"amount":{"amount":-5000,"currency":"aud"},"description":"Grocer","status":"posted","date":"2026-08-01"}',now(),now()),
 (bank_a,acc_a,'pending','{"amount":{"amount":-90000,"currency":"aud"},"description":"Pending","status":"pending","date":"2026-09-01"}',now(),now()),
 (bank_a,acc_a,'refund','{"amount":{"amount":90000,"currency":"aud"},"description":"Refund","status":"posted","date":"2026-09-01"}',now(),now()),
 (bank_a,acc_a,'usd','{"amount":{"amount":-90000,"currency":"usd"},"description":"Foreign currency","status":"posted","date":"2026-09-01"}',now(),now()),
 (bank_b,acc_b,'foreign','{"amount":{"amount":-90000,"currency":"aud"},"description":"Another user","status":"posted","date":"2026-09-01"}',now(),now());
 perform public.stash_save_rule(owner_a,gen_random_uuid(),'Groceries','Grocer','Food','expense',false,true);
 perform public.stash_annotate_transaction(owner_a,bank_a,acc_a,'two','Transfer','',true);
 result:=public.notification_digest(owner_a,'2026-09-01');
 if (result->>'spend')::numeric<>124.45 or (result->>'previousSpend')::numeric<>50 or (result->>'count')::int<>2 then raise exception 'FAIL cached ownership/units/date/transfer/posted filters: %',result; end if;
 if result->'categories'->0->>'name'<>'Food' or result->'excludedCurrencies'<>'["USD"]'::jsonb or result->'opening'<>'null'::jsonb then raise exception 'FAIL categories or coverage'; end if;
 if (public.notification_large_purchases(owner_a,'2026-09-01',100)->>'count')::int<>1 then raise exception 'FAIL threshold'; end if;
end $$;
rollback;
