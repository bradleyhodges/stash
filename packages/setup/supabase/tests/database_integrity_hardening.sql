-- Run after the hardening migration with psql -v ON_ERROR_STOP=1.
-- This suite writes only disposable fixtures and rolls every change back.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

do $$ begin
    if current_database() <> 'stash_production_audit' then
        raise exception 'Run this regression only in the disposable stash_production_audit database';
    end if;
end $$;

create temporary table expected_links (
    relation_name text,
    reference_column text,
    parent_name text,
    update_action "char",
    delete_action "char"
) on commit drop;
insert into expected_links values
    ('budget_allocation', 'account_id', 'redbark_account', 'a', 'n'),
    ('budget_allocation', 'goal_id', 'wealth_goal', 'a', 'n'),
    ('budget_assignment', 'account_id', 'redbark_account', 'a', 'n'),
    ('recurring_decision', 'budget_id', 'budget', 'a', 'n'),
    ('employment', 'linked_pay_account', 'redbark_account', 'c', 'n'),
    ('liability', 'linked_account', 'redbark_account', 'c', 'n'),
    ('property', 'loan1_linked_liability', 'liability', 'c', 'n'),
    ('property', 'loan2_linked_liability', 'liability', 'c', 'n'),
    ('property', 'loan3_linked_liability', 'liability', 'c', 'n'),
    ('property', 'loan4_linked_liability', 'liability', 'c', 'n'),
    ('vehicle', 'loan_linked_liability', 'liability', 'c', 'n'),
    ('rental_income', 'property_id', 'property', 'a', 'a'),
    ('rental_income', 'linked_account', 'redbark_account', 'a', 'a'),
    ('notification_delivery', 'device_id', 'push_subscription', 'a', 'n'),
    ('vehicle', 'registration_linked_budget', 'budget', 'a', 'n'),
    ('vehicle', 'insurance_linked_budget', 'budget', 'a', 'n'),
    ('vehicle', 'servicing_linked_budget', 'budget', 'a', 'n');

-- Inspect the actual constraints, so existing validation triggers cannot mask a missing FK.
do $$
declare link record; constraint_row record;
begin
    for link in select * from expected_links loop
        select c.*, a.attnum as reference_number into constraint_row
        from pg_constraint c
        join pg_attribute a on a.attrelid=c.conrelid and a.attname=link.reference_column
        where c.conrelid=format('public.%I',link.relation_name)::regclass
            and c.conname=link.relation_name||'_'||link.reference_column||'_fkey';
        if not found or constraint_row.contype<>'f' or not constraint_row.convalidated
            or constraint_row.confrelid<>format('public.%I',link.parent_name)::regclass
            or constraint_row.conkey<>array[
                (select attnum from pg_attribute where attrelid=constraint_row.conrelid and attname='user'),
                constraint_row.reference_number
            ]::smallint[]
            or constraint_row.confkey<>array[
                (select attnum from pg_attribute where attrelid=constraint_row.confrelid and attname='user'),
                (select attnum from pg_attribute where attrelid=constraint_row.confrelid and attname='id')
            ]::smallint[]
            or constraint_row.confupdtype<>link.update_action
            or constraint_row.confdeltype<>link.delete_action
            or (link.delete_action='n' and constraint_row.confdelsetcols<>array[constraint_row.reference_number]::smallint[])
        then
            raise exception 'Missing, unvalidated or incompatible owner FK: %.%',link.relation_name,link.reference_column;
        end if;
    end loop;
    if (select count(*) from pg_constraint where conrelid='public.employment'::regclass
        and conname in ('employment_income_dates','employment_income_days','employment_income_rates')
        and convalidated)<>3 then
        raise exception 'Employment checks must all be validated';
    end if;
    if not exists(select 1 from pg_constraint where conrelid='public.employment'::regclass
        and conname='employment_employer_fkey' and cardinality(conkey)=1) then
        raise exception 'The shared employer relationship must remain supported';
    end if;
end $$;

create temporary table fixture_ids (
    relation_name text,
    owner text,
    id text,
    primary key(relation_name,owner)
) on commit drop;

do $$
declare owner_id text; link_id text; account_id text; budget_id text; goal_id text;
    debt_id text; property_id text; device_id text; row_id text; shared_employer text;
begin
    insert into public.employer(legal_name) values('Shared hardening fixture') returning id into shared_employer;
    for owner_id in select unnest(array['hardening-owner-a','hardening-owner-b']) loop
        insert into public."User"(id,email,username)
            values(owner_id,owner_id||'@example.invalid',owner_id);
        insert into public.user_redbark("user",remote_id)
            values(owner_id,'fixture-'||owner_id) returning id into link_id;
        insert into public.redbark_account("user",user_redbark_id,remote_id,name,currency)
            values(owner_id,link_id,'fixture-account','Fixture account','AUD') returning id into account_id;
        insert into fixture_ids values('redbark_account',owner_id,account_id);
        insert into public.budget("user",name,direction,amount,currency,frequency,next_due)
            values(owner_id,'Fixture budget','expense',100,'AUD','month','2026-11-01') returning id into budget_id;
        insert into fixture_ids values('budget',owner_id,budget_id);
        insert into public.wealth_goal("user",name,currency,target_amount,saved_amount)
            values(owner_id,'Fixture goal','AUD',1000,100) returning id into goal_id;
        insert into fixture_ids values('wealth_goal',owner_id,goal_id);
        insert into public.liability("user",name,type,start_balance,linked_account,currency)
            values(owner_id,'Fixture liability','loan',1000,account_id,'AUD') returning id into debt_id;
        insert into fixture_ids values('liability',owner_id,debt_id);
        insert into public.property("user",name,purchase_value,current_value,loan1_linked_liability)
            values(owner_id,'Fixture property',1000,1000,debt_id) returning id into property_id;
        insert into fixture_ids values('property',owner_id,property_id);
        insert into public.vehicle("user",name,purchase_value,current_value,loan_linked_liability,
            registration_linked_budget,insurance_linked_budget,servicing_linked_budget)
            values(owner_id,'Fixture vehicle',1000,1000,debt_id,budget_id,budget_id,budget_id) returning id into row_id;
        insert into fixture_ids values('vehicle',owner_id,row_id);
        insert into public.employment("user",employer,type,status,start_date,pay_frequency,pay_currency,linked_pay_account)
            values(owner_id,shared_employer,'full','employed','2026-01-01','2w','AUD',account_id) returning id into row_id;
        insert into fixture_ids values('employment',owner_id,row_id);
        insert into public.rental_income("user",name,property_id,amount,currency,frequency,start_date,next_due,linked_account)
            values(owner_id,'Fixture rent',property_id,100,'AUD','month','2026-01-01','2026-11-01',account_id) returning id into row_id;
        insert into fixture_ids values('rental_income',owner_id,row_id);
        insert into public.budget_allocation("user",name,preset,mode,amount,account_id,goal_id)
            values(owner_id,'Fixture allocation','custom','fixed',10,account_id,goal_id) returning id into row_id;
        insert into fixture_ids values('budget_allocation',owner_id,row_id);
        insert into public.budget_assignment("user",source_key,category,account_id)
            values(owner_id,'budget:'||budget_id,'Fixture category',account_id) returning id into row_id;
        insert into fixture_ids values('budget_assignment',owner_id,row_id);
        insert into public.recurring_decision("user",group_key,decision,budget_id)
            values(owner_id,'fixture','accepted',budget_id) returning id into row_id;
        insert into fixture_ids values('recurring_decision',owner_id,row_id);
        insert into public.push_subscription("user",endpoint_hash,subscription,label)
            values(owner_id,'fixture-'||owner_id,'fixture-encrypted','Fixture device') returning id into device_id;
        insert into fixture_ids values('push_subscription',owner_id,device_id);
        insert into public.notification_delivery("user",channel,event,dedupe_key,device_id,payload)
            values(owner_id,'push','test','fixture',device_id,'{}') returning id into row_id;
        insert into fixture_ids values('notification_delivery',owner_id,row_id);
        insert into public.asset_valuation("user",kind,asset_id,value,date)
            values(owner_id,'property',property_id,1000,'2026-10-12');
    end loop;
end $$;

-- Every relationship accepts its owned parent and rejects another owner's parent and missing IDs.
do $$
declare link record; child_id text; parent_id text; bad_id text; rejected boolean;
begin
    for link in select * from expected_links loop
        select id into child_id from fixture_ids
            where relation_name=link.relation_name and owner='hardening-owner-a';
        select id into parent_id from fixture_ids
            where relation_name=link.parent_name and owner='hardening-owner-a';
        execute format('update public.%I set %I=$1 where id=$2',link.relation_name,link.reference_column)
            using parent_id,child_id;
        for bad_id in
            select id from fixture_ids where relation_name=link.parent_name and owner='hardening-owner-b'
            union all select public.generate_ulid(null)::text
        loop
            rejected:=false;
            begin
                execute format('update public.%I set %I=$1 where id=$2',link.relation_name,link.reference_column)
                    using bad_id,child_id;
            exception when foreign_key_violation or raise_exception then
                rejected:=true;
            end;
            if not rejected then
                raise exception 'Foreign or missing parent accepted: %.%',link.relation_name,link.reference_column;
            end if;
        end loop;
        -- One loan cannot occupy multiple slots through the application writer.
        if link.relation_name='property' and link.reference_column<>'loan1_linked_liability' then
            execute format('update public.property set %I=null where id=$1',link.reference_column)
                using child_id;
        end if;
    end loop;
end $$;

-- Optional hard-delete references clear without clearing their owner or deleting the child.
-- The two rental links retain their original NO ACTION behavior.
do $$
declare parent_id text; child_id text; rejected boolean; link record; retained boolean;
begin
    -- Exercise every extra property loan slot independently, matching the writer's distinct-loan rule.
    select id into child_id from fixture_ids where relation_name='property' and owner='hardening-owner-a';
    for link in select * from expected_links where relation_name='property' and reference_column<>'loan1_linked_liability' loop
        insert into public.liability("user",name,type,start_balance,currency)
            values('hardening-owner-a','Fixture additional loan','loan',1000,'AUD') returning id into parent_id;
        execute format('update public.property set %I=$1 where id=$2',link.reference_column)
            using parent_id,child_id;
        delete from public.liability where id=parent_id;
        execute format('select exists(select 1 from public.property where id=$1 and "user"=$2 and %I is null)',
            link.reference_column) into retained using child_id,'hardening-owner-a';
        if not retained then raise exception 'Property loan delete did not clear %',link.reference_column; end if;
    end loop;
    select id into parent_id from fixture_ids where relation_name='property' and owner='hardening-owner-a';
    rejected:=false;
    begin
        delete from public.property where id=parent_id;
    exception when foreign_key_violation then rejected:=true;
    end;
    if not rejected then raise exception 'A referenced rental property was deleted'; end if;

    select id into parent_id from fixture_ids where relation_name='redbark_account' and owner='hardening-owner-a';
    rejected:=false;
    begin
        delete from public.redbark_account where id=parent_id;
    exception when foreign_key_violation then rejected:=true;
    end;
    if not rejected then raise exception 'A referenced rental bank account was deleted'; end if;
    update public.rental_income set linked_account=null where "user"='hardening-owner-a';

    -- Archive keeps references and valuation history intact.
    update public.property set deleted_at=now() where "user"='hardening-owner-a';
    if not exists(select 1 from public.asset_valuation v join public.property p
        on p.id=v.asset_id and p."user"=v."user"
        where v."user"='hardening-owner-a' and p.deleted_at is not null) then
        raise exception 'Archiving lost valuation history';
    end if;
    update public.rental_income set deleted_at=now() where "user"='hardening-owner-a';
    update public.budget set deleted_at=now() where "user"='hardening-owner-a';
    if not exists(select 1 from public.vehicle v join public.budget b
        on b.id=v.registration_linked_budget and b."user"=v."user"
        where v."user"='hardening-owner-a' and b.deleted_at is not null) then
        raise exception 'Archiving lost a vehicle budget link';
    end if;

    delete from public.redbark_account where "user"='hardening-owner-a';
    if not exists(select 1 from public.liability where "user"='hardening-owner-a' and linked_account is null) then
        raise exception 'Bank deletion did not preserve the manual liability and clear its account';
    end if;
    delete from public.wealth_goal where "user"='hardening-owner-a';
    delete from public.budget where "user"='hardening-owner-a';
    delete from public.liability where "user"='hardening-owner-a';
    delete from public.push_subscription where "user"='hardening-owner-a';

    for link in select * from expected_links where delete_action='n' loop
        select id into child_id from fixture_ids
            where relation_name=link.relation_name and owner='hardening-owner-a';
        -- The liability itself was deliberately deleted after its bank reference was cleared.
        if link.relation_name='liability' then continue; end if;
        execute format('select exists(select 1 from public.%I where id=$1 and "user"=$2 and %I is null)',
            link.relation_name,link.reference_column) into retained using child_id,'hardening-owner-a';
        if not retained then
            raise exception 'Delete failed to retain owner and clear reference: %.%',link.relation_name,link.reference_column;
        end if;
    end loop;
    if (select count(*) from public.employment e join public.employer p on p.id=e.employer
        where e."user" in ('hardening-owner-a','hardening-owner-b') and p."user" is null)<>2 then
        raise exception 'Shared employer support changed';
    end if;
end $$;

rollback;
