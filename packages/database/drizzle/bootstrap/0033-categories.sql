-- The shared template is copied once. Each owner can then change or remove any preset.
INSERT INTO stash.transaction_category (id, name, group_name, group_position, position, colour) VALUES
    ('rental-income', 'Rental income', 'Income', 0, 2, '#16A34A'),
    ('hobbies', 'Hobbies & Side Projects', 'Lifestyle', 4, 4, '#9333EA'),
    ('treats-and-wants', 'Treats and wants', 'Lifestyle', 4, 5, '#9333EA'),
    ('interest-on-debt', 'Interest on Debt', 'Commitments', 6, 4, '#4F46E5'),
    ('subscriptions', 'Subscriptions', 'Commitments', 6, 5, '#4F46E5'),
    ('business', 'Business', 'Other', 9, 1, '#475569');

UPDATE stash.transaction_category AS c SET icon = icons.name FROM (VALUES
    ('salary', 'IconTie'), ('other-income', 'IconMoneybagPlus'), ('rental-income', 'IconBuildingEstate'),
    ('rent-and-mortgage', 'IconHome'), ('utilities', 'IconAntenna'), ('internet-and-phone', 'IconRouter'),
    ('home-and-garden', 'IconPlant'), ('groceries', 'IconCarrot'), ('eating-out', 'IconPizza'),
    ('getting-around', 'IconRoute'), ('car', 'IconCar'), ('entertainment', 'IconDeviceTv'),
    ('shopping', 'IconShoppingBag'), ('personal-care', 'IconMoustache'), ('travel', 'IconPlaneDeparture'),
    ('hobbies', 'IconPalette'), ('treats-and-wants', 'IconGift'), ('medical', 'IconDental'),
    ('pets', 'IconBone'), ('insurance', 'IconUmbrella'), ('education-and-childcare', 'IconSchool'),
    ('debt-payments', 'IconCreditCard'), ('bank-fees', 'IconCashRegister'), ('interest-on-debt', 'IconPercentage'),
    ('subscriptions', 'IconRepeat'), ('donations', 'IconCashHeart'), ('government-and-tax', 'IconBuildingBank'),
    ('transfers', 'IconArrowsExchange2'), ('everything-else', 'IconAsterisk'), ('business', 'IconBriefcase')
) AS icons(id, name) WHERE c.id = icons.id AND c.icon IS NULL;

-- Keep punctuation, fold case and spaces, and ignore decorative Unicode. Never combine
-- unrelated labels made entirely of non-ASCII characters into one empty key.
CREATE FUNCTION stash.category_key(label text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
    SELECT coalesce(nullif(lower(btrim(regexp_replace(
        regexp_replace(label COLLATE "C", '[^ -~]', '', 'g'), ' +', ' ', 'g'))), ''), btrim(label))
$$;

-- Groups and leaves occupy separate namespaces (Transfers is both). Names of leaves
-- are unique across groups because rules, annotations and budgets store that name.
CREATE TABLE stash.category (
    id text PRIMARY KEY DEFAULT stash.generate_ulid(NULL::text),
    "user" text NOT NULL REFERENCES stash."user"(id) ON DELETE CASCADE,
    parent_id text,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100 AND btrim(name) <> ''),
    position integer NOT NULL CHECK (position >= 0),
    colour text,
    icon text,
    tabler_icon text,
    preset text,
    customised boolean NOT NULL DEFAULT false,
    UNIQUE ("user", id),
    UNIQUE ("user", preset),
    FOREIGN KEY ("user", parent_id) REFERENCES stash.category("user", id)
);
CREATE UNIQUE INDEX category_owner_name ON stash.category ("user", (parent_id IS NULL), stash.category_key(name));
CREATE INDEX category_children ON stash.category ("user", parent_id, position);
ALTER TABLE stash.category ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stash.category FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON stash.category TO stash_app;
CREATE POLICY stash_server_access ON stash.category TO stash_app USING (true) WITH CHECK (true);

-- Keep the provider document and its transaction foreign keys intact, including when
-- multiple Redbark connections or remote ids map to the same Stash category.
ALTER TABLE stash.redbark_category ADD COLUMN stash_category_id text REFERENCES stash.category(id) ON DELETE SET NULL;
CREATE INDEX redbark_category_stash_idx ON stash.redbark_category (stash_category_id);

CREATE FUNCTION stash.seed_categories(owner_id text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    INSERT INTO stash.category ("user", name, position, colour)
        SELECT owner_id, group_name, min(group_position), min(colour)
        FROM stash.transaction_category WHERE active GROUP BY group_name;

    INSERT INTO stash.category ("user", parent_id, name, position, colour, tabler_icon, preset)
        SELECT owner_id, g.id, t.name, t.position, t.colour, t.icon, t.id
        FROM stash.transaction_category t JOIN stash.category g
          ON g."user" = owner_id AND g.parent_id IS NULL AND g.name = t.group_name
        WHERE t.active;
END
$$;
SELECT stash.seed_categories(id) FROM stash."user";

CREATE FUNCTION stash.seed_user_categories() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    PERFORM stash.seed_categories(NEW.id);
    RETURN NEW;
END
$$;
CREATE TRIGGER seed_user_categories AFTER INSERT ON stash."user"
    FOR EACH ROW EXECUTE FUNCTION stash.seed_user_categories();

CREATE OR REPLACE FUNCTION stash.stash_transaction_category_names(p_user text) RETURNS SETOF text
LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT name FROM stash.category WHERE "user" = p_user AND parent_id IS NOT NULL
$$;

-- Change every name-based reference together. Keep the earliest order when two
-- categories merge and invalidate drafts still referencing the previous name.
CREATE FUNCTION stash.replace_category_name(owner_id text, previous text, replacement text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    UPDATE stash.transaction_rule SET category = replacement
        WHERE "user" = owner_id AND category = previous;
    UPDATE stash.transaction_annotation SET category = replacement, updated_at = now()
        WHERE "user" = owner_id AND category = previous;
    UPDATE stash.budget_assignment SET category = replacement, updated_at = now()
        WHERE "user" = owner_id AND category = previous;
    UPDATE stash.budget_editor_state e SET revision = gen_random_uuid()::text, updated_at = now(),
        category_order = ARRAY(
            SELECT label FROM unnest(array_replace(e.category_order, previous, replacement))
                WITH ORDINALITY AS labels(label, ordinal)
            WHERE label IS NOT NULL GROUP BY label ORDER BY min(ordinal)
        ) WHERE e."user" = owner_id;
END
$$;

CREATE FUNCTION stash.rename_category() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    PERFORM stash.replace_category_name(NEW."user", OLD.name, NEW.name);
    RETURN NEW;
END
$$;
CREATE TRIGGER rename_category AFTER UPDATE OF name ON stash.category
    FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL AND OLD.name IS DISTINCT FROM NEW.name)
    EXECUTE FUNCTION stash.rename_category();

-- The resource projector resolves transaction.payload.category to redbark_category.id.
-- Project that same identity here. An unresolved child waits for the parent's page.
CREATE FUNCTION stash.sync_redbark_category() RETURNS trigger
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
        SELECT g.id INTO group_id FROM stash.redbark_category p
            JOIN stash.category g ON g.id = p.stash_category_id AND g."user" = owner_id
            WHERE p.id = NEW.parent_id AND p.user_redbark_id = NEW.user_redbark_id
              AND p.deleted_at IS NULL AND p.archived IS NOT TRUE AND g.parent_id IS NULL;
        IF group_id IS NULL THEN RETURN NEW; END IF;
    ELSIF NOT (NEW.payload ? 'parent') AND NOT EXISTS (
        SELECT 1 FROM stash.redbark_category WHERE parent_id = NEW.id
    ) THEN
        -- Older standalone records predate explicit null parents in Redbark v2.
        SELECT id INTO group_id FROM stash.category
            WHERE "user" = owner_id AND parent_id IS NULL ORDER BY name = 'Other' DESC, position, id LIMIT 1;
        IF group_id IS NULL THEN RETURN NEW; END IF;
    END IF;

    -- Keep user edits and explicit merges across subsequent snapshots.
    SELECT * INTO current_row FROM stash.category
        WHERE id = NEW.stash_category_id AND "user" = owner_id;
    IF current_row.customised THEN RETURN NEW; END IF;

    SELECT id INTO target_id FROM stash.category
        WHERE "user" = owner_id AND (parent_id IS NULL) = (group_id IS NULL)
          AND stash.category_key(name) = stash.category_key(label);

    IF target_id IS NULL AND current_row.id IS NOT NULL AND current_row.preset IS NULL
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
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER sync_redbark_category AFTER INSERT OR UPDATE OF payload, parent_id, deleted_at, tabler_icon
    ON stash.redbark_category FOR EACH ROW EXECUTE FUNCTION stash.sync_redbark_category();

-- Backfill groups first, then link leaves to them regardless of historical import order.
UPDATE stash.redbark_category SET parent_id = parent_id WHERE parent_id IS NULL;
UPDATE stash.redbark_category SET parent_id = parent_id WHERE parent_id IS NOT NULL;

-- Preserve manually assigned labels even when a connection has been removed. Migrate
-- the two former budget-only labels and discard ordering-only ghosts.
DO $$
DECLARE
    item record;
    target text;
BEGIN
    FOR item IN
        SELECT "user", category FROM stash.budget_assignment
        UNION SELECT "user", category FROM stash.transaction_rule
        UNION SELECT "user", category FROM stash.transaction_annotation
        UNION SELECT "user", unnest(category_order) FROM stash.budget_editor_state
    LOOP
        IF item.category IS NULL OR item.category = 'Uncategorised' THEN CONTINUE; END IF;
        SELECT name INTO target FROM stash.category WHERE "user" = item."user" AND parent_id IS NOT NULL
            AND stash.category_key(name) = stash.category_key(CASE item.category
                WHEN 'Hobbies' THEN 'Hobbies & Side Projects'
                WHEN 'Loan repayments' THEN 'Debt Payments'
                ELSE item.category END);
        IF target IS NULL AND length(btrim(item.category)) BETWEEN 1 AND 100 AND (
            EXISTS (SELECT 1 FROM stash.budget_assignment WHERE "user" = item."user" AND category = item.category)
            OR EXISTS (SELECT 1 FROM stash.transaction_rule WHERE "user" = item."user" AND category = item.category)
            OR EXISTS (SELECT 1 FROM stash.transaction_annotation WHERE "user" = item."user" AND category = item.category)
        ) THEN
            target := btrim(item.category);
            INSERT INTO stash.category ("user", parent_id, name, position, customised)
                SELECT item."user", id, target, 100, true FROM stash.category
                WHERE "user" = item."user" AND parent_id IS NULL AND name = 'Other';
        END IF;
        IF target IS DISTINCT FROM item.category THEN
            PERFORM stash.replace_category_name(item."user", item.category, target);
        END IF;
    END LOOP;
END
$$;

-- The scheduled digest uses the same local name as the transaction feed.
CREATE OR REPLACE FUNCTION stash.notification_spending(p_user text, p_from date, p_to date) RETURNS TABLE(day date, amount numeric, currency text, merchant text, category text, observed_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 select stash.income_receipt_date(t.date),-stash.wealth_bank_major(t.amount,t.currency),upper(coalesce(t.currency,'UNKNOWN')),
 left(coalesce(nullif(m.merchant_name,''),nullif(t.merchant_name,''),nullif(t.description,''),'Unknown merchant'),160),
 left(coalesce(n.category,r.category,local.name,'Uncategorised'),100),t.observed_at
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
