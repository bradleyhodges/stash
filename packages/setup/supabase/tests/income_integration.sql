-- Run against installed income migration. No existing user/provider records are changed.
begin;
set local role service_role;
do $$ declare
 owner_a text:='income-test-'||gen_random_uuid(); owner_b text:='income-test-'||gen_random_uuid(); bank_a text; bank_b text;
 acc_a text:='income-account-'||gen_random_uuid(); acc_b text:='income-account-'||gen_random_uuid(); acc_usd text:='income-usd-'||gen_random_uuid();
 shared_id text; job_id text; foreign_job text; property_id text; rental_id text; result jsonb; command jsonb; state jsonb; receipts jsonb; data jsonb; source jsonb; rejected boolean; before_payload jsonb; old_employer text;
 job jsonb:='{"employer":{"legalName":"Synthetic Employer","abn":null,"domain":"example.test"},"type":"full","status":"employed","startDate":"2026-01-01","resignDate":null,"endDate":null,"annualSalary":120000.25,"netPay":3200.10,"currency":"AUD","payFrequency":"2w","payDayOfWeek":0,"payDayOfMonth":null,"secondPayDayOfMonth":null,"annualBonusAmount":null,"annualBonusPercent":null,"bonusFrequency":null,"superPercent":12,"claimTaxFreeThreshold":true,"linkedAccountId":null}';
 i integer;
begin
 insert into public."User"(id,email,username) values(owner_a,owner_a||'@invalid.test',owner_a),(owner_b,owner_b||'@invalid.test',owner_b);
 insert into public.user_redbark("user",account_id) values(owner_a,owner_a) returning id into bank_a;
 insert into public.user_redbark("user",account_id) values(owner_b,owner_b) returning id into bank_b;
 insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(acc_a,owner_a,bank_a,'Synthetic AUD','transaction','aud'),(acc_usd,owner_a,bank_a,'Synthetic USD','transaction','usd'),(acc_b,owner_b,bank_b,'Foreign','transaction','aud');
 job:=job||jsonb_build_object('linkedAccountId',acc_a);
 command:=jsonb_build_object('requestId',gen_random_uuid(),'action','employment.create','employment',job);result:=public.income_command(owner_a,command);job_id:=result->>'id';
 if public.income_command(owner_a,command)<>result or (select count(*) from public.employment where "user"=owner_a)<>1 then raise exception 'FAIL employment replay'; end if;
 rejected:=false;begin perform public.income_command(owner_a,command||jsonb_build_object('employment',job||'{"netPay":3300}'::jsonb));exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected then raise exception 'FAIL replay conflict';end if;
 rejected:=false;begin perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.create','employment',job||jsonb_build_object('linkedAccountId',acc_b)));exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected or (select count(*) from public.employment where "user"=owner_a)<>1 or (select count(*) from public.employer where "user"=owner_a)<>1 then raise exception 'FAIL foreign bank and atomic employer';end if;
 rejected:=false;begin perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.create','employment',job||'{"netPay":0.001}'::jsonb));exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected then raise exception 'FAIL cents precision';end if;
 rejected:=false;begin perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.update','id',job_id,'employment',job||jsonb_build_object('linkedAccountId',acc_usd)));exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected then raise exception 'FAIL bank currency';end if;
 foreign_job:=public.income_command(owner_b,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.create','employment',job||'{"linkedAccountId":null}'::jsonb))->>'id';
 rejected:=false;begin perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.archive','id',foreign_job));exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected then raise exception 'FAIL foreign job archive';end if;
 insert into public.employer(legal_name,au_abn,domain) values('Legacy Shared','12345678901','legacy.test') returning id into shared_id;
 update public.employment set employer=shared_id where id=job_id;
 update public.employment set employer=shared_id where id=foreign_job;
 job:=job||jsonb_build_object('employer',jsonb_build_object('id',shared_id,'legalName','Owned Copy','abn','12345678901','domain','owned.test'));
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.update','id',job_id,'employment',job));
 if (select legal_name from public.employer where id=shared_id)<>'Legacy Shared' or (select employer from public.employment where id=foreign_job)<>shared_id or (select employer from public.employment where id=job_id)=shared_id then raise exception 'FAIL shared employer copy on write';end if;
 state:=public.income_state(owner_a);if state->'employments'->0->'employer'->>'domain'<>'owned.test' or state::text like '%stripe_api_key%' then raise exception 'FAIL nested safe employer';end if;
 property_id:=public.wealth_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','asset.create','asset',jsonb_build_object('kind','property','name','Synthetic rental','currency','AUD','purchaseValue',2000,'currentValue',2000,'valuationDate',current_date,'isPrimaryResidence',false),'finance','{"mode":"outright"}'::jsonb))->>'id';
 data:=jsonb_build_object('name','Rent','propertyId',property_id,'amount',500,'currency','AUD','frequency','week','startDate','2026-01-01','endDate',null,'nextDue','2026-10-09','linkedAccountId',acc_a);
 rental_id:=public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','rental.create','rental',data))->>'id';
 update public.property set deleted_at=now() where id=property_id;
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','rental.archive','id',rental_id));
 if (select deleted_at from public.rental_income where id=rental_id) is null then raise exception 'FAIL archived property rental archive';end if;
 -- Original provider payload remains immutable throughout classification.
 insert into public.redbark_transaction(user_redbark_id,account_id,id,payload,observed_at,changed_at) values
 (bank_a,acc_a,'payroll','{"amount":{"amount":10000,"currency":"aud"},"description":"PAYROLL","status":"posted","date":"2026-10-01T20:00:00Z"}',now(),now()),
 (bank_a,acc_a,'second','{"amount":{"amount":5000,"currency":"aud"},"description":"Other income","status":"posted","date":"2026-10-02"}',now(),now()),
 (bank_a,acc_a,'pending','{"amount":{"amount":99900,"currency":"aud"},"description":"Pending","status":"pending","date":"2026-10-02"}',now(),now()),
 (bank_a,acc_a,'negative','{"amount":{"amount":-99900,"currency":"aud"},"description":"Expense","status":"posted","date":"2026-10-02"}',now(),now()),
 (bank_a,acc_usd,'usd','{"amount":{"amount":10000,"currency":"usd"},"description":"PAYROLL","status":"posted","date":"2026-10-02"}',now(),now()),
 (bank_b,acc_b,'foreign','{"amount":{"amount":90000,"currency":"aud"},"description":"PAYROLL","status":"posted","date":"2026-10-02"}',now(),now());
 select payload into before_payload from public.redbark_transaction where user_redbark_id=bank_a and id='payroll';
 insert into public.income_rule("user",name,provider,field,match,pattern,target_type,target_id) values(owner_a,'First','bank','description','contains','payroll','employment',job_id),(owner_a,'Second','bank','description','exact','payroll','employment',job_id);
 receipts:=public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD',1,1);
 if (receipts->'pagination'->>'total')::int<>2 or jsonb_array_length(receipts->'receipts')<>1 or (receipts->'totals'->0->>'received')::numeric<>150 then raise exception 'FAIL complete totals ownership Perth and posted positive filter';end if;
 select r into data from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02')->'receipts') r where r->'source'->>'transactionId'='payroll';
 if data->>'classification'<>'ambiguous' or data->'target'<>'null'::jsonb then raise exception 'FAIL automatic ambiguity';end if;
 source:=jsonb_build_object('provider','bank','connectionId',bank_a,'accountId',acc_a,'transactionId','payroll');
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','receipt.assign','source',source,'target',jsonb_build_object('type','employment','id',job_id)));
 select r into data from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02')->'receipts') r where r->'source'->>'transactionId'='payroll';if data->>'classification'<>'manual' then raise exception 'FAIL manual precedence';end if;
 rejected:=false;begin perform public.income_command(owner_b,jsonb_build_object('requestId',gen_random_uuid(),'action','receipt.clear','source',source));exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL cross owner source clear';end if;
 rejected:=false;begin perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','receipt.assign','source',source||jsonb_build_object('accountId',acc_usd,'transactionId','usd'),'target',jsonb_build_object('type','employment','id',job_id)));exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL manual target currency/account';end if;
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','receipt.assign','source',source,'target','{"type":"ignore"}'::jsonb));
 if (public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD')->'totals'->0->>'received')::numeric<>50 then raise exception 'FAIL ignore excluded totals';end if;
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','receipt.clear','source',source));
 if (select payload from public.redbark_transaction where user_redbark_id=bank_a and id='payroll')<>before_payload then raise exception 'FAIL immutable original cache';end if;
 select r into data from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','USD')->'receipts') r where r->'source'->>'transactionId'='usd';
 if data->>'classification'<>'unassigned' or jsonb_array_length(data->'matchingRuleIds')<>0 then raise exception 'FAIL automatic target currency isolation';end if;
 -- Bank-native transfer categories are excluded until an explicit manual nontransfer override.
 insert into public.redbark_category(user_redbark_id,id,payload,observed_at,changed_at) values(bank_a,'transfer-category','{"name":"Internal Transfer"}',now(),now());
 insert into public.redbark_transaction(user_redbark_id,account_id,id,payload,category_id,observed_at,changed_at) values(bank_a,acc_a,'bank-transfer','{"amount":{"amount":7500,"currency":"aud"},"description":"Savings movement","status":"posted","date":"2026-10-02"}','transfer-category',now(),now());
 if exists(select 1 from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD')->'receipts') r where r->'source'->>'transactionId'='bank-transfer') then raise exception 'FAIL bank category transfer exclusion';end if;
 perform public.stash_annotate_transaction(owner_a,bank_a,acc_a,'bank-transfer','Income','',false);
 if not exists(select 1 from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD')->'receipts') r where r->'source'->>'transactionId'='bank-transfer') then raise exception 'FAIL manual category override';end if;
 perform public.stash_annotate_transaction(owner_a,bank_a,acc_a,'bank-transfer','Transfer','',true);
 -- Transaction-page transfer annotations and rules take the same precedence here.
 perform public.stash_save_rule(owner_a,gen_random_uuid(),'Payout','Other income','Transfers','income',true,true);
 if (public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD')->'pagination'->>'total')::int<>1 then raise exception 'FAIL transaction rule transfer exclusion';end if;
 perform public.stash_annotate_transaction(owner_a,bank_a,acc_a,'second','Income','',false);
 if (public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD')->'pagination'->>'total')::int<>2 then raise exception 'FAIL explicit nontransfer annotation precedence';end if;
 perform public.stash_annotate_transaction(owner_a,bank_a,acc_a,'second','Transfer','',true);
 if (public.income_receipts(owner_a,'2026-10-02','2026-10-02','bank','AUD')->'pagination'->>'total')::int<>1 then raise exception 'FAIL explicit transfer annotation';end if;
 -- Supplemental references remain available past the first 100 choice records.
 select employer into old_employer from public.employment where id=job_id;
 insert into public.employment(id,"user",employer,type,status,start_date,pay_frequency,pay_currency,linked_pay_account) values('000-selected-'||owner_a,owner_a,old_employer,'full','employed','2026-01-01','2w','AUD',acc_a);
 for i in 1..101 loop insert into public.employment(id,"user",employer,type,status,start_date,pay_frequency,pay_currency) values('zzz-fixture-'||owner_a||'-'||lpad(i::text,3,'0'),owner_a,old_employer,'full','employed','2026-01-01','2w','AUD');end loop;
 insert into public.income_rule(id,"user",name,provider,field,match,pattern,target_type,target_id) values('zzz-selected-rule-'||owner_a,owner_a,'Selected old job','bank','description','exact','unique','employment','000-selected-'||owner_a);
 for i in 1..101 loop insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values('zzz-account-'||owner_a||'-'||lpad(i::text,3,'0'),owner_a,bank_a,'Paged choice','transaction','aud');end loop;
 state:=public.income_state(owner_a,1,100);
 if jsonb_array_length(state->'employments')<>100 or not exists(select 1 from jsonb_array_elements(state->'references'->'employments') e where e->>'id'='000-selected-'||owner_a and e->'employer'->>'id'=old_employer) then raise exception 'FAIL bounded supplemental target and nested employer';end if;
 if exists(select 1 from jsonb_array_elements(state->'accounts') a where a->>'id'=acc_a) or not exists(select 1 from jsonb_array_elements(state->'references'->'accounts') a where a->>'id'=acc_a) then raise exception 'FAIL selected account retained outside first hundred options';end if;
 insert into public.income_rule(id,"user",name,provider,field,match,pattern,account_id,target_type) values('archive-rule-'||owner_a,owner_a,'Archive scoped bank','bank','description','exact','other',acc_a,'transfer');
 update public.redbark_account set deleted_at=now() where id=acc_a;
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','employment.archive','id',job_id));
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','rule.archive','id','archive-rule-'||owner_a));
 if (select deleted_at from public.employment where id=job_id) is null or (select deleted_at from public.income_rule where id='archive-rule-'||owner_a) is null then raise exception 'FAIL removed-bank dependent archive';end if;
 if has_table_privilege('authenticated','public.employment','select') or has_table_privilege('anon','public.user_preferences','select') or has_function_privilege('authenticated','public.income_command(text,jsonb)','execute') then raise exception 'FAIL browser access';end if;
end $$;
rollback;
