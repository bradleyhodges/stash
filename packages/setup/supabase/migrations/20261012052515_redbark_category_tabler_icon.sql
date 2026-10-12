-- Preserve icon names already configured directly in the category catalogue.
alter table public.redbark_category
    add column if not exists tabler_icon text;
