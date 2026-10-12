-- Run after the annotation migration with psql -v ON_ERROR_STOP=1.
-- Fixtures and all changes roll back; never point this suite at a shared database.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

do $$ begin
    if current_database()<>'stash_production_audit' then
        raise exception 'Run this regression only in the disposable stash_production_audit database';
    end if;
    if (select count(*) from pg_constraint where conrelid='public.transaction_annotation'::regclass
        and conname in ('transaction_annotation_owner_fkey','transaction_annotation_transaction_fkey')
        and contype='f' and convalidated and confdeltype='c')<>2 then
        raise exception 'Annotation foreign keys must be validated and cascade hard deletions';
    end if;
end $$;

create temporary table annotation_fixtures (
    scope text primary key,
    owner text,
    connection_id text,
    account_id text,
    other_account_id text,
    transaction_id text,
    sibling_transaction_id text,
    other_transaction_id text,
    annotation_id text
) on commit drop;

do $$
declare fixture record; owner_id text; link_id text; account_id text; other_account text;
    txn_id text; sibling_id text; other_txn text; annotation_id text;
begin
    insert into public."User"(id,email,username) values
        ('annotation-owner-a','annotation-a@example.invalid','annotation-owner-a'),
        ('annotation-owner-b','annotation-b@example.invalid','annotation-owner-b');
    for fixture in select * from (values
        ('a','annotation-owner-a'),('b','annotation-owner-b'),('c','annotation-owner-a')
    ) as fixtures(scope,owner) loop
        owner_id:=fixture.owner;
        insert into public.user_redbark("user",remote_id)
            values(owner_id,'annotation-fixture-'||fixture.scope) returning id into link_id;
        insert into public.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at)
            values(link_id,'fixture-category','{"name":"Fixture category"}',now(),now());
        insert into public.redbark_account("user",user_redbark_id,remote_id,name,currency)
            values(owner_id,link_id,'fixture-account','Fixture account','AUD') returning id into account_id;
        insert into public.redbark_account("user",user_redbark_id,remote_id,name,currency)
            values(owner_id,link_id,'fixture-other-account','Other fixture account','AUD') returning id into other_account;
        insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
            values(link_id,account_id,'fixture-transaction',
                '{"account":"fixture-account","date":"2026-10-12","status":"posted","description":"Annotation fixture","amount":{"amount":"-100","currency":"AUD"}}',now(),now())
            returning id into txn_id;
        insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
            values(link_id,account_id,'fixture-sibling',
                '{"account":"fixture-account","date":"2026-10-12","status":"posted","description":"Annotation fixture sibling","amount":{"amount":"-100","currency":"AUD"}}',now(),now())
            returning id into sibling_id;
        insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
            values(link_id,other_account,'fixture-transaction',
                '{"account":"fixture-other-account","date":"2026-10-12","status":"posted","description":"Annotation fixture other","amount":{"amount":"-100","currency":"AUD"}}',now(),now())
            returning id into other_txn;
        insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note)
            values(owner_id,link_id,account_id,txn_id,'Fixture category','Original note') returning id into annotation_id;
        insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note) values
            (owner_id,link_id,account_id,sibling_id,'Fixture category','Sibling note'),
            (owner_id,link_id,other_account,other_txn,'Fixture category','Other account note');
        insert into annotation_fixtures values(fixture.scope,owner_id,link_id,account_id,other_account,txn_id,sibling_id,other_txn,annotation_id);
    end loop;
end $$;

-- The complete tuple and its owner must agree, including other connections of the same owner.
do $$
declare original annotation_fixtures; foreign_owner annotation_fixtures; other_connection annotation_fixtures;
    invalid record; rejected boolean; actual_constraint text;
begin
    select * into original from annotation_fixtures where scope='a';
    select * into foreign_owner from annotation_fixtures where scope='b';
    select * into other_connection from annotation_fixtures where scope='c';
    for invalid in select * from (values
        (foreign_owner.owner,original.connection_id,original.account_id,original.transaction_id,'transaction_annotation_owner_fkey'),
        (original.owner,foreign_owner.connection_id,foreign_owner.account_id,foreign_owner.transaction_id,'transaction_annotation_owner_fkey'),
        (original.owner,other_connection.connection_id,original.account_id,original.transaction_id,'transaction_annotation_transaction_fkey'),
        (original.owner,original.connection_id,original.other_account_id,original.transaction_id,'transaction_annotation_transaction_fkey'),
        (original.owner,original.connection_id,original.account_id,original.other_transaction_id,'transaction_annotation_transaction_fkey'),
        (original.owner,original.connection_id,original.account_id,public.generate_ulid(null)::text,'transaction_annotation_transaction_fkey')
    ) as attempts(owner,connection_id,account_id,transaction_id,expected_constraint) loop
        rejected:=false;
        begin
            update public.transaction_annotation set "user"=invalid.owner,user_redbark_id=invalid.connection_id,
                account_id=invalid.account_id,transaction_id=invalid.transaction_id where id=original.annotation_id;
        exception when foreign_key_violation then
            get stacked diagnostics actual_constraint=constraint_name;
            if actual_constraint<>invalid.expected_constraint then
                raise exception 'Unexpected annotation rejection: % instead of %',actual_constraint,invalid.expected_constraint;
            end if;
            rejected:=true;
        end;
        if not rejected then raise exception 'An invalid annotation relationship was accepted'; end if;
    end loop;
    update public.transaction_annotation set note='Edited note',is_transfer=true where id=original.annotation_id;
    if not exists(select 1 from public.transaction_annotation where id=original.annotation_id
        and note='Edited note' and is_transfer) then raise exception 'Valid annotation editing failed'; end if;
end $$;

do $$
declare fixture annotation_fixtures; other_connection annotation_fixtures;
begin
    select * into fixture from annotation_fixtures where scope='a';
    select * into other_connection from annotation_fixtures where scope='c';
    update public.redbark_transaction set deleted_at=now() where id=fixture.transaction_id;
    if not exists(select 1 from public.transaction_annotation where id=fixture.annotation_id and note='Edited note') then
        raise exception 'Soft deletion removed annotation history';
    end if;
    update public.redbark_transaction set deleted_at=null where id=fixture.transaction_id;
    delete from public.redbark_transaction where id=fixture.transaction_id;
    if exists(select 1 from public.transaction_annotation where id=fixture.annotation_id)
        or not exists(select 1 from public.transaction_annotation where transaction_id=fixture.sibling_transaction_id) then
        raise exception 'Transaction hard deletion affected the wrong annotations';
    end if;
    delete from public.redbark_account where id=fixture.account_id;
    if exists(select 1 from public.transaction_annotation where account_id=fixture.account_id)
        or not exists(select 1 from public.transaction_annotation where transaction_id=fixture.other_transaction_id) then
        raise exception 'Account hard deletion affected the wrong annotations';
    end if;
    delete from public.user_redbark where id=fixture.connection_id;
    if exists(select 1 from public.transaction_annotation where user_redbark_id=fixture.connection_id)
        or exists(select 1 from public.redbark_transaction where user_redbark_id=fixture.connection_id)
        or (select count(*) from public.transaction_annotation where user_redbark_id=other_connection.connection_id)<>3
        or (select count(*) from public.transaction_annotation where "user"='annotation-owner-b')<>3 then
        raise exception 'Unlinking did not preserve other connections and owners';
    end if;
end $$;

rollback;
