create or replace function public.stash_save_rule(p_user text,p_id uuid,p_name text,p_pattern text,p_category text,p_direction text,p_transfer boolean,p_enabled boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public."User" where id=p_user for update;
 if not found then raise exception 'User not found' using errcode='P0002'; end if;
 if exists(select 1 from public.transaction_rule where id=p_id and "user"<>p_user) then raise exception 'Rule not found' using errcode='P0002'; end if;
 if not exists(select 1 from public.transaction_rule where id=p_id) and (select count(*) from public.transaction_rule where "user"=p_user)>=100 then raise exception 'Rule limit reached' using errcode='22023'; end if;
 insert into public.transaction_rule(id,"user",name,pattern,category,direction,is_transfer,enabled)
 values(p_id,p_user,p_name,p_pattern,p_category,p_direction,p_transfer,p_enabled)
 on conflict(id) do update set name=excluded.name,pattern=excluded.pattern,category=excluded.category,direction=excluded.direction,is_transfer=excluded.is_transfer,enabled=excluded.enabled where transaction_rule."user"=p_user;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
end $$;
revoke all on function public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean) to service_role;
