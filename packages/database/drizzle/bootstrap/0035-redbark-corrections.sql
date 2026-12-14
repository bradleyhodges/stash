-- A reference-only bank replay must preserve inherited merchant corrections.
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
   IF TG_OP='UPDATE' AND NEW.payload->'description' IS NOT DISTINCT FROM OLD.payload->'description'
      AND NEW.payload->'merchant_name' IS NOT DISTINCT FROM OLD.payload->'merchant_name'
      AND NEW.payload->'amount' IS NOT DISTINCT FROM OLD.payload->'amount'
      AND NEW.payload->'status' IS NOT DISTINCT FROM OLD.payload->'status'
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

-- Only promote an existing alias of a retired projection. Two live, independent
-- transactions still require the full conflict checks in the ordinary merge.
CREATE FUNCTION stash.promote_redbark_transaction(p_user text, p_link text, p_source text, p_target text)
RETURNS boolean LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE
    canonical stash.redbark_transaction%ROWTYPE;
BEGIN
    SELECT old.* INTO canonical FROM stash.redbark_transaction old
    JOIN stash.user_redbark u ON u.id=old.user_redbark_id AND u."user"=p_user
    JOIN stash.redbark_transaction live ON live.user_redbark_id=u.id AND live.id=p_target
        AND live.duplicate_of_id=old.id AND live.remote_id=old.remote_id
    JOIN stash.redbark_account a ON a.id=live.account_id AND a.user_redbark_id=u.id
        AND a."user"=p_user AND a.deleted_at IS NULL
    WHERE old.user_redbark_id=p_link AND old.id=p_source AND old.deleted_at IS NOT NULL
        AND old.duplicate_of_id IS NULL
    FOR UPDATE OF old,live;
    IF NOT FOUND THEN RETURN false; END IF;

    -- The retired canonical row carries the latest choice. Its alias may still
    -- carry a previous correction copied at the time of the first merge.
    IF NOT stash.merge_redbark_transaction(p_user,p_link,p_source,p_target) THEN
        -- Conflicting or ineligible assignments stay on their original account
        -- for review. Restore visibility independently of moving those records.
        UPDATE stash.redbark_transaction SET duplicate_of_id=NULL, deleted_at=NULL
        WHERE user_redbark_id=p_link AND id=p_target AND duplicate_of_id=p_source;
        IF NOT FOUND THEN RETURN false; END IF;

        UPDATE stash.redbark_transaction SET duplicate_of_id=p_target
        WHERE user_redbark_id=p_link AND (id=p_source OR duplicate_of_id=p_source);
    END IF;

    IF canonical.merchant_correction_id IS NOT NULL THEN
        UPDATE stash.redbark_transaction SET merchant_id=canonical.merchant_id,
            merchant_correction_id=canonical.merchant_correction_id,
            merchant_correction_manual=canonical.merchant_correction_manual,
            merchant_rule_id=NULL, merchant_rule_version=NULL
        WHERE user_redbark_id=p_link AND id=p_target;
    ELSE
        -- An undo on the canonical row must not revive an older manual choice
        UPDATE stash.redbark_transaction SET merchant_correction_id=NULL,
            merchant_correction_manual=false, payload=payload
        WHERE user_redbark_id=p_link AND id=p_target AND merchant_correction_id IS NOT NULL;
    END IF;

    RETURN true;
END
$$;

REVOKE ALL ON FUNCTION stash.promote_redbark_transaction(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.promote_redbark_transaction(text,text,text,text) TO stash_app;
