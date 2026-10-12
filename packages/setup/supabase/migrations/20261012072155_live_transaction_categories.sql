-- Keep the copied catalogue and historical labels for rollback. New assignments
-- are checked against the owning user's live Redbark tree instead of its snapshot.
alter table public.transaction_annotation drop constraint transaction_annotation_category_fkey;
alter table public.transaction_rule drop constraint transaction_rule_category_fkey;

create function public.stash_transaction_category_names(p_user text)
returns setof text language sql stable security invoker set search_path='' as $$
    with recursive available as (
        select c.user_redbark_id,c.id,c.name
        from public.redbark_category c
        join public.user_redbark u on u.id=c.user_redbark_id and u."user"=p_user
        where coalesce(c.parent_id,c.source_parent_id) is null
          and c.deleted_at is null and c.archived is not true
          and length(trim(c.name))>0 and length(c.name)<=100
        union all
        select c.user_redbark_id,c.id,c.name
        from public.redbark_category c
        join available parent on parent.user_redbark_id=c.user_redbark_id
          and parent.id=coalesce(c.parent_id,c.source_parent_id)
        where c.deleted_at is null and c.archived is not true
          and length(trim(c.name))>0 and length(c.name)<=100
    )
        select distinct c.name from available c
        where not exists(
            select 1 from public.redbark_category child
            where child.user_redbark_id=c.user_redbark_id
              and coalesce(child.parent_id,child.source_parent_id)=c.id
              and child.deleted_at is null
        );
$$;
revoke all on function public.stash_transaction_category_names(text) from public,anon,authenticated;
grant execute on function public.stash_transaction_category_names(text) to service_role;

create function public.stash_transaction_category_available(p_user text, p_name text)
returns boolean language sql stable security invoker set search_path='' as $$
    select exists(select 1 from public.stash_transaction_category_names(p_user) as category(name) where name=p_name);
$$;
revoke all on function public.stash_transaction_category_available(text,text) from public,anon,authenticated;
grant execute on function public.stash_transaction_category_available(text,text) to service_role;

create function public.stash_validate_transaction_category()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
    if TG_OP='UPDATE' then
        if new."user" is not distinct from old."user" and new.category is not distinct from old.category then
            return null;
        end if;
    end if;
    if not public.stash_transaction_category_available(new."user",new.category) then
        raise exception 'Choose an available category from the list' using errcode='23514';
    end if;
    return null;
end;
$$;
revoke all on function public.stash_validate_transaction_category() from public,anon,authenticated;
grant execute on function public.stash_validate_transaction_category() to service_role;

-- AFTER distinguishes actual inserts from ON CONFLICT updates, allowing notes
-- and rule settings to be edited without reassigning an unchanged legacy label.
create trigger transaction_annotation_category_check
after insert or update on public.transaction_annotation
for each row execute function public.stash_validate_transaction_category();

create trigger transaction_rule_category_check
after insert or update on public.transaction_rule
for each row execute function public.stash_validate_transaction_category();

-- Keep the catalogue read bound (10,000) plus one legacy group per item (1,000).
alter table public.budget_editor_state
    drop constraint budget_editor_state_check,
    add constraint budget_editor_state_order_limits_check
    check(cardinality(category_order)<=11000 and cardinality(item_order)<=1000);
