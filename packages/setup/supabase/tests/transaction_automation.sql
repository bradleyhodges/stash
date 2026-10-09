-- Requires 20261009110000_domain_table_names.sql; public wealth RPCs remain unchanged.
-- Run against the installed schema; synthetic data is always rolled back.
begin;
set local role service_role;
do $$ declare
 owner_a text:='automation-test-'||gen_random_uuid(); owner_b text:='automation-test-'||gen_random_uuid();
 connection_id text; account_id text:='automation-account-'||gen_random_uuid(); rule_id uuid:=gen_random_uuid(); bill_a text; bill_b text; rejected boolean;
begin
 insert into public."User"(id,email,username) values(owner_a,owner_a||'@invalid.test',owner_a),(owner_b,owner_b||'@invalid.test',owner_b);
 insert into public.user_redbark("user",account_id) values(owner_a,owner_a) returning id into connection_id;
 insert into public.redbark_account(id,"user",user_redbark_id,name,type,currency) values(account_id,owner_a,connection_id,'Synthetic account','transaction','aud');
 insert into public.redbark_transaction(user_redbark_id,account_id,id,payload,observed_at,changed_at) values(connection_id,account_id,'synthetic-transaction','{"amount":{"amount":-10000,"currency":"aud"},"description":"Test","status":"posted","date":"2026-10-01"}',now(),now());
 perform public.stash_annotate_transaction(owner_a,connection_id,account_id,'synthetic-transaction','Utilities','Test note',false);
 rejected:=false;
 begin perform public.stash_annotate_transaction(owner_b,connection_id,account_id,'synthetic-transaction','Other','',true); exception when sqlstate 'P0002' then rejected:=true; end;
 if not rejected or (select count(*) from public.transaction_annotation where "user"=owner_a)<>1 then raise exception 'FAIL annotation owner isolation'; end if;
 perform public.stash_save_rule(owner_a,rule_id,'Test','Test','Utilities','expense',false,true);
 perform public.stash_save_rule(owner_a,rule_id,'Changed','Test','Utilities','expense',false,true);
 rejected:=false;
 begin perform public.stash_save_rule(owner_b,rule_id,'Other','Test','Other','any',false,true); exception when sqlstate 'P0002' then rejected:=true; end;
 if not rejected or (select name from public.transaction_rule where id=rule_id)<>'Changed' then raise exception 'FAIL rule owner isolation'; end if;
 bill_a:=public.stash_decide_recurring(owner_a,'pattern','accepted','Test bill','expense',100,'AUD','month','2026-10-31');
 bill_b:=public.stash_decide_recurring(owner_a,'pattern','accepted','Test bill','expense',100,'AUD','month','2026-10-31');
 if bill_a<>bill_b or (select count(*) from public.budget where "user"=owner_a)<>1 then raise exception 'FAIL duplicate bill acceptance'; end if;
 perform public.stash_decide_recurring(owner_a,'dismissed','dismissed',null,null,null,null,null,null);
 if (select count(*) from public.budget where "user"=owner_a)<>1 then raise exception 'FAIL dismissed bill creation'; end if;
 if has_function_privilege('authenticated','public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean)','execute') or has_table_privilege('anon','public.transaction_annotation','select') then raise exception 'FAIL browser access'; end if;
end $$;
rollback;
