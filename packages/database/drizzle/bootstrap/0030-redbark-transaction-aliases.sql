-- Retain the provider projection and the original identity for old links and repeat imports.
ALTER TABLE stash.redbark_transaction
    ADD COLUMN duplicate_of_id text,
    ADD CONSTRAINT redbark_transaction_owner_id UNIQUE (user_redbark_id, id),
    ADD CONSTRAINT redbark_transaction_duplicate_owner_fk
        FOREIGN KEY (user_redbark_id, duplicate_of_id)
        REFERENCES stash.redbark_transaction (user_redbark_id, id),
    ADD CONSTRAINT redbark_transaction_duplicate_hidden
        CHECK (duplicate_of_id IS NULL OR (duplicate_of_id <> id AND deleted_at IS NOT NULL));

CREATE INDEX redbark_transaction_remote_identity
    ON stash.redbark_transaction (user_redbark_id, remote_id);
CREATE INDEX redbark_transaction_duplicate_target
    ON stash.redbark_transaction (user_redbark_id, duplicate_of_id) WHERE duplicate_of_id IS NOT NULL;

CREATE FUNCTION stash.keep_redbark_transaction_alias_hidden() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
    IF NEW.duplicate_of_id IS NOT NULL THEN
        NEW.deleted_at := coalesce(NEW.deleted_at, OLD.deleted_at, now());
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER keep_redbark_transaction_alias_hidden
BEFORE UPDATE OF deleted_at, duplicate_of_id ON stash.redbark_transaction
FOR EACH ROW EXECUTE FUNCTION stash.keep_redbark_transaction_alias_hidden();

-- Resolve the full original identity before resolving its current owner-scoped destination.
CREATE FUNCTION stash.resolve_bank_transaction(p_user text, p_link text, p_account text, p_id text)
RETURNS TABLE (connection_id text, account_id text, transaction_id text)
LANGUAGE sql STABLE SET search_path TO '' AS $$
    SELECT target.user_redbark_id, target.account_id, target.id
    FROM stash.redbark_transaction source
    JOIN stash.user_redbark link ON link.id=source.user_redbark_id AND link."user"=p_user
    JOIN stash.redbark_transaction target ON target.user_redbark_id=source.user_redbark_id
        AND target.id=coalesce(source.duplicate_of_id, source.id)
    JOIN stash.redbark_account account ON account.user_redbark_id=target.user_redbark_id
        AND account.id=target.account_id AND account."user"=p_user AND account.deleted_at IS NULL
    WHERE source.user_redbark_id=p_link AND source.account_id=p_account AND source.id=p_id
        AND target.deleted_at IS NULL
$$;

-- The worker checks provider identity and holds the same owner lock as application mutations.
CREATE FUNCTION stash.merge_redbark_transaction(p_user text, p_link text, p_source text, p_target text)
RETURNS boolean LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE
    source_row stash.redbark_transaction%ROWTYPE;
    target_row stash.redbark_transaction%ROWTYPE;
    source_note stash.transaction_annotation%ROWTYPE;
    target_note stash.transaction_annotation%ROWTYPE;
    source_income stash.income_assignment%ROWTYPE;
    target_income stash.income_assignment%ROWTYPE;
    source_seed jsonb;
    target_seed jsonb;
    legacy_match_conflict boolean;
BEGIN
    SELECT t.* INTO source_row FROM stash.redbark_transaction t
    JOIN stash.user_redbark u ON u.id=t.user_redbark_id AND u."user"=p_user
    WHERE t.user_redbark_id=p_link AND t.id=p_source AND t.duplicate_of_id IS NULL;
    SELECT * INTO target_row FROM stash.redbark_transaction
    WHERE user_redbark_id=p_link AND id=p_target;
    IF source_row.id IS NULL OR target_row.id IS NULL OR source_row.id=target_row.id
        OR source_row.remote_id<>target_row.remote_id THEN
        RETURN false;
    END IF;

    -- Decline a merge when selecting a single review would overwrite a user decision.
    SELECT * INTO source_note FROM stash.transaction_annotation
    WHERE "user"=p_user AND user_redbark_id=p_link AND account_id=source_row.account_id AND transaction_id=p_source;
    SELECT * INTO target_note FROM stash.transaction_annotation
    WHERE "user"=p_user AND user_redbark_id=p_link AND account_id=target_row.account_id AND transaction_id=p_target;
    IF source_note.id IS NOT NULL AND target_note.id IS NOT NULL AND (
        source_note.category<>target_note.category OR source_note.is_transfer<>target_note.is_transfer
        OR (source_note.note<>'' AND target_note.note<>'' AND source_note.note<>target_note.note)
        OR (source_note.budget_id IS NOT NULL AND target_note.budget_id IS NOT NULL
            AND source_note.budget_id<>target_note.budget_id)
    ) THEN
        RETURN false;
    END IF;

    SELECT * INTO source_income FROM stash.income_assignment
    WHERE "user"=p_user AND provider='bank' AND connection_id=p_link
        AND account_id=source_row.account_id AND transaction_id=p_source;
    SELECT * INTO target_income FROM stash.income_assignment
    WHERE "user"=p_user AND provider='bank' AND connection_id=p_link
        AND account_id=target_row.account_id AND transaction_id=p_target;
    IF source_income.id IS NOT NULL AND (
        (target_income.id IS NOT NULL AND (source_income.target_type, source_income.target_id)
            IS DISTINCT FROM (target_income.target_type, target_income.target_id))
        OR target_row.status IS DISTINCT FROM 'posted' OR coalesce(target_row.amount,0)<=0
        OR NOT coalesce(stash.income_target_accepts(p_user, source_income.target_type,
            source_income.target_id, 'bank', target_row.account_id, upper(target_row.currency)), false)
    ) THEN
        RETURN false;
    END IF;

    source_seed := jsonb_build_object('connectionId',p_link,'accountId',source_row.account_id,'transactionId',p_source);
    target_seed := jsonb_build_object('connectionId',p_link,'accountId',target_row.account_id,'transactionId',p_target);
    IF EXISTS (SELECT 1 FROM stash.budget_matching_rule former JOIN stash.budget_matching_rule current_rule
        ON current_rule."user"=former."user" AND current_rule.id<>former.id
        WHERE former."user"=p_user AND former.seed_transactions @> jsonb_build_array(source_seed)
            AND current_rule.seed_transactions @> jsonb_build_array(target_seed)) THEN
        RETURN false;
    END IF;

    -- Older installations can retain bill payment matches from the former matcher.
    IF to_regclass('stash.bill_payment_match') IS NOT NULL THEN
        EXECUTE 'SELECT EXISTS (SELECT 1 FROM stash.bill_payment_match a
            JOIN stash.bill_payment_match b ON b."user"=a."user"
            WHERE a."user"=$1 AND a.transaction_id=$2 AND b.transaction_id=$3
                AND (a.rule_id,a.paid_on,a.amount) IS DISTINCT FROM (b.rule_id,b.paid_on,b.amount))'
        INTO legacy_match_conflict USING p_user,p_source,p_target;
        IF legacy_match_conflict THEN RETURN false; END IF;
    END IF;

    -- Promote a surviving projection if the preferred provider account was removed.
    IF target_row.duplicate_of_id IS NOT NULL THEN
        UPDATE stash.redbark_transaction SET duplicate_of_id=NULL, deleted_at=NULL
        WHERE user_redbark_id=p_link AND id=p_target;
    END IF;

    IF source_note.id IS NOT NULL THEN
        IF target_note.id IS NULL THEN
            UPDATE stash.transaction_annotation SET account_id=target_row.account_id, transaction_id=p_target
            WHERE id=source_note.id;
        ELSE
            UPDATE stash.transaction_annotation SET note=coalesce(nullif(target_note.note,''),source_note.note),
                budget_id=coalesce(target_note.budget_id,source_note.budget_id),
                updated_at=greatest(target_note.updated_at,source_note.updated_at)
            WHERE id=target_note.id;
            DELETE FROM stash.transaction_annotation WHERE id=source_note.id;
        END IF;
    END IF;

    IF source_income.id IS NOT NULL THEN
        IF target_income.id IS NULL THEN
            UPDATE stash.income_assignment SET account_id=target_row.account_id, transaction_id=p_target
            WHERE id=source_income.id;
        ELSE
            DELETE FROM stash.income_assignment WHERE id=source_income.id;
        END IF;
    END IF;

    -- Keep the order of examples and collapse two references to the merged transaction.
    UPDATE stash.budget_matching_rule rule SET seed_transactions=(
        SELECT jsonb_agg(seed ORDER BY first_position)
        FROM (
            SELECT item.seed, min(element.position) AS first_position
            FROM jsonb_array_elements(rule.seed_transactions) WITH ORDINALITY AS element(value,position)
            CROSS JOIN LATERAL (SELECT CASE WHEN element.value @> source_seed OR element.value @> target_seed
                THEN target_seed ELSE element.value END AS seed) item
            GROUP BY item.seed
        ) ordered
    )
    WHERE rule."user"=p_user AND rule.seed_transactions @> jsonb_build_array(source_seed);

    IF to_regclass('stash.bill_payment_match') IS NOT NULL THEN
        EXECUTE 'DELETE FROM stash.bill_payment_match a WHERE a."user"=$1 AND a.transaction_id=$2
            AND EXISTS (SELECT 1 FROM stash.bill_payment_match b WHERE b."user"=$1 AND b.transaction_id=$3)'
        USING p_user,p_source,p_target;
        EXECUTE 'UPDATE stash.bill_payment_match SET transaction_id=$3 WHERE "user"=$1 AND transaction_id=$2'
        USING p_user,p_source,p_target;
    END IF;

    -- Flatten older aliases so bookmarks resolve in one step after another re-link.
    UPDATE stash.redbark_transaction SET duplicate_of_id=p_target
    WHERE user_redbark_id=p_link AND (id=p_source OR duplicate_of_id=p_source);
    RETURN true;
END
$$;

REVOKE ALL ON FUNCTION stash.resolve_bank_transaction(text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION stash.merge_redbark_transaction(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.resolve_bank_transaction(text,text,text,text) TO stash_app;
GRANT EXECUTE ON FUNCTION stash.merge_redbark_transaction(text,text,text,text) TO stash_app;
