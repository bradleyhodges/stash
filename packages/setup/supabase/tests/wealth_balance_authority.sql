-- Requires 20261009110000_domain_table_names.sql; public wealth RPCs remain unchanged.
begin;
set local role service_role;
do $$ declare
 owner_id text:='wealth-source-'||gen_random_uuid(); integration_id text; v_account_id text:='wealth-bank-'||gen_random_uuid(); loan_id text; snapshot_id text; command jsonb; state jsonb; rejected boolean;
begin
 insert into public."User"(id,email,username) values(owner_id,owner_id||'@invalid.test',owner_id);
 insert into public.user_redbark("user",account_id) values(owner_id,owner_id) returning id into integration_id;
 insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(v_account_id,owner_id,integration_id,'Test debt','loan','aud');
 insert into public.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(integration_id,v_account_id,'{"current":{"amount":-100000,"currency":"aud"},"currency":"aud","freshness":"stale"}',now(),now());
 state:=public.wealth_state(owner_id);
 if not (state->'summary'->>'incomplete')::boolean then raise exception 'FAIL provider stale must override recent ingestion'; end if;
 command:=jsonb_build_object('name','Test loan','type','personal','currency','AUD','startBalance',123.45,'currentBalance',123.45,'interestRate',0,'minimumPayment',0,'frequency','month','linkedAccountId',v_account_id,'balanceSource','bank');
 loan_id:=public.wealth_save_liability(owner_id,command);
 state:=public.wealth_state(owner_id);
 if (state->'summary'->>'liabilities')::numeric<>1000 or (state->'liabilities'->0->>'effectiveBalance')::numeric<>1000 or (state->'liabilities'->0->>'currentBalance')::numeric<>123.45 or not (state->'summary'->>'incomplete')::boolean then raise exception 'FAIL bank authority and stale flag'; end if;
 snapshot_id:=public.wealth_command(owner_id,jsonb_build_object('action','snapshot.create','requestId',gen_random_uuid(),'date',(now() at time zone 'Australia/Perth')::date))->>'id';
 if not exists(select 1 from public.wealth_snapshot where id=snapshot_id and incomplete and liabilities=1000) then raise exception 'FAIL incomplete snapshot'; end if;
 rejected:=false;
 begin perform public.wealth_save_liability(owner_id,command); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL duplicate linked debt'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_id,jsonb_build_object('action','liability.payment','id',loan_id,'requestId',gen_random_uuid(),'principal',10,'interest',0,'fees',0,'date',current_date)); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected or exists(select 1 from public.liability_payment where "user"=owner_id) then raise exception 'FAIL bank payment double count guard'; end if;
 update public.redbark_balance set payload='{"current":{"amount":15000,"currency":"aud"},"currency":"aud","freshness":"fresh"}' where user_redbark_id=integration_id and redbark_balance.account_id=v_account_id;
 state:=public.wealth_state(owner_id);
 if (state->'summary'->>'liabilities')::numeric<>0 or (state->'summary'->>'assets')::numeric<>150 then raise exception 'FAIL overpaid credit preserved'; end if;
 update public.redbark_balance set deleted_at=now() where user_redbark_id=integration_id and redbark_balance.account_id=v_account_id;
 state:=public.wealth_state(owner_id);
 if state->'liabilities'->0->>'effectiveBalance' is not null or (state->'summary'->>'missingBalances')::int<>1 then raise exception 'FAIL missing bank balance is unknown'; end if;
 perform public.wealth_save_liability(owner_id,command||'{"balanceSource":"manual"}',loan_id);
 state:=public.wealth_state(owner_id);
 if (state->'summary'->>'liabilities')::numeric<>123.45 then raise exception 'FAIL manual source'; end if;
 command:=jsonb_build_object('action','investment.trade','requestId',gen_random_uuid(),'symbol','TEST','name','Test','type','etf','currency','AUD','side','buy','units',1,'price',1,'fees',0,'date',current_date);
 perform public.wealth_command(owner_id,command);
 for command in select command||jsonb_build_object('requestId',gen_random_uuid())||v from (values('{"side":"sell","units":1.000000004}'::jsonb),('{"side":"buy","price":1.000000004}'::jsonb),('{"side":"buy","units":0.000000001}'::jsonb)) t(v) loop
  rejected:=false;
  begin perform public.wealth_command(owner_id,command); exception when sqlstate 'P0001' then rejected:=true; end;
  if not rejected then raise exception 'FAIL precision loss rejected'; end if;
 end loop;
 if (select count(*) from public.trade where "user"=owner_id)<>1 or (select units from public.holding where "user"=owner_id)<>1 then raise exception 'FAIL rejected precision leaves no financial changes'; end if;
end $$;
rollback;

