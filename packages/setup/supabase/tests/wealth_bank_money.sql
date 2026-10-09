-- Requires 20261009110000_domain_table_names.sql; public wealth RPCs remain unchanged.
begin;
set local role service_role;
do $$ declare
 owner_a text:='wealth-money-'||gen_random_uuid(); owner_b text:='wealth-money-'||gen_random_uuid();
 integration_a text; integration_b text; linked_account text; account_id text; debt_id text; item record; state jsonb; summary jsonb; snapshot jsonb; rejected boolean;
begin
 insert into public."User"(id,email,username) values(owner_a,owner_a||'@invalid.test',owner_a),(owner_b,owner_b||'@invalid.test',owner_b);
 insert into public.user_redbark("user",account_id) values(owner_a,owner_a) returning id into integration_a;
 insert into public.user_redbark("user",account_id) values(owner_b,owner_b) returning id into integration_b;
 for item in select * from (values('positive','aud',10050::numeric),('negative','aud',-1018::numeric),('yen','jpy',1234::numeric),('dinar','kwd',1234::numeric),('unknown','XXX',500::numeric)) t(name,currency,amount) loop
  account_id:='wealth-account-'||gen_random_uuid();
  insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(account_id,owner_a,integration_a,item.name,'transaction',item.currency);
  insert into public.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(integration_a,account_id,jsonb_build_object('current',jsonb_build_object('amount',item.amount,'currency',item.currency),'currency',item.currency,'freshness','fresh'),now(),now());
 end loop;
 linked_account:='wealth-account-'||gen_random_uuid();
 insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(linked_account,owner_a,integration_a,'Linked loan','loan','aud');
 insert into public.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(integration_a,linked_account,'{"current":{"amount":-100000,"currency":"aud"},"currency":"aud","freshness":"fresh"}',now(),now());
 debt_id:=public.wealth_save_liability(owner_a,jsonb_build_object('name','Manual linked debt','type','personal','currency','AUD','startBalance',123.45,'currentBalance',123.45,'interestRate',0,'minimumPayment',0,'frequency','month','linkedAccountId',linked_account));
 -- The cache FK rejects another user's integration; legitimate foreign rows stay invisible.
 account_id:='wealth-account-'||gen_random_uuid();
 rejected:=false;
 begin insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(account_id,owner_a,integration_b,'Wrong integration','transaction','AUD'); exception when foreign_key_violation then rejected:=true; end;
 if not rejected then raise exception 'FAIL cached integration owner FK'; end if;
 insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(account_id,owner_b,integration_b,'Foreign account','transaction','AUD');
 insert into public.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(integration_b,account_id,'{"current":{"amount":99999999,"currency":"AUD"},"currency":"AUD","freshness":"fresh"}',now(),now());
 state:=public.wealth_state(owner_a);
 if jsonb_array_length(state->'accounts')<>6 then raise exception 'FAIL integration ownership scope'; end if;
 if not exists(select 1 from jsonb_array_elements(state->'accounts') a where a->>'name'='negative' and (a->>'balance')::numeric=-10.18 and a->>'currency'='AUD') then raise exception 'FAIL AUD major units'; end if;
 if not exists(select 1 from jsonb_array_elements(state->'accounts') a where a->>'name'='yen' and (a->>'balance')::numeric=1234) then raise exception 'FAIL JPY zero exponent'; end if;
 if not exists(select 1 from jsonb_array_elements(state->'accounts') a where a->>'name'='dinar' and (a->>'balance')::numeric=1.234) then raise exception 'FAIL KWD three exponent'; end if;
 if public.wealth_bank_major(12345,'CLF')<>1.2345 or public.wealth_bank_major(500,'XXX') is not null or public.wealth_bank_major(1.5,'AUD') is not null or public.wealth_bank_major('NaN','AUD') is not null then raise exception 'FAIL unsupported/malformed currencies'; end if;
 summary:=state->'summary';
 if (summary->>'assets')::numeric<>100.5 or (summary->>'liabilities')::numeric<>133.63 or (summary->>'missingBalances')::int<>1 or summary->'excludedCurrencies'<>'["JPY","KWD","XXX"]'::jsonb then raise exception 'FAIL bank totals and de-duplication: %',summary; end if;
 snapshot:=public.wealth_command(owner_a,jsonb_build_object('action','snapshot.create','requestId',gen_random_uuid(),'date',(now() at time zone 'Australia/Perth')::date));
 if not exists(select 1 from public.wealth_snapshot where id=snapshot->>'id' and assets=100.5 and liabilities=133.63) then raise exception 'FAIL snapshot monetary units'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_a,jsonb_build_object('action','snapshot.create','requestId',gen_random_uuid(),'date',((now() at time zone 'Australia/Perth')::date+1))); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL future snapshot'; end if;
end $$;
rollback;
