-- Synthetic credentials are inert test envelopes; provider secrets are never read or emitted.
begin;
set local role service_role;
do $$ declare
 owner_a text:='stripe-test-'||gen_random_uuid(); owner_b text:='stripe-test-'||gen_random_uuid();
 conn uuid; test_conn uuid; foreign_conn uuid; token uuid; cutoff bigint; claimed jsonb; row_data jsonb; metadata jsonb; result jsonb; data jsonb; job_id text; rejected boolean; i integer;
begin
 insert into public."User"(id,email,username) values(owner_a,owner_a||'@invalid.test',owner_a),(owner_b,owner_b||'@invalid.test',owner_b);
 if public.stripe_major(500,'ISK')<>5 or public.stripe_major(500,'UGX')<>5 or public.stripe_major(500,'MGA')<>500 or public.stripe_major(1045,'HUF')<>10.45 or public.stripe_major(80045,'TWD')<>800.45 or public.stripe_major(500,'JPY')<>500 or public.stripe_major(1234,'AUD')<>12.34 or public.stripe_major(-50,'UGX')<>-0.5 or public.stripe_major(500,'ZZZ') is not null then raise exception 'FAIL Stripe provider denominations';end if;
 if public.income_receipt_date('2026-10-01T20:00:00Z')<>'2026-10-02'::date or public.income_receipt_date('2026-10-01')<>'2026-10-01'::date or public.income_receipt_date('not a date') is not null then raise exception 'FAIL receipt date timezone';end if;
 conn:=public.stripe_connect(owner_a,'acct_SYNTHETICA','Synthetic live',true,'stash:v1:synthetic-inert-envelope');
 if public.stripe_connect(owner_a,'acct_SYNTHETICA','Renamed live',true,'stash:v1:synthetic-inert-envelope')<>conn then raise exception 'FAIL connection upsert identity';end if;
 foreign_conn:=public.stripe_connect(owner_b,'acct_SYNTHETICB','Foreign',true,'stash:v1:synthetic-inert-envelope');
 -- Ensure claim's bounded oldest-due choice is our fixture, without editing other users.
 update public.stripe_connection set next_sync_at='1970-01-01' where id=conn;
 claimed:=public.stripe_claim(1);if jsonb_array_length(claimed)<>1 or (claimed->0->>'id')::uuid<>conn then raise exception 'FAIL claim ordering';end if;
 token:=(claimed->0->>'lease_token')::uuid;cutoff:=(claimed->0->>'sync_until')::bigint;
 if cutoff<>floor(extract(epoch from now()))::bigint or (claimed->0->>'lease_until')::timestamptz<=now() then raise exception 'FAIL cycle cutoff lease';end if;
 row_data:='{"id":"txn_charge","date":"2026-10-01T20:00:00Z","amount":10000,"fee":300,"net":9700,"currency":"aud","status":"available","type":"charge","reporting_category":"charge","source_id":"ch_test","customer_id":"cus_ABC","description":"Synthetic charge","metadata":{"InvoiceID":"CaseSensitive"}}';
 rejected:=false;begin perform public.stripe_checkpoint(conn,gen_random_uuid(),jsonb_build_array(row_data),'txn_charge',false);exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected or exists(select 1 from public.stripe_transaction where connection_id=conn) then raise exception 'FAIL wrong lease fenced';end if;
 rejected:=false;begin perform public.stripe_checkpoint(conn,token,'[]'::jsonb,null,false);exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL incomplete null cursor';end if;
 rejected:=false;begin perform public.stripe_checkpoint(conn,token,'[]'::jsonb,'cursor',true);exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL complete nonnull cursor';end if;
 perform public.stripe_checkpoint(conn,token,jsonb_build_array(row_data),'txn_charge',false);
 if (select sync_until from public.stripe_connection where id=conn)<>cutoff or (select sync_cursor from public.stripe_connection where id=conn)<>'txn_charge' or (select currency from public.stripe_transaction where connection_id=conn and id='txn_charge')<>'AUD' then raise exception 'FAIL incomplete atomic checkpoint';end if;
 perform public.stripe_checkpoint(conn,token,jsonb_build_array(row_data||'{"id":"txn_pending","status":"pending"}'::jsonb,row_data||'{"id":"txn_refund","amount":-2000,"fee":-50,"net":-1950,"type":"payment_failure_refund","customer_id":null}'::jsonb,row_data||'{"id":"txn_reversal","amount":-1000,"fee":0,"net":-1000,"type":"payment_reversal"}'::jsonb,row_data||'{"id":"txn_fee","amount":-100,"fee":0,"net":-100,"type":"stripe_fee","customer_id":null}'::jsonb,row_data||'{"id":"txn_payout","type":"payout"}'::jsonb,row_data||'{"id":"txn_transfer","type":"transfer"}'::jsonb),null,true);
 if (select lease_token from public.stripe_connection where id=conn)<>token or (select sync_until from public.stripe_connection where id=conn) is not null or (select sync_from from public.stripe_connection where id=conn)<>greatest(0,cutoff-604800) then raise exception 'FAIL completed cycle retains refresh lease and overlap';end if;
 perform public.stripe_refresh_pending(conn,token,jsonb_build_array(row_data||'{"id":"txn_pending","status":"available"}'::jsonb));
 if (select status from public.stripe_transaction where connection_id=conn and id='txn_pending')<>'available' then raise exception 'FAIL pending refresh after checkpoint';end if;
 perform public.stripe_refresh_pending(conn,token,jsonb_build_array(row_data||'{"id":"txn_pending","status":"pending"}'::jsonb));
 if (select status from public.stripe_transaction where connection_id=conn and id='txn_pending')<>'available' then raise exception 'FAIL settled row cannot regress by pending refresh';end if;
 rejected:=false;begin perform public.stripe_refresh_pending(conn,token,jsonb_build_array(row_data||'{"id":"missing"}'::jsonb));exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL missing pending row';end if;
 rejected:=false;begin perform public.stripe_checkpoint(conn,token,jsonb_build_array(row_data||'{"id":"atomic-valid"}'::jsonb,row_data||'{"id":"atomic-invalid","amount":1.5}'::jsonb),null,true);exception when sqlstate 'P0001' then rejected:=true;end;
 if not rejected or exists(select 1 from public.stripe_transaction where connection_id=conn and id='atomic-valid') then raise exception 'FAIL atomic invalid integer batch';end if;
 select jsonb_object_agg('key'||n,'value') into metadata from generate_series(1,50) n;
 perform public.stripe_checkpoint(conn,token,jsonb_build_array(row_data||jsonb_build_object('id','metadata50','status','pending','metadata',metadata)),null,true);
 rejected:=false;begin perform public.stripe_checkpoint(conn,token,jsonb_build_array(row_data||jsonb_build_object('id','metadata51','metadata',metadata||'{"extra":"value"}'::jsonb)),null,true);exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL metadata bounded fifty pairs';end if;
 rejected:=false;begin perform public.stripe_checkpoint(conn,token,(select jsonb_agg(row_data) from generate_series(1,201)),null,true);exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL maximum cache batch';end if;
 rejected:=false;begin perform public.stripe_refresh_pending(conn,token,jsonb_build_array(row_data,row_data));exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL one pending refresh maximum';end if;
 rejected:=false;begin perform public.stripe_claim(6);exception when invalid_parameter_value then rejected:=true;end;if not rejected then raise exception 'FAIL maximum claim batch';end if;
 -- Live/test cached totals are separate, and provider native payouts/transfers/pending are excluded.
 insert into public.stripe_connection("user",account_id,name,livemode) values(owner_a,'acct_SYNTHETICA','Synthetic test',false) returning id into test_conn;
 insert into public.stripe_transaction(connection_id,"user",id,date,amount,fee,net,currency,status,type,reporting_category,description,metadata) values(test_conn,owner_a,'txn_test','2026-10-01T20:00:00Z',90000,0,90000,'AUD','available','charge','charge','Test mode','{}'),(conn,owner_a,'txn_usd','2026-10-01T20:00:00Z',10000,0,10000,'USD','available','payment','charge','USD separate','{}');
 result:=public.income_receipts(owner_a,'2026-10-02','2026-10-02','stripe','AUD',1,1,'live');
 if (result->'pagination'->>'total')::int<>5 or jsonb_array_length(result->'receipts')<>1 or (result->'totals'->0->>'received')::numeric<>200 or (result->'totals'->0->>'refunds')::numeric<>30 or (result->'totals'->0->>'fees')::numeric<>6.5 or (result->'totals'->0->>'net')::numeric<>163.5 then raise exception 'FAIL settled signed complete Stripe totals';end if;
 if (public.income_receipts(owner_a,'2026-10-02','2026-10-02','stripe','AUD',1,100,'test')->'totals'->0->>'received')::numeric<>900 then raise exception 'FAIL test mode separation';end if;
 if (public.income_receipts(owner_b,'2026-10-02','2026-10-02','stripe','AUD')->'pagination'->>'total')::int<>0 then raise exception 'FAIL Stripe receipt owner isolation';end if;
 insert into public.employer("user",legal_name) values(owner_a,'Stripe job');
 insert into public.employment("user",employer,type,status,start_date,pay_frequency,pay_currency) select owner_a,id,'full','employed','2026-01-01','2w','AUD' from public.employer where "user"=owner_a returning id into job_id;
 -- Saving a scoped Stripe rule exercises the PL/pgSQL variable-name regression.
 perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','rule.create','rule',jsonb_build_object('name','Customer exact','provider','stripe','field','customerId','metadataKey',null,'match','exact','pattern','cus_ABC','connectionId',conn,'accountId','acct_SYNTHETICA','target',jsonb_build_object('type','employment','id',job_id),'enabled',true)));
 insert into public.income_rule("user",name,provider,field,match,pattern,target_type,target_id) values(owner_a,'Different case','stripe','customerId','exact','cus_abc','employment',job_id);
 select r into data from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02','stripe','AUD')->'receipts') r where r->'source'->>'transactionId'='txn_charge';
 if data->>'classification'<>'automatic' or jsonb_array_length(data->'matchingRuleIds')<>1 then raise exception 'FAIL customer case sensitive exact matcher';end if;
 insert into public.income_rule("user",name,provider,field,metadata_key,match,pattern,target_type,target_id) values(owner_a,'Metadata case','stripe','metadata','InvoiceID','exact','casesensitive','employment',job_id);
 select r into data from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02','stripe','AUD')->'receipts') r where r->'source'->>'transactionId'='txn_charge';
 if data->>'classification'<>'automatic' then raise exception 'FAIL metadata case sensitive values';end if;
 update public.income_rule set pattern='CaseSensitive' where "user"=owner_a and name='Metadata case';
 select r into data from jsonb_array_elements(public.income_receipts(owner_a,'2026-10-02','2026-10-02','stripe','AUD')->'receipts') r where r->'source'->>'transactionId'='txn_charge';
 if data->>'classification'<>'ambiguous' then raise exception 'FAIL Stripe match ambiguity';end if;
 rejected:=false;begin perform public.income_command(owner_a,jsonb_build_object('requestId',gen_random_uuid(),'action','receipt.assign','source',jsonb_build_object('provider','stripe','connectionId',conn,'transactionId','txn_usd'),'target',jsonb_build_object('type','employment','id',job_id)));exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL Stripe target currency isolation';end if;
 perform public.stripe_release(conn,token);
 if (select lease_token from public.stripe_connection where id=conn) is not null then raise exception 'FAIL lease release';end if;
 perform public.stripe_release(conn,token);
 -- A stale release must not clear a replacement lease; failure uses only safe codes.
 update public.stripe_connection set lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes' where id=conn returning lease_token into token;
 perform public.stripe_release(conn,gen_random_uuid());if (select lease_token from public.stripe_connection where id=conn)<>token then raise exception 'FAIL stale release fences newer worker';end if;
 perform public.stripe_fail(conn,token,'raw secret error');if (select last_error_code from public.stripe_connection where id=conn)<>'stripe_sync_failed' then raise exception 'FAIL safe failure code';end if;
 for i in 1..5 loop perform public.stripe_authorize_attempt(owner_a);end loop;
 rejected:=false;begin perform public.stripe_authorize_attempt(owner_a);exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL authorize rate limit';end if;
 perform public.stripe_request_sync(owner_a,conn);perform public.stripe_request_sync(owner_a,conn);
 if (select count(*) from public.stripe_attempt where "user"=owner_a and kind='sync')<>1 then raise exception 'FAIL sync debounce';end if;
 rejected:=false;begin perform public.stripe_disconnect(owner_b,conn);exception when sqlstate 'P0001' then rejected:=true;end;if not rejected then raise exception 'FAIL disconnect owner isolation';end if;
 perform public.stripe_disconnect(owner_a,conn);
 if (select stripe_api_key from public.user_preferences where "user"=owner_a) is not null or (select is_stripe_integration_enabled from public.user_preferences where "user"=owner_a) or (select count(*) from public.stripe_transaction where connection_id=conn)=0 then raise exception 'FAIL disconnect secret clear cache preservation';end if;
 if has_table_privilege('anon','public.stripe_transaction','select') or has_table_privilege('authenticated','public.stripe_connection','select') or has_function_privilege('authenticated','public.stripe_claim(integer)','execute') then raise exception 'FAIL secret cache browser boundary';end if;
end $$;
rollback;
