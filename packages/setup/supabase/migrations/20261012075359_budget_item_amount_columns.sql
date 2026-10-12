alter table public.budget_editor_state
    drop constraint budget_editor_state_visible_columns_check,
    add constraint budget_editor_state_visible_columns_check check (
        visible_columns <@ array['merchant','amount','cadence','percent','monthly','weekly','yearly','account','priority','status']
    ),
    alter column visible_columns set default '{merchant,amount,cadence,percent,account,priority,status}';

-- Replace the old default layout; retain explicit choices in customised layouts.
update public.budget_editor_state as state
set visible_columns = case
    when visible_columns @> array['merchant','cadence','monthly','weekly','yearly','account','priority','status']
    then array['merchant','amount','cadence','percent','account','priority','status']
    else array(
        select name
        from unnest(array['merchant','amount','cadence','percent','monthly','weekly','yearly','account','priority','status']) with ordinality as columns(name,position)
        where name = any(state.visible_columns) or name in ('amount','percent')
        order by position
    )
end;

notify pgrst, 'reload schema';
