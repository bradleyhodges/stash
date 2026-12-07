-- Retained SQL clients must accept the same versioned credentials as the application.
DO $migration$
DECLARE
    routine regprocedure;
    definition text;
BEGIN
    FOREACH routine IN ARRAY ARRAY[
        'stash.stripe_cache_rows(text,uuid,jsonb,boolean)'::regprocedure,
        'stash.stripe_claim(integer)'::regprocedure,
        'stash.stripe_connect(text,text,text,boolean,text)'::regprocedure,
        'stash.stripe_request_sync(text,text)'::regprocedure
    ] LOOP
        definition := pg_get_functiondef(routine);
        definition := replace(
            definition,
            'stripe_api_key like ''v1.%''',
            'stripe_api_key like any (array[''v1.%'', ''v2.%''])'
        );
        definition := replace(
            definition,
            'p_encrypted_key not like ''v1.%''',
            'not (p_encrypted_key like any (array[''v1.%'', ''v2.%'']))'
        );
        EXECUTE definition;
    END LOOP;
END
$migration$;
