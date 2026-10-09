create or replace function public.stash_annotate_transaction(p_user text,p_connection text,p_account text,p_transaction text,p_category text,p_note text,p_transfer boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.redbark_transaction t join public.user_redbark u on u.id=t.user_redbark_id join public.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id where u."user"=p_user and a."user"=p_user and a.deleted_at is null and t.user_redbark_id=p_connection and t.account_id=p_account and t.id=p_transaction and t.deleted_at is null) then
  raise exception 'Transaction not found' using errcode='P0002';
 end if;
 insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer)
 values(p_user,p_connection,p_account,p_transaction,p_category,p_note,p_transfer)
 on conflict ("user",user_redbark_id,account_id,transaction_id) do update set category=excluded.category,note=excluded.note,is_transfer=excluded.is_transfer,updated_at=now();
end $$;

create function public.stash_save_rule(p_user text,p_id uuid,p_name text,p_pattern text,p_category text,p_direction text,p_transfer boolean,p_enabled boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public."User" where id=p_user for update;
 if not found then raise exception 'User not found' using errcode='P0002'; end if;
 if exists(select 1 from public.transaction_rule where id=p_id and "user"<>p_user) then raise exception 'Rule not found' using errcode='P0002'; end if;
 if not exists(select 1 from public.transaction_rule where id=p_id) and (select count(*) from public.transaction_rule where "user"=p_user)>=100 then raise exception 'Rule limit reached' using errcode='22023'; end if;
 insert into public.transaction_rule(id,"user",name,pattern,category,direction,is_transfer,enabled)
 values(p_id,p_user,p_name,p_pattern,p_category,p_direction,p_transfer,p_enabled)
 on conflict(id) do update set name=excluded.name,pattern=excluded.pattern,category=excluded.category,direction=excluded.direction,is_transfer=excluded.is_transfer,enabled=excluded.enabled;
end $$;
revoke all on function public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean) to service_role;
