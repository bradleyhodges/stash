-- Requires 20261009110000_domain_table_names.sql; public wealth RPCs remain unchanged.
-- Synthetic users only. Everything, including test records and requests, is rolled back.
begin;
set local role service_role;
do $$
declare
 owner_a text:='wealth-test-'||gen_random_uuid()::text;
 owner_b text:='wealth-test-'||gen_random_uuid()::text;
 result jsonb; retry jsonb; command jsonb; asset_id text; debt_id text; foreign_debt text; holding_id text; super_id text;
 before_count bigint; rejected boolean; state jsonb; today text:=current_date::text;
 debt jsonb:='{"name":"Test debt","type":"personal","currency":"AUD","startBalance":1000,"currentBalance":1000,"interestRate":5,"minimumPayment":50,"frequency":"month","linkedAccountId":null}';
 asset jsonb; loan_count bigint;
begin
 insert into public."User"(id,email,username) values(owner_a,owner_a||'@invalid.test',owner_a),(owner_b,owner_b||'@invalid.test',owner_b);
 asset:=jsonb_build_object('kind','property','name','Test home','currency','AUD','purchaseValue',2000,'currentValue',2000,'valuationDate',today,'isPrimaryResidence',true);
 command:=jsonb_build_object('action','asset.create','requestId',gen_random_uuid(),'asset',asset,'finance',jsonb_build_object('mode','new','liability',debt));
 result:=public.wealth_command(owner_a,command); asset_id:=result->>'id';
 retry:=public.wealth_command(owner_a,command);
 if result<>retry or (select count(*) from public.property where "user"=owner_a)<>1 or (select count(*) from public.liability where "user"=owner_a)<>1 then raise exception 'FAIL asset retry'; end if;
 select loan1_linked_liability into debt_id from public.property where id=asset_id;
 if debt_id is null then raise exception 'FAIL inline debt link'; end if;
 -- A failed asset creation must roll back the new liability as well.
 select count(*) into before_count from public.liability where "user"=owner_a;
 rejected:=false;
 begin
  perform public.wealth_command(owner_a,jsonb_build_object('action','asset.create','requestId',gen_random_uuid(),'asset',asset||'{"currentValue":-1}'::jsonb,'finance',jsonb_build_object('mode','new','liability',debt)));
 exception when check_violation then rejected:=true; end;
 if not rejected or (select count(*) from public.liability where "user"=owner_a)<>before_count then raise exception 'FAIL atomic inline asset'; end if;
 foreign_debt:=public.wealth_save_liability(owner_b,debt);
 rejected:=false;
 begin
  perform public.wealth_command(owner_a,jsonb_build_object('action','asset.create','requestId',gen_random_uuid(),'asset',asset,'finance',jsonb_build_object('mode','existing','liabilityIds',jsonb_build_array(foreign_debt))));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL cross-owner linked debt'; end if;
 -- Direct service writes also encounter the ownership trigger.
 rejected:=false;
 begin update public.property set loan2_linked_liability=foreign_debt where id=asset_id;
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL direct cross-owner asset link'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_b,jsonb_build_object('action','asset.value','requestId',gen_random_uuid(),'id',asset_id,'kind','property','value',3000,'date',today));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL cross-owner valuation'; end if;

 command:=jsonb_build_object('action','liability.payment','requestId',gen_random_uuid(),'id',debt_id,'principal',100,'interest',10,'fees',2,'date',today);
 result:=public.wealth_command(owner_a,command); retry:=public.wealth_command(owner_a,command);
 if result<>retry or (select current_balance from public.liability where id=debt_id)<>900 or (select count(*) from public.liability_payment where "user"=owner_a)<>1 then raise exception 'FAIL payment retry'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_a,command||'{"principal":101}'::jsonb);
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL request key reuse'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_a,command||jsonb_build_object('requestId',gen_random_uuid(),'principal',901));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected or (select current_balance from public.liability where id=debt_id)<>900 then raise exception 'FAIL overpayment'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_b,command||jsonb_build_object('requestId',gen_random_uuid()));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL cross-owner payment'; end if;

 command:=jsonb_build_object('action','investment.trade','requestId',gen_random_uuid(),'symbol','TEST','name','Test holding','type','etf','currency','AUD','side','buy','units',2.5,'price',10,'fees',1,'date',today);
 result:=public.wealth_command(owner_a,command); retry:=public.wealth_command(owner_a,command);
 select id into holding_id from public.holding where "user"=owner_a;
 if result<>retry or (select units from public.holding where id=holding_id)<>2.5 then raise exception 'FAIL trade retry'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_a,command||jsonb_build_object('requestId',gen_random_uuid(),'side','sell','units',3));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected or (select units from public.holding where id=holding_id)<>2.5 then raise exception 'FAIL oversell'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_a,command||jsonb_build_object('requestId',gen_random_uuid(),'date',(current_date-1)::text));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL trade chronology'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_b,command||jsonb_build_object('requestId',gen_random_uuid(),'holdingId',holding_id));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL cross-owner holding'; end if;
 perform public.wealth_command(owner_a,command||jsonb_build_object('requestId',gen_random_uuid(),'side','sell','units',0.5));
 if (select units from public.holding where id=holding_id)<>2 then raise exception 'FAIL fractional sale'; end if;
 result:=public.wealth_command(owner_a,jsonb_build_object('action','super.create','requestId',gen_random_uuid(),'account',jsonb_build_object('name','Test super','currency','AUD','balance',500,'balanceDate',today))); super_id:=result->>'id';
 command:=jsonb_build_object('action','super.contribution','requestId',gen_random_uuid(),'accountId',super_id,'type','employer','amount',100,'tax',15,'date',today);
 result:=public.wealth_command(owner_a,command); retry:=public.wealth_command(owner_a,command);
 if result<>retry or (select balance from public.super_account where id=super_id)<>500 or (select count(*) from public.super_contribution where "user"=owner_a)<>1 then raise exception 'FAIL ledger-only super contribution'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_b,command||jsonb_build_object('requestId',gen_random_uuid()));
 exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL cross-owner super'; end if;
 rejected:=false;
 begin perform public.wealth_command(owner_a,command||jsonb_build_object('requestId',gen_random_uuid(),'tax',101));
 exception when check_violation then rejected:=true; end;
 if not rejected then raise exception 'FAIL contribution tax'; end if;

 perform public.wealth_command(owner_a,jsonb_build_object('action','asset.create','requestId',gen_random_uuid(),'asset',asset||'{"kind":"other","name":"Foreign asset","currency":"USD","currentValue":100,"isPrimaryResidence":false}'::jsonb,'finance','{"mode":"outright"}'::jsonb));
 state:=public.wealth_state(owner_a,1,1);
 if jsonb_array_length(state->'assets')<>1 or (state->'pagination'->'assets'->>'total')::int<>2 or not (state->'pagination'->'assets'->>'hasMore')::boolean then raise exception 'FAIL explicit pagination'; end if;
 if (state->'summary'->>'assets')::numeric<>2020 or (state->'summary'->>'liabilities')::numeric<>900 or (state->'summary'->>'super')::numeric<>500 or (state->'summary'->>'netWorth')::numeric<>1620 or state->'summary'->'excludedCurrencies'<>'["USD"]'::jsonb then raise exception 'FAIL full currency-aware summary: %',state->'summary'; end if;
 if jsonb_array_length(public.wealth_state(owner_b)->'assets')<>0 then raise exception 'FAIL owner-filtered state'; end if;
 rejected:=false;
 begin perform public.wealth_state('missing-owner'); exception when sqlstate 'P0001' then rejected:=true; end;
 if not rejected then raise exception 'FAIL missing user'; end if;
 if has_function_privilege('anon','public.wealth_command(text,jsonb)','execute') or has_function_privilege('authenticated','public.wealth_state(text,integer,integer)','execute') or has_table_privilege('anon','public.budget','select') then raise exception 'FAIL browser privileges'; end if;
 if not has_function_privilege('service_role','public.wealth_command(text,jsonb)','execute') then raise exception 'FAIL service role grant'; end if;
end $$;
rollback;
