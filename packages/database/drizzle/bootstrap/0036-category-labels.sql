-- Use the same Unicode case mapping on every instance, including C-locale clusters.
-- Preserve letters and punctuation, stripping only decorative pictographs and selectors.
DROP INDEX stash.category_owner_name;
CREATE OR REPLACE FUNCTION stash.category_key(label text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
    SELECT coalesce(nullif(lower(btrim(regexp_replace(
        regexp_replace(normalize(label, NFC) COLLATE pg_catalog.pg_unicode_fast,
            U&'[\2600-\27BF\+01F000-\+01FAFF\FE0F]', '', 'g'), '[[:space:]]+', ' ', 'g'))), ''), btrim(normalize(label, NFC)))
$$;

-- Canonically equivalent spellings may already coexist. Keep a preset or an edited
-- destination first, then move references before rebuilding the expression index.
DO $$
DECLARE
    item record;
BEGIN
    FOR item IN
        SELECT * FROM (
            SELECT c.*, first_value(id) OVER (
                PARTITION BY "user", (parent_id IS NULL), stash.category_key(name)
                ORDER BY (preset IS NOT NULL) DESC, customised DESC, position, id
            ) AS destination FROM stash.category c
        ) grouped WHERE id <> destination
    LOOP
        UPDATE stash.redbark_category SET stash_category_id=item.destination WHERE stash_category_id=item.id;
        IF item.parent_id IS NULL THEN
            UPDATE stash.category SET parent_id=item.destination WHERE parent_id=item.id;
        ELSE
            PERFORM stash.replace_category_name(item."user",item.name,
                (SELECT name FROM stash.category WHERE id=item.destination));
        END IF;
        DELETE FROM stash.category WHERE id=item.id;
    END LOOP;
END
$$;
CREATE UNIQUE INDEX category_owner_name ON stash.category ("user", (parent_id IS NULL), stash.category_key(name));

CREATE OR REPLACE FUNCTION stash.sync_redbark_category() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    owner_id text;
    group_id text;
    target_id text;
    current_row stash.category%ROWTYPE;
    label text := btrim(NEW.name);
BEGIN
    IF NEW.deleted_at IS NOT NULL OR NEW.archived IS TRUE OR label IS NULL
       OR length(label) NOT BETWEEN 1 AND 100
       OR (NEW.source_parent_id IS NOT NULL AND NEW.parent_id IS NULL) THEN
        RETURN NEW;
    END IF;

    SELECT u."user" INTO STRICT owner_id FROM stash.user_redbark u WHERE u.id = NEW.user_redbark_id;
    IF NEW.parent_id IS NOT NULL THEN
        -- A child may arrive after its parent was first imported as a standalone label
        UPDATE stash.redbark_category p SET parent_id=p.parent_id
        FROM stash.category prior
        WHERE p.id=NEW.parent_id AND p.user_redbark_id=NEW.user_redbark_id
            AND p.parent_id IS NULL AND p.source_parent_id IS NULL AND prior.id=p.stash_category_id
            AND prior.parent_id IS NOT NULL AND prior."user"=owner_id;

        SELECT g.id INTO group_id FROM stash.redbark_category p
            JOIN stash.category g ON g.id = p.stash_category_id AND g."user" = owner_id
            WHERE p.id = NEW.parent_id AND p.user_redbark_id = NEW.user_redbark_id
              AND p.deleted_at IS NULL AND p.archived IS NOT TRUE AND g.parent_id IS NULL;
        IF group_id IS NULL THEN RETURN NEW; END IF;
    ELSIF NOT EXISTS (
        SELECT 1 FROM stash.redbark_category child WHERE child.user_redbark_id=NEW.user_redbark_id
            AND (child.parent_id=NEW.id OR child.source_parent_id=NEW.remote_id) AND child.deleted_at IS NULL
    ) THEN
        -- An explicit null parent can represent a selectable standalone category
        SELECT id INTO group_id FROM stash.category
            WHERE "user" = owner_id AND parent_id IS NULL ORDER BY name = 'Other' DESC, position, id LIMIT 1;
        IF group_id IS NULL THEN RETURN NEW; END IF;
    END IF;

    -- Keep user edits and explicit merges across subsequent snapshots.
    SELECT * INTO current_row FROM stash.category
        WHERE id = NEW.stash_category_id AND "user" = owner_id;
    IF current_row.customised AND (current_row.parent_id IS NULL) = (group_id IS NULL) THEN RETURN NEW; END IF;

    SELECT id INTO target_id FROM stash.category
        WHERE "user" = owner_id AND (parent_id IS NULL) = (group_id IS NULL)
          AND stash.category_key(name) = stash.category_key(label);

    IF target_id IS NULL AND current_row.id IS NOT NULL AND current_row.preset IS NULL
       AND NOT current_row.customised
       AND (current_row.parent_id IS NULL) = (group_id IS NULL)
       AND NOT EXISTS (SELECT 1 FROM stash.redbark_category WHERE stash_category_id = current_row.id AND id <> NEW.id) THEN
        -- Follow a provider rename when the name belongs to this source alone.
        UPDATE stash.category SET name = label WHERE id = current_row.id;
        target_id := current_row.id;
    END IF;

    IF target_id IS NULL THEN
        INSERT INTO stash.category ("user", parent_id, name, position, colour, icon, tabler_icon)
            VALUES (owner_id, group_id, label, greatest(NEW.position, 0), NEW.color, NEW.icon, NEW.tabler_icon)
            ON CONFLICT ("user", (parent_id IS NULL), stash.category_key(name))
            DO UPDATE SET name = stash.category.name RETURNING id INTO target_id;
    ELSE
        UPDATE stash.category SET parent_id = group_id,
            colour = coalesce(NEW.color, colour), icon = coalesce(NEW.icon, icon),
            tabler_icon = coalesce(NEW.tabler_icon, tabler_icon)
        WHERE id = target_id AND NOT customised
          AND (parent_id IS DISTINCT FROM group_id OR
               (NEW.color IS NOT NULL AND NEW.color IS DISTINCT FROM colour) OR
               (NEW.icon IS NOT NULL AND NEW.icon IS DISTINCT FROM icon) OR
               (NEW.tabler_icon IS NOT NULL AND NEW.tabler_icon IS DISTINCT FROM tabler_icon));
    END IF;

    IF NEW.stash_category_id IS DISTINCT FROM target_id THEN
        UPDATE stash.redbark_category SET stash_category_id = target_id WHERE id = NEW.id;

        -- Remove only an unused provider-created placeholder when its role changes
        IF current_row.preset IS NULL AND NOT current_row.customised
            AND (current_row.parent_id IS NULL) <> (group_id IS NULL) THEN
            DELETE FROM stash.category c WHERE c.id=current_row.id
                AND NOT EXISTS (SELECT 1 FROM stash.category WHERE parent_id=c.id)
                AND NOT EXISTS (SELECT 1 FROM stash.redbark_category WHERE stash_category_id=c.id)
                AND NOT EXISTS (SELECT 1 FROM stash.transaction_rule WHERE "user"=owner_id AND category=c.name)
                AND NOT EXISTS (SELECT 1 FROM stash.transaction_annotation WHERE "user"=owner_id AND category=c.name)
                AND NOT EXISTS (SELECT 1 FROM stash.budget_assignment WHERE "user"=owner_id AND category=c.name);
        END IF;
    END IF;
    RETURN NEW;
END
$$;
-- Re-evaluate source links using the complete hierarchy, keeping explicit owner choices.
UPDATE stash.redbark_category SET parent_id=parent_id WHERE parent_id IS NULL;
UPDATE stash.redbark_category SET parent_id=parent_id WHERE parent_id IS NOT NULL;

-- On upgrades from before 0033 the original labels are still available in this transaction.
-- Do not infer lost manual choices on installations which already ran that migration.
DO $$
BEGIN
    IF to_regclass('pg_temp.original_category_labels') IS NULL THEN RETURN; END IF;

    UPDATE pg_temp.original_category_labels SET category=CASE category
        WHEN 'Hobbies' THEN 'Hobbies & Side Projects' WHEN 'Loan repayments' THEN 'Debt Payments' ELSE category END;
    INSERT INTO stash.category ("user",parent_id,name,position,customised)
    SELECT DISTINCT s."user",g.id,btrim(s.category),100,true FROM pg_temp.original_category_labels s
        JOIN stash.category g ON g."user"=s."user" AND g.parent_id IS NULL AND g.name='Other'
        WHERE s.category <> 'Uncategorised' AND length(btrim(s.category)) BETWEEN 1 AND 100
    ON CONFLICT DO NOTHING;

    UPDATE pg_temp.original_category_labels s SET category=c.name FROM stash.category c
        WHERE c."user"=s."user" AND c.parent_id IS NOT NULL AND stash.category_key(c.name)=stash.category_key(s.category);
    UPDATE stash.budget_assignment b SET category=s.category FROM pg_temp.original_category_labels s
        WHERE s.kind='budget' AND b."user"=s."user" AND b.source_key=s.id AND b.category<>s.category;
    UPDATE stash.transaction_rule r SET category=s.category FROM pg_temp.original_category_labels s
        WHERE s.kind='rule' AND r."user"=s."user" AND r.id=s.id AND r.category<>s.category;
    UPDATE stash.transaction_annotation a SET category=s.category FROM pg_temp.original_category_labels s
        WHERE s.kind='annotation' AND a."user"=s."user" AND a.id=s.id AND a.category<>s.category;

    UPDATE stash.budget_editor_state e SET category_order=ARRAY(
        SELECT c.name FROM unnest(original.category_order) WITH ORDINALITY AS labels(label,ordinal)
        JOIN stash.category c ON c."user"=e."user" AND c.parent_id IS NOT NULL
            AND stash.category_key(c.name)=stash.category_key(CASE label WHEN 'Hobbies' THEN 'Hobbies & Side Projects'
                WHEN 'Loan repayments' THEN 'Debt Payments' ELSE label END)
        GROUP BY c.name ORDER BY min(ordinal)
    ) FROM pg_temp.original_category_order original WHERE original."user"=e."user";
END
$$;

-- The scheduled digest uses the same local name as the transaction feed.
CREATE OR REPLACE FUNCTION stash.notification_spending(p_user text, p_from date, p_to date) RETURNS TABLE(day date, amount numeric, currency text, merchant text, category text, observed_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 select stash.income_receipt_date(t.date),-stash.wealth_bank_major(t.amount,t.currency),upper(coalesce(t.currency,'UNKNOWN')),
 left(coalesce(nullif(m.merchant_name,''),nullif(t.merchant_name,''),nullif(t.description,''),'Unknown merchant'),160),
 left(coalesce(n.category,r.category,local.name,c.name,'Uncategorised'),100),t.observed_at
 from stash.redbark_transaction t
 join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=p_user and a.deleted_at is null
 join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user
 left join stash.transaction_annotation n on n."user"=p_user and n.user_redbark_id=t.user_redbark_id and n.account_id=t.account_id and n.transaction_id=t.id
 left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id and c.deleted_at is null
 left join stash.category local on local.id=c.stash_category_id and local."user"=p_user and local.parent_id is not null
 left join stash.merchant m on m.id=t.merchant_id
 left join lateral(select r.category,r.is_transfer from stash.transaction_rule r where r."user"=p_user and r.enabled
  and r.direction in ('any','expense') and stash.transaction_rule_matches(coalesce(m.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,''),r.pattern,r.conditions)
  order by r.created_at,r.id limit 1) r on true
 where t.deleted_at is null and t.status='posted' and t.amount<0
 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text
 and stash.income_receipt_date(t.date) between p_from and p_to
 and not coalesce(n.is_transfer,r.is_transfer,c.name ~* 'transfer',false);
$$;
