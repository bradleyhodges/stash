-- Rename domain objects in place: OIDs, rows, foreign keys, RLS and privileges survive.
-- Cross-portfolio wealth_* tables, public RPC names and legacy columns stay unchanged.
alter table public.wealth_other_asset rename to other_asset;
alter table public.wealth_valuation rename to asset_valuation;
alter table public.wealth_liability_payment rename to liability_payment;
alter table public.wealth_budget rename to budget;
alter table public.wealth_holding rename to holding;
alter table public.wealth_trade rename to trade;
alter table public.wealth_dividend rename to dividend;
alter table public.wealth_super_account rename to super_account;
alter table public.wealth_super_contribution rename to super_contribution;

alter view public.wealth_asset_dto rename to asset_dto;
alter view public.wealth_liability_dto rename to liability_dto;
alter view public.wealth_account_dto rename to bank_account_dto;
alter view public.wealth_budget_dto rename to budget_dto;
alter view public.wealth_holding_dto rename to holding_dto;
alter view public.wealth_trade_dto rename to trade_dto;
alter view public.wealth_dividend_dto rename to dividend_dto;
alter view public.wealth_super_account_dto rename to super_account_dto;
alter view public.wealth_super_contribution_dto rename to super_contribution_dto;
alter view public.wealth_payment_dto rename to liability_payment_dto;
alter view public.wealth_valuation_dto rename to asset_valuation_dto;

alter table public.other_asset rename constraint wealth_other_asset_name_check to other_asset_name_check;
alter table public.other_asset rename constraint wealth_other_asset_pkey to other_asset_pkey;
alter table public.other_asset rename constraint wealth_other_asset_user_fkey to other_asset_user_fkey;
alter table public.other_asset rename constraint wealth_other_asset_user_linked_liability_fkey to other_asset_user_linked_liability_fkey;
alter table public.asset_valuation rename constraint wealth_valuation_kind_check to asset_valuation_kind_check;
alter table public.asset_valuation rename constraint wealth_valuation_pkey to asset_valuation_pkey;
alter table public.asset_valuation rename constraint wealth_valuation_user_fkey to asset_valuation_user_fkey;
alter table public.liability_payment rename constraint wealth_liability_payment_pkey to liability_payment_pkey;
alter table public.liability_payment rename constraint wealth_liability_payment_user_fkey to liability_payment_user_fkey;
alter table public.liability_payment rename constraint wealth_liability_payment_user_liability_id_fkey to liability_payment_user_liability_id_fkey;
alter table public.budget rename constraint wealth_budget_direction_check to budget_direction_check;
alter table public.budget rename constraint wealth_budget_name_check to budget_name_check;
alter table public.budget rename constraint wealth_budget_pkey to budget_pkey;
alter table public.budget rename constraint wealth_budget_user_fkey to budget_user_fkey;
alter table public.holding rename constraint wealth_holding_name_check to holding_name_check;
alter table public.holding rename constraint wealth_holding_pkey to holding_pkey;
alter table public.holding rename constraint wealth_holding_symbol_check to holding_symbol_check;
alter table public.holding rename constraint wealth_holding_type_check to holding_type_check;
alter table public.holding rename constraint wealth_holding_user_fkey to holding_user_fkey;
alter table public.holding rename constraint wealth_holding_user_id_key to holding_user_id_key;
alter table public.holding rename constraint wealth_holding_user_symbol_type_currency_key to holding_user_symbol_type_currency_key;
alter table public.trade rename constraint wealth_trade_pkey to trade_pkey;
alter table public.trade rename constraint wealth_trade_side_check to trade_side_check;
alter table public.trade rename constraint wealth_trade_units_check to trade_units_check;
alter table public.trade rename constraint wealth_trade_user_fkey to trade_user_fkey;
alter table public.trade rename constraint wealth_trade_user_holding_id_fkey to trade_user_holding_id_fkey;
alter table public.dividend rename constraint wealth_dividend_check to dividend_check;
alter table public.dividend rename constraint wealth_dividend_pkey to dividend_pkey;
alter table public.dividend rename constraint wealth_dividend_user_fkey to dividend_user_fkey;
alter table public.dividend rename constraint wealth_dividend_user_holding_id_fkey to dividend_user_holding_id_fkey;
alter table public.super_account rename constraint wealth_super_account_name_check to super_account_name_check;
alter table public.super_account rename constraint wealth_super_account_pkey to super_account_pkey;
alter table public.super_account rename constraint wealth_super_account_user_fkey to super_account_user_fkey;
alter table public.super_account rename constraint wealth_super_account_user_id_key to super_account_user_id_key;
alter table public.super_contribution rename constraint wealth_super_contribution_check to super_contribution_check;
alter table public.super_contribution rename constraint wealth_super_contribution_pkey to super_contribution_pkey;
alter table public.super_contribution rename constraint wealth_super_contribution_type_check to super_contribution_type_check;
alter table public.super_contribution rename constraint wealth_super_contribution_user_account_id_fkey to super_contribution_user_account_id_fkey;
alter table public.super_contribution rename constraint wealth_super_contribution_user_fkey to super_contribution_user_fkey;

-- Constraint renames above also rename their backing indexes.
alter index public.wealth_budget_owner rename to budget_owner;
alter index public.wealth_contribution_chronology rename to super_contribution_chronology;
alter index public.wealth_dividend_owner rename to dividend_owner;
alter index public.wealth_holding_owner rename to holding_owner;
alter index public.wealth_liability_payment_owner rename to liability_payment_owner;
alter index public.wealth_other_asset_owner rename to other_asset_owner;
alter index public.wealth_payment_chronology rename to liability_payment_chronology;
alter index public.wealth_super_account_owner rename to super_account_owner;
alter index public.wealth_super_contribution_owner rename to super_contribution_owner;
alter index public.wealth_trade_chronology rename to trade_chronology;
alter index public.wealth_trade_owner rename to trade_owner;
alter index public.wealth_valuation_chronology rename to asset_valuation_chronology;
alter index public.wealth_valuation_owner rename to asset_valuation_owner;

-- Stored SQL/PLpgSQL source strings do not follow relation renames automatically.
-- Rewrite only the seven reviewed signatures and exact identifier/string tokens.
-- CREATE OR REPLACE preserves each function's OID, owner, ACL and attributes.
do $$
declare
    signature text;
    function_oid oid;
    definition text;
    renamed record;
    old_names constant text[] := array['wealth_other_asset','wealth_valuation','wealth_liability_payment','wealth_budget','wealth_holding','wealth_trade','wealth_dividend','wealth_super_account','wealth_super_contribution','wealth_asset_dto','wealth_liability_dto','wealth_account_dto','wealth_budget_dto','wealth_holding_dto','wealth_trade_dto','wealth_dividend_dto','wealth_super_account_dto','wealth_super_contribution_dto','wealth_payment_dto','wealth_valuation_dto'];
begin
    foreach signature in array array[
        'public.stash_decide_recurring(text,text,text,text,text,numeric,text,text,date)',
        'public.wealth_capture_daily_snapshots(integer)',
        'public.wealth_command(text,jsonb)',
        'public.wealth_save_liability(text,jsonb,text)',
        'public.wealth_state(text,integer,integer)',
        'public.wealth_summary(text)',
        'public.wealth_validate_links()'
    ] loop
        function_oid := to_regprocedure(signature);
        if function_oid is null then
            raise exception 'Required financial function is missing: %', signature;
        end if;
        definition := pg_get_functiondef(function_oid);
        if signature = 'public.wealth_command(text,jsonb)' then
            -- The row variable would otherwise collide with the newly named holding table.
            -- Rename variable uses before table tokens, retaining wealth_holding.units
            -- as the table-qualified column expression in the balance update.
            definition := replace(definition, 'holding public.wealth_holding;', 'saved_holding public.wealth_holding;');
            definition := regexp_replace(definition, '\minto holding\M', 'into saved_holding', 'g');
            definition := regexp_replace(definition, '\mholding[.]', 'saved_holding.', 'g');
            definition := replace(definition, 'super_account public.wealth_super_account;', 'saved_super_account public.wealth_super_account;');
            definition := regexp_replace(definition, '\minto super_account\M', 'into saved_super_account', 'g');
            definition := regexp_replace(definition, '\msuper_account[.]', 'saved_super_account.', 'g');
        end if;
        for renamed in select * from (values
            ('wealth_other_asset','other_asset'),
            ('wealth_valuation','asset_valuation'),
            ('wealth_liability_payment','liability_payment'),
            ('wealth_budget','budget'),
            ('wealth_holding','holding'),
            ('wealth_trade','trade'),
            ('wealth_dividend','dividend'),
            ('wealth_super_account','super_account'),
            ('wealth_super_contribution','super_contribution'),
            ('wealth_asset_dto','asset_dto'),
            ('wealth_liability_dto','liability_dto'),
            ('wealth_account_dto','bank_account_dto'),
            ('wealth_budget_dto','budget_dto'),
            ('wealth_holding_dto','holding_dto'),
            ('wealth_trade_dto','trade_dto'),
            ('wealth_dividend_dto','dividend_dto'),
            ('wealth_super_account_dto','super_account_dto'),
            ('wealth_super_contribution_dto','super_contribution_dto'),
            ('wealth_payment_dto','liability_payment_dto'),
            ('wealth_valuation_dto','asset_valuation_dto')
        ) as names(old_name,new_name) loop
            definition := regexp_replace(definition, '\m' || renamed.old_name || '\M', renamed.new_name, 'g');
        end loop;
        if definition ~ ('\m(' || array_to_string(old_names,'|') || ')\M') then
            raise exception 'Old domain reference remains in %', signature;
        end if;
        execute definition;
        if to_regprocedure(signature)::oid is distinct from function_oid then
            raise exception 'Function identity changed during rename: %', signature;
        end if;
    end loop;
end $$;
