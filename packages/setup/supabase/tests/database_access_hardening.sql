-- Catalog assertions and pure helper calls only: no application rows are written.
begin read only;

do $$
declare
    relation_name text;
    signature text;
    privilege_name text;
    role_id oid;
    public_schema oid := 'public'::regnamespace;
    object_type "char";
begin
    foreach relation_name in array array['liability', 'property', 'vehicle', 'user_redbark'] loop
        if not exists (
            select 1 from pg_class
            where oid = ('public.' || relation_name)::regclass and relrowsecurity
        ) then
            raise exception 'RLS missing from %', relation_name;
        end if;
        if has_table_privilege('anon', 'public.' || relation_name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
            or has_table_privilege('authenticated', 'public.' || relation_name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then
            raise exception 'Client privileges remain on %', relation_name;
        end if;
        foreach privilege_name in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
            if not has_table_privilege('service_role', 'public.' || relation_name, privilege_name) then
                raise exception 'Server privilege % missing from %', privilege_name, relation_name;
            end if;
        end loop;
    end loop;

    foreach signature in array array[
        'public.bytea_to_numeric(bytea)',
        'public.to_base32(numeric,integer)',
        'public.set_updated_at()'
    ] loop
        if not exists (
            select 1 from pg_proc
            where oid = signature::regprocedure
              and not prosecdef
              and proconfig @> array['search_path=pg_catalog']
        ) then
            raise exception 'Invoker mode or fixed search path missing from %', signature;
        end if;
    end loop;

    if has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
        or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') then
        raise exception 'Client execution remains on privileged RLS event trigger';
    end if;
    if not exists (
        select 1 from pg_event_trigger
        where evtname = 'ensure_rls'
          and evtfoid = 'public.rls_auto_enable()'::regprocedure
          and evtenabled = 'O'
    ) then
        raise exception 'Automatic RLS event trigger is unavailable';
    end if;

    -- Both global and schema grants contribute to a new object's effective ACL.
    -- Falling back to acldefault also catches an omitted global PUBLIC revoke.
    select oid into strict role_id from pg_roles where rolname = 'postgres';
    foreach object_type in array array['r'::"char", 'S'::"char", 'f'::"char"] loop
        if exists (
            select 1
            from (
                select coalesce(
                    (select defaclacl from pg_default_acl
                     where defaclrole = role_id and defaclnamespace = 0 and defaclobjtype = object_type),
                    acldefault(object_type, role_id)
                ) as acl
                union all
                select defaclacl from pg_default_acl
                where defaclrole = role_id and defaclnamespace = public_schema and defaclobjtype = object_type
            ) defaults
            cross join lateral aclexplode(defaults.acl) permission
            where permission.grantee = 0
                or permission.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated'))
        ) then
            raise exception 'New postgres-owned public objects retain client grants: %', object_type;
        end if;
        if not exists (
            select 1 from pg_default_acl defaults
            cross join lateral aclexplode(defaults.defaclacl) permission
            where defaults.defaclrole = role_id
              and defaults.defaclnamespace = public_schema
              and defaults.defaclobjtype = object_type
              and permission.grantee = (select oid from pg_roles where rolname = 'service_role')
              and permission.privilege_type = case object_type
                  when 'r' then 'INSERT' when 'S' then 'USAGE' else 'EXECUTE' end
        ) then
            raise exception 'New postgres-owned public objects lose server access: %', object_type;
        end if;
    end loop;

    -- The shared category catalogue intentionally remains readable to authenticated clients.
    if not has_table_privilege('authenticated', 'public.transaction_category', 'SELECT')
        or not exists (
            select 1 from pg_policies
            where schemaname = 'public' and tablename = 'transaction_category'
              and policyname = 'transaction_category_read' and cmd = 'SELECT'
        ) then
        raise exception 'Existing category catalogue access changed';
    end if;
end;
$$;

set local role service_role;

do $$
declare
    plain_id text := public.generate_ulid();
    prefixed_id text := public.generate_ulid('compatibility');
begin
    if plain_id !~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'
        or prefixed_id !~ '^compatibility_[0-7][0-9A-HJKMNP-TV-Z]{25}$' then
        raise exception 'Server ULID generation changed';
    end if;
    if public.bytea_to_numeric(decode('0100', 'hex')) <> 256
        or public.bytea_to_numeric(decode('', 'hex')) <> 0
        or public.to_base32(32, 4) <> '0010'
        or public.to_base32(0, 3) <> '000' then
        raise exception 'Numeric ULID helper behavior changed';
    end if;
end;
$$;

rollback;
