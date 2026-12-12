-- Share confirmed transfer pairs between the transaction feed and bill matching.
CREATE FUNCTION stash.stash_transaction_transfer_pairs(
    p_user text,
    p_from date DEFAULT NULL,
    p_to date DEFAULT NULL
)
RETURNS TABLE (
    out_connection text,
    out_account text,
    out_id text,
    in_connection text,
    in_account text,
    in_id text
)
LANGUAGE sql STABLE
SET search_path TO ''
SET jit TO 'off'
AS $pairs$
    WITH accounts AS MATERIALIZED (
        SELECT a.id, a.user_redbark_id,
            regexp_replace(a.account_number, '[^0-9]', '', 'g') AS number,
            count(*) OVER (PARTITION BY regexp_replace(a.account_number, '[^0-9]', '', 'g')) AS number_owners
        FROM stash.redbark_account a
        JOIN stash.user_redbark u ON u.id=a.user_redbark_id AND u."user"=p_user
        WHERE a."user"=p_user AND a.deleted_at IS NULL
    ), owned AS MATERIALIZED (
        SELECT t.id,t.user_redbark_id,t.account_id,t.amount,
            a.number,a.number_owners,
            CASE
                WHEN t.date ~ '^\d{4}-\d{2}-\d{2}$'
                    AND pg_catalog.pg_input_is_valid(t.date || 'T00:00:00+08:00','pg_catalog.timestamptz')
                    THEN (t.date || 'T00:00:00+08:00')::timestamptz
                WHEN t.date ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
                    AND pg_catalog.pg_input_is_valid(t.date,'pg_catalog.timestamptz')
                    THEN t.date::timestamptz
            END AS instant,
            upper(t.currency) AS pair_currency,
            CASE WHEN strpos(upper(t.description),'TRANSFER')>0
                THEN substring(upper(t.description) FROM '\mTRANSFER\s+([0-9]{6,})\M')
            END AS token,
            nullif(btrim(t.reference),'') AS pair_reference,
            CASE WHEN strpos(upper(t.description),'TO')>0
                THEN regexp_replace(substring(upper(t.description) FROM '\mTO\s+([0-9][0-9 -]{5,})'), '[^0-9]', '', 'g')
            END AS to_number,
            CASE WHEN strpos(upper(t.description),'FROM')>0
                THEN regexp_replace(substring(upper(t.description) FROM '\mFROM\s+([0-9][0-9 -]{5,})'), '[^0-9]', '', 'g')
            END AS from_number
        FROM stash.redbark_transaction t
        JOIN accounts a ON a.id=t.account_id AND a.user_redbark_id=t.user_redbark_id
        WHERE t.deleted_at IS NULL AND t.status='posted' AND t.amount<>0
            -- A competing leg can be six Perth calendar days from the selected debit.
            -- Pad the raw timestamp bounds by two more days for UTC offsets.
            AND (p_from IS NULL OR t.date>=to_char(p_from-8,'YYYY-MM-DD'))
            AND (p_to IS NULL OR t.date<to_char(p_to+8,'YYYY-MM-DD'))
    ), eligible AS MATERIALIZED (
        SELECT id,user_redbark_id,account_id,amount,pair_currency,token,pair_reference,
            to_number,from_number,number,number_owners,
            (instant AT TIME ZONE 'Australia/Perth')::date AS day
        FROM owned WHERE instant IS NOT NULL
            AND pair_currency ~ '^[A-Z]{3}$'
    ), candidates AS MATERIALIZED (
        SELECT o.user_redbark_id AS out_connection,o.account_id AS out_account,o.id AS out_id,
            i.user_redbark_id AS in_connection,i.account_id AS in_account,i.id AS in_id,
            o.day AS out_day,
            count(*) OVER (PARTITION BY o.user_redbark_id,o.account_id,o.id) AS outgoing_candidates,
            count(*) OVER (PARTITION BY i.user_redbark_id,i.account_id,i.id) AS incoming_candidates
        FROM eligible o JOIN eligible i
            ON i.amount=-o.amount AND i.pair_currency=o.pair_currency
            AND i.day BETWEEN o.day-3 AND o.day+3
            AND (i.user_redbark_id,i.account_id)<>(o.user_redbark_id,o.account_id)
        WHERE o.amount<0 AND i.amount>0 AND (
            (o.token IS NOT NULL AND o.token=i.token)
            OR (length(o.pair_reference)>=8 AND length(i.pair_reference)>=8
                AND o.pair_reference ~ '[0-9]{6}' AND i.pair_reference ~ '[0-9]{6}'
                AND (starts_with(o.pair_reference,i.pair_reference) OR starts_with(i.pair_reference,o.pair_reference)))
            OR (length(o.to_number)>=6 AND o.to_number=i.number AND i.number_owners=1)
            OR (length(i.from_number)>=6 AND i.from_number=o.number AND o.number_owners=1)
        )
    )
    SELECT c.out_connection,c.out_account,c.out_id,c.in_connection,c.in_account,c.in_id
    FROM candidates c
    WHERE c.outgoing_candidates=1 AND c.incoming_candidates=1
        AND (p_from IS NULL OR c.out_day>=p_from)
        AND (p_to IS NULL OR c.out_day<p_to);
$pairs$;

REVOKE ALL ON FUNCTION stash.stash_transaction_transfer_pairs(text,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.stash_transaction_transfer_pairs(text,date,date) TO stash_app;

CREATE OR REPLACE FUNCTION stash.stash_transaction_feed(p_user text, p_accounts text[] DEFAULT '{}'::text[], p_direction text DEFAULT 'any'::text, p_search text DEFAULT ''::text, p_selection jsonb DEFAULT NULL::jsonb, p_page integer DEFAULT 1, p_limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    SET statement_timeout TO '12s'
    SET lock_timeout TO '2s'
    SET jit TO 'off'
    AS $_$
DECLARE v_result jsonb;
BEGIN
    IF p_user IS NULL OR length(p_user) NOT BETWEEN 1 AND 200
        OR p_page IS NULL OR p_page < 1 OR p_page > 1000000
        OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200
        OR p_direction IS NULL OR p_direction NOT IN ('any','income','expense')
        OR p_search IS NULL OR length(p_search) > 100
        OR p_accounts IS NULL OR cardinality(p_accounts) > 100
        OR EXISTS (SELECT 1 FROM unnest(p_accounts) a WHERE a IS NULL OR length(a) NOT BETWEEN 1 AND 200)
    THEN RAISE EXCEPTION 'Invalid transaction feed selection' USING ERRCODE='22023'; END IF;
    IF p_selection IS NOT NULL THEN
        IF jsonb_typeof(p_selection) <> 'array' THEN
            RAISE EXCEPTION 'Invalid transaction feed selection' USING ERRCODE='22023';
        END IF;
        IF jsonb_array_length(p_selection) > 10000 OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(p_selection) item
            WHERE jsonb_typeof(item) <> 'object'
                OR coalesce(length(item->>'id'),0) NOT BETWEEN 1 AND 200
                OR coalesce(length(item->>'user_redbark_id'),0) NOT BETWEEN 1 AND 200
                OR coalesce(length(item->>'account_id'),0) NOT BETWEEN 1 AND 200
        ) THEN RAISE EXCEPTION 'Invalid transaction feed selection' USING ERRCODE='22023'; END IF;
    END IF;
    WITH owned AS MATERIALIZED (
        SELECT t.id,t.user_redbark_id,t.account_id,t.date,t.description,t.reference,
            t.amount,t.currency,t.status,t.merchant_id,t.merchant_name,t.category_id,
            CASE
                WHEN t.date ~ '^\d{4}-\d{2}-\d{2}$'
                    AND pg_catalog.pg_input_is_valid(t.date || 'T00:00:00+08:00','pg_catalog.timestamptz')
                    THEN (t.date || 'T00:00:00+08:00')::timestamptz
                WHEN t.date ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
                    AND pg_catalog.pg_input_is_valid(t.date,'pg_catalog.timestamptz')
                    THEN t.date::timestamptz
            END AS instant
        FROM stash.redbark_transaction t
        JOIN stash.redbark_account a ON a.id=t.account_id AND a.user_redbark_id=t.user_redbark_id
        JOIN stash.user_redbark u ON u.id=a.user_redbark_id AND u."user"=p_user
        WHERE t.deleted_at IS NULL AND a."user"=p_user AND a.deleted_at IS NULL
    ), confirmed AS MATERIALIZED (
        SELECT * FROM stash.stash_transaction_transfer_pairs(p_user)
    ), selection AS MATERIALIZED (
        SELECT s.user_redbark_id,s.account_id,s.id
        FROM jsonb_to_recordset(coalesce(p_selection,'[]')) AS s(user_redbark_id text,account_id text,id text)
    ), selected AS MATERIALIZED (
        SELECT o.id,o.user_redbark_id,o.account_id,o.date,o.description,o.reference,
            o.amount,o.currency,o.status,o.merchant_id,o.merchant_name,o.category_id,o.instant
        FROM owned o
        WHERE (cardinality(p_accounts)=0 OR o.account_id=ANY(p_accounts))
            AND (p_direction='any' OR (p_direction='income' AND o.amount>0) OR (p_direction='expense' AND o.amount<0))
            AND (p_search='' OR strpos(lower(coalesce(o.description,'')),lower(p_search))>0
                OR strpos(lower(coalesce(o.reference,'')),lower(p_search))>0
                OR strpos(lower(coalesce(o.merchant_name,'')),lower(p_search))>0
                OR EXISTS (SELECT 1 FROM stash.merchant m WHERE m.id=o.merchant_id
                    AND strpos(lower(coalesce(m.identity->>'brand','')),lower(p_search))>0))
            AND (p_selection IS NULL OR EXISTS (SELECT 1 FROM selection s
                WHERE (s.user_redbark_id,s.account_id,s.id)=(o.user_redbark_id,o.account_id,o.id)))
    ), pairs AS MATERIALIZED (
        SELECT c.* FROM confirmed c
        JOIN selected o ON (o.user_redbark_id,o.account_id,o.id)=(c.out_connection,c.out_account,c.out_id)
        JOIN selected i ON (i.user_redbark_id,i.account_id,i.id)=(c.in_connection,c.in_account,c.in_id)
    ), entries AS MATERIALIZED (
        SELECT o.*, p.in_id,p.in_connection,p.in_account
        FROM selected o
        LEFT JOIN pairs p ON (o.user_redbark_id,o.account_id,o.id)=(p.out_connection,p.out_account,p.out_id)
        WHERE NOT EXISTS (SELECT 1 FROM pairs p
            WHERE (o.user_redbark_id,o.account_id,o.id)=(p.in_connection,p.in_account,p.in_id))
    ), totals AS (
        SELECT (SELECT count(*) FROM selected) AS total,count(*) AS total_entries,
            least(p_page,greatest(1,ceil(count(*)::numeric/p_limit)::integer)) AS page FROM entries
    ), paged_entries AS MATERIALIZED (
        -- Limiting before window numbering enables top-N sorting for early pages.
        SELECT e.* FROM entries e
        ORDER BY (e.status='pending') DESC NULLS LAST,e.instant DESC NULLS LAST,e.user_redbark_id,e.account_id,e.id
        OFFSET ((SELECT page FROM totals)-1)*p_limit LIMIT p_limit
    ), page AS MATERIALIZED (
        SELECT e.*,row_number() OVER (
            ORDER BY (e.status='pending') DESC NULLS LAST,e.instant DESC NULLS LAST,
                e.user_redbark_id,e.account_id,e.id
        ) + ((SELECT page FROM totals)-1)*p_limit AS position
        FROM paged_entries e
    ), rows AS (
        SELECT p.position,0 AS leg,p.id,p.user_redbark_id,p.account_id,p.date,p.description,
            p.merchant_name,p.merchant_id,p.amount,p.currency,p.status,p.category_id,
            p.in_id AS transfer_counterpart_id,p.in_connection AS transfer_counterpart_connection_id,
            p.in_account AS transfer_counterpart_account_id
        FROM page p
        UNION ALL
        SELECT p.position,1,i.id,i.user_redbark_id,i.account_id,i.date,i.description,
            i.merchant_name,i.merchant_id,i.amount,i.currency,i.status,i.category_id,
            p.id,p.user_redbark_id,p.account_id
        FROM page p JOIN selected i ON (i.user_redbark_id,i.account_id,i.id)=(p.in_connection,p.in_account,p.in_id)
    ), presented AS (
        SELECT r.*,
            CASE WHEN r.amount<0 THEN c.in_account ELSE c.out_account END AS presentation_transfer_account_id,
            CASE WHEN r.amount<0 THEN c.in_connection ELSE c.out_connection END AS presentation_transfer_connection_id
        FROM rows r LEFT JOIN confirmed c
            ON (r.user_redbark_id,r.account_id,r.id)=(c.out_connection,c.out_account,c.out_id)
                OR (r.user_redbark_id,r.account_id,r.id)=(c.in_connection,c.in_account,c.in_id)
    )
    SELECT jsonb_build_object('total',t.total,'totalEntries',t.total_entries,'page',t.page,
        'rows',coalesce((SELECT jsonb_agg(to_jsonb(r)-'position'-'leg' ORDER BY r.position,r.leg) FROM presented r),'[]'::jsonb))
    INTO v_result FROM totals t;
    RETURN v_result;
END;
$_$;
