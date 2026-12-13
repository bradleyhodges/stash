-- A selection from the hosted catalogue maps to a private identity for each owner.
CREATE TABLE stash.merchant_local_identity (
    owner_id text NOT NULL REFERENCES stash."user"(id) ON DELETE CASCADE,
    merchant_id text PRIMARY KEY REFERENCES stash.merchant(id) ON DELETE CASCADE,
    hosted_id text CHECK (length(hosted_id) BETWEEN 1 AND 128),
    UNIQUE (owner_id, hosted_id),
    UNIQUE (owner_id, merchant_id)
);

CREATE TABLE stash.merchant_correction (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL,
    request_id uuid NOT NULL,
    merchant_id text NOT NULL,
    connection_id text NOT NULL,
    account_id text NOT NULL,
    transaction_id text NOT NULL,
    previous_correction_id uuid REFERENCES stash.merchant_correction(id) ON DELETE SET NULL,
    descriptor_key text,
    raw_name_key text,
    currency text,
    direction smallint,
    needs_backfill boolean NOT NULL DEFAULT false,
    similar_count integer NOT NULL DEFAULT 0 CHECK (similar_count >= 0),
    undone_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner_id, request_id),
    FOREIGN KEY (owner_id, merchant_id)
        REFERENCES stash.merchant_local_identity(owner_id, merchant_id) ON DELETE CASCADE,
    CHECK (descriptor_key IS NULL OR (
        length(descriptor_key) BETWEEN 4 AND 512
        AND currency IS NOT NULL AND currency ~ '^[A-Z]{3}$'
        AND direction IS NOT NULL AND direction IN (-1, 1)
    ))
);

-- Permit one active automatic choice for a descriptor on an account.
CREATE UNIQUE INDEX merchant_correction_active_pattern_idx ON stash.merchant_correction
    (connection_id, account_id, descriptor_key, currency, direction)
    WHERE undone_at IS NULL AND descriptor_key IS NOT NULL;

CREATE INDEX merchant_correction_backfill_idx ON stash.merchant_correction (created_at, id)
    WHERE needs_backfill AND undone_at IS NULL;

ALTER TABLE stash.redbark_transaction
    ADD COLUMN merchant_correction_id uuid REFERENCES stash.merchant_correction(id) ON DELETE SET NULL,
    ADD COLUMN merchant_correction_manual boolean NOT NULL DEFAULT false;

CREATE INDEX redbark_transaction_correction_idx ON stash.redbark_transaction (merchant_correction_id)
    WHERE merchant_correction_id IS NOT NULL;

-- Manual rows deliberately have no rule version and must stay outside the stale scan.
DROP INDEX stash.redbark_transaction_rule_version_idx;
CREATE INDEX redbark_transaction_rule_version_idx ON stash.redbark_transaction
    (merchant_rule_version NULLS FIRST, user_redbark_id, account_id, id)
    WHERE deleted_at IS NULL AND merchant_correction_id IS NULL;

CREATE FUNCTION stash.merchant_correction_label(value text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path TO ''
    RETURN CASE WHEN length(value) <= 4096 THEN
        lower(btrim(regexp_replace(normalize(value, NFKC), '[[:space:]]+', ' ', 'g')))
    END;

CREATE INDEX redbark_transaction_correction_descriptor_idx ON stash.redbark_transaction
    (user_redbark_id, account_id, stash.merchant_correction_label(description), upper(currency), sign(amount))
    WHERE deleted_at IS NULL AND duplicate_of_id IS NULL AND merchant_correction_id IS NULL
        AND length(stash.merchant_correction_label(description)) BETWEEN 4 AND 512;

ALTER TABLE stash.merchant_local_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE stash.merchant_correction ENABLE ROW LEVEL SECURITY;

CREATE POLICY merchant_local_identity_app ON stash.merchant_local_identity
    FOR ALL TO stash_app USING (true) WITH CHECK (true);
CREATE POLICY merchant_correction_app ON stash.merchant_correction
    FOR ALL TO stash_app USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON stash.merchant_local_identity, stash.merchant_correction TO stash_app;
REVOKE ALL ON FUNCTION stash.merchant_correction_label(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.merchant_correction_label(text) TO stash_app;

CREATE OR REPLACE FUNCTION stash.merchant_link_transaction() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO ''
AS $body$
DECLARE n text; d text; c text; k text; mid text;
BEGIN
 IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;

 -- A bank replay cannot clear a manual selection. Reconsider inherited selections
 -- when their provider input changes using the normal matching pipeline.
 IF NEW.merchant_correction_id IS NOT NULL THEN
   IF NEW.merchant_correction_manual THEN RETURN NEW; END IF;
   IF TG_OP='UPDATE' AND NEW.payload IS NOT DISTINCT FROM OLD.payload
      AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN RETURN NEW; END IF;
   NEW.merchant_correction_id := NULL;
   NEW.merchant_correction_manual := false;
 END IF;

 -- A provider replay or an unrelated payload edit leaves a valid rule result intact.
 IF TG_OP='UPDATE' AND NEW.merchant_rule_id IS NOT NULL
    AND NEW.payload->'description' IS NOT DISTINCT FROM OLD.payload->'description'
    AND NEW.payload->'amount' IS NOT DISTINCT FROM OLD.payload->'amount'
    AND NEW.payload->'merchant_name' IS NOT DISTINCT FROM OLD.payload->'merchant_name'
    AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN RETURN NEW; END IF;

 n := nullif(stash.merchant_safe_label(NEW.payload->>'merchant_name'),'');
 IF lower(n) IN ('null','unknown','n/a') THEN n := NULL; END IF;
 d := stash.merchant_safe_label(NEW.payload->>'description');
 IF n IS NULL AND d = '' THEN NEW.merchant_id := NULL; RETURN NEW; END IF;
 -- Only explicit country metadata; never infer transaction country from account/currency.
 c := upper(NEW.payload->>'country_code');
 IF c IS NULL OR c !~ '^[A-Z]{2}$' THEN
   c := CASE substring(d FROM ' ([A-Z]{3})$') WHEN 'AUS' THEN 'AU' WHEN 'USA' THEN 'US' WHEN 'GBR' THEN 'GB' WHEN 'NZL' THEN 'NZ' ELSE NULL END;
 END IF;
 k := (CASE WHEN n IS NULL THEN 'descriptor:' ELSE 'name:' END) || lower(coalesce(n,d)) || ':' || coalesce(c,'');
 INSERT INTO stash.merchant(lookup_key,merchant_name,descriptor,country_code) VALUES(k,n,d,c)
 ON CONFLICT(lookup_key) DO UPDATE SET last_seen_at=now() RETURNING id INTO mid;
 NEW.merchant_id := mid;
 INSERT INTO stash.merchant_enrichment_job(merchant_id) VALUES(mid) ON CONFLICT(merchant_id) DO NOTHING;
 UPDATE stash.merchant_enrichment_job j SET state='pending',stage='identify',attempts=0,research_attempt=0,available_at=now(),last_error=NULL,updated_at=now()
 FROM stash.merchant m WHERE j.merchant_id=mid AND m.id=mid AND j.state='idle' AND j.available_at<=now()
 AND (m.identity IS NULL OR m.refresh_after<=now());
 RETURN NEW;
END
$body$;

CREATE OR REPLACE FUNCTION stash.merchant_invalidate_rule() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO ''
AS $body$
BEGIN
    IF TG_OP='UPDATE' AND NEW.merchant_rule_id IS NOT NULL
       AND NEW.merchant_id IS NOT DISTINCT FROM OLD.merchant_id
       AND NEW.payload->'description' IS NOT DISTINCT FROM OLD.payload->'description'
       AND NEW.payload->'amount' IS NOT DISTINCT FROM OLD.payload->'amount'
       AND NEW.payload->'merchant_name' IS NOT DISTINCT FROM OLD.payload->'merchant_name'
       AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN RETURN NEW; END IF;

    NEW.merchant_rule_id := NULL;
    NEW.merchant_rule_version := NULL;
    RETURN NEW;
END
$body$;

-- Resolve explicit decisions before the existing duplicate merge
-- moves reviews and links. Inherited selections remain in their original account.
CREATE FUNCTION stash.merge_merchant_corrected_redbark_transaction(
    p_user text, p_link text, p_source text, p_target text
) RETURNS boolean LANGUAGE plpgsql SET search_path TO ''
AS $body$
DECLARE source_row stash.redbark_transaction%ROWTYPE; target_row stash.redbark_transaction%ROWTYPE;
BEGIN
    PERFORM t.id FROM stash.redbark_transaction t
    JOIN stash.user_redbark c ON c.id=t.user_redbark_id AND c."user"=p_user
    WHERE t.user_redbark_id=p_link AND t.id IN (p_source,p_target)
    ORDER BY t.id FOR UPDATE OF t;

    SELECT t.* INTO source_row FROM stash.redbark_transaction t
    JOIN stash.user_redbark c ON c.id=t.user_redbark_id AND c."user"=p_user
    WHERE t.user_redbark_id=p_link AND t.id=p_source AND t.merchant_correction_manual;
    SELECT t.* INTO target_row FROM stash.redbark_transaction t
    WHERE t.user_redbark_id=p_link AND t.id=p_target AND t.merchant_correction_manual;

    IF source_row.merchant_correction_id IS NOT NULL AND target_row.merchant_correction_id IS NOT NULL
        AND source_row.merchant_id IS DISTINCT FROM target_row.merchant_id THEN RETURN false; END IF;
    IF NOT stash.merge_redbark_transaction(p_user,p_link,p_source,p_target) THEN RETURN false; END IF;

    IF source_row.merchant_correction_id IS NOT NULL AND target_row.merchant_correction_id IS NULL THEN
        UPDATE stash.redbark_transaction
        SET merchant_id=source_row.merchant_id, merchant_correction_id=source_row.merchant_correction_id,
            merchant_correction_manual=true, merchant_rule_id=NULL, merchant_rule_version=NULL
        WHERE user_redbark_id=p_link AND id=p_target;
    END IF;

    RETURN true;
END
$body$;

REVOKE ALL ON FUNCTION stash.merge_merchant_corrected_redbark_transaction(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.merge_merchant_corrected_redbark_transaction(text,text,text,text) TO stash_app;
