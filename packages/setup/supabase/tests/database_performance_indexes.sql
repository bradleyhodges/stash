-- Read-only catalog assertions after the integrity and performance migrations.
begin read only;
set local statement_timeout = '10s';

do $$
declare missing text;
begin
    -- Foreign-key checks must also find archived rows. Partial indexes cannot
    -- guarantee coverage unless their predicate follows from the FK values.
    select string_agg(format('%I.%I (%s)', relation.relname, constraint_row.conname,
        pg_get_constraintdef(constraint_row.oid)), E'\n' order by relation.relname, constraint_row.conname)
    into missing
    from pg_constraint constraint_row
    join pg_class relation on relation.oid = constraint_row.conrelid
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where constraint_row.contype = 'f'
      and namespace.nspname = 'public'
      and relation.relname not in ('User', 'Account', 'Authenticator', 'Session', 'VerificationToken')
      and not exists (
          select 1 from pg_index index_row
          join pg_class index_relation on index_relation.oid = index_row.indexrelid
          join pg_am access_method on access_method.oid = index_relation.relam
          where index_row.indrelid = constraint_row.conrelid
            and index_row.indisvalid and index_row.indisready
            and index_row.indpred is null
            and access_method.amname = 'btree'
            and index_row.indnkeyatts >= cardinality(constraint_row.conkey)
            and (index_row.indkey::smallint[])[0:cardinality(constraint_row.conkey) - 1]
                @> constraint_row.conkey
      );
    if missing is not null then
        raise exception 'Foreign keys without full leading-column indexes:%', E'\n' || missing;
    end if;

    if to_regclass('public.holding_owner') is not null
       or to_regclass('public.super_account_owner') is not null
       or to_regclass('public.budget_owner') is not null
       or to_regclass('public.wealth_goal_owner') is not null then
        raise exception 'Proven duplicate owner indexes remain';
    end if;
    if (select count(*) from pg_index
        where indexrelid in ('public.holding_user_id_key'::regclass, 'public.super_account_user_id_key'::regclass,
            'public.budget_owner_id'::regclass, 'public.wealth_goal_owner_id'::regclass)
          and indisvalid and indisunique) <> 4 then
        raise exception 'Unique owner indexes must remain valid';
    end if;

    if not exists (
        select 1 from pg_index index_row
        where index_row.indexrelid = 'public.redbark_transaction_active_merchant_rules_idx'::regclass
          and index_row.indisvalid and index_row.indisready
          and pg_get_indexdef(index_row.indexrelid, 1, true) = 'merchant_id'
          and pg_get_indexdef(index_row.indexrelid, 2, true) = 'merchant_rule_version'
          and pg_get_expr(index_row.indpred, index_row.indrelid) = '(deleted_at IS NULL)'
    ) then
        raise exception 'Merchant claim index must cover active transaction rule checks';
    end if;
end;
$$;

rollback;
