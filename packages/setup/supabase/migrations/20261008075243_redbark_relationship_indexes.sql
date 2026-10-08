-- Cover the composite ownership FK; keep embedded-only institution identities fresh.
CREATE INDEX redbark_account_owner_idx ON public.redbark_account(user_redbark_id,"user");

CREATE OR REPLACE FUNCTION public.redbark_project_resource(r public.redbark_resource, p_link_id text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
    u public.user_redbark;
    target_table text;
    institution jsonb;
BEGIN
    IF r.kind NOT IN ('account','account_item','institution','category','balance','account_details','holding','trade','transaction') THEN RETURN; END IF;
    FOR u IN SELECT * FROM public.user_redbark WHERE account_id=r.source_account_id AND (p_link_id IS NULL OR id=p_link_id) LOOP
        IF r.kind='account' THEN
            UPDATE public.user_redbark SET payload=r.payload,observed_at=r.observed_at,
                plan=r.payload->>'plan',status=r.payload->>'status',entitlements=r.payload->'entitlements',
                limits=r.payload->'limits',billing=r.payload->'billing',timezone=r.payload->>'timezone',
                api_version=r.payload->>'api_version',modified_at=r.observed_at WHERE id=u.id;
        ELSIF r.kind='institution' THEN
            INSERT INTO public.redbark_institution(user_redbark_id,provider,id,payload,directory_observed_at,observed_at,changed_at,deleted_at)
            VALUES(u.id,r.payload->>'provider',r.payload->>'id',r.payload,r.observed_at,r.observed_at,r.changed_at,r.deleted_at)
            ON CONFLICT(user_redbark_id,provider,id) DO UPDATE SET payload=EXCLUDED.payload,
                directory_observed_at=EXCLUDED.directory_observed_at,observed_at=EXCLUDED.observed_at,
                changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at;
        ELSIF r.kind='account_item' THEN
            institution:=r.payload->'institution';
            IF institution->>'id' IS NOT NULL THEN
                -- The account supplies real institution identity even if its directory is unavailable.
                INSERT INTO public.redbark_institution(user_redbark_id,provider,id,payload,observed_at,changed_at)
                VALUES(u.id,r.payload->>'provider',institution->>'id',institution,r.observed_at,r.changed_at)
                ON CONFLICT(user_redbark_id,provider,id) DO UPDATE SET
                    payload=EXCLUDED.payload,observed_at=EXCLUDED.observed_at,
                    changed_at=CASE WHEN redbark_institution.payload IS DISTINCT FROM EXCLUDED.payload THEN EXCLUDED.changed_at ELSE redbark_institution.changed_at END
                WHERE redbark_institution.directory_observed_at IS NULL;
            END IF;
            INSERT INTO public.redbark_account(user_redbark_id,id,"user",connection,provider,category,name,type,
                account_number,currency,status,institution_id,institution_name,institution_logo,is_livemode,last_updated_at,
                payload,observed_at,changed_at,deleted_at)
            VALUES(u.id,r.resource_id,u."user",r.payload->>'connection',r.payload->>'provider',r.payload->>'category',
                r.payload->>'name',r.payload->>'type',r.payload->>'account_number',r.payload->>'currency',r.payload->>'status',
                institution->>'id',institution->>'name',institution->>'logo',(r.payload->>'livemode')::boolean,
                (r.payload->>'last_updated_at')::timestamptz,r.payload,r.observed_at,r.changed_at,r.deleted_at)
            ON CONFLICT(user_redbark_id,id) DO UPDATE SET connection=EXCLUDED.connection,provider=EXCLUDED.provider,
                category=EXCLUDED.category,name=EXCLUDED.name,type=EXCLUDED.type,account_number=EXCLUDED.account_number,
                currency=EXCLUDED.currency,status=EXCLUDED.status,institution_id=EXCLUDED.institution_id,
                institution_name=EXCLUDED.institution_name,institution_logo=EXCLUDED.institution_logo,
                is_livemode=EXCLUDED.is_livemode,last_updated_at=EXCLUDED.last_updated_at,payload=EXCLUDED.payload,
                observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at;
        ELSIF r.kind='category' THEN
            INSERT INTO public.redbark_category(user_redbark_id,id,payload,parent_id,observed_at,changed_at,deleted_at)
            VALUES(u.id,r.resource_id,r.payload,
                (SELECT id FROM public.redbark_category WHERE user_redbark_id=u.id AND id=r.payload->>'parent'),
                r.observed_at,r.changed_at,r.deleted_at)
            ON CONFLICT(user_redbark_id,id) DO UPDATE SET payload=EXCLUDED.payload,parent_id=EXCLUDED.parent_id,
                observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at;
            -- Parents may arrive on later pages. Link them when observed without inventing rows.
            UPDATE public.redbark_category SET parent_id=r.resource_id
                WHERE user_redbark_id=u.id AND source_parent_id=r.resource_id AND parent_id IS DISTINCT FROM r.resource_id;
            UPDATE public.redbark_transaction SET category_id=r.resource_id
                WHERE user_redbark_id=u.id AND source_category_id=r.resource_id AND category_id IS DISTINCT FROM r.resource_id;
        ELSE
            IF r.payload->>'account' IS DISTINCT FROM r.scope_id THEN
                RAISE EXCEPTION 'Resource account does not match scope' USING ERRCODE='22023';
            END IF;
            target_table:='redbark_'||r.kind; -- Restricted by the allowlist above, never caller SQL.
            IF r.kind IN ('balance','account_details') THEN
                EXECUTE format('INSERT INTO public.%I(user_redbark_id,account_id,payload,observed_at,changed_at,deleted_at)
                    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_redbark_id,account_id) DO UPDATE
                    SET payload=EXCLUDED.payload,observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at',target_table)
                USING u.id,r.scope_id,r.payload,r.observed_at,r.changed_at,r.deleted_at;
            ELSE
                EXECUTE format('INSERT INTO public.%I(user_redbark_id,account_id,id,payload,observed_at,changed_at,deleted_at)
                    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_redbark_id,account_id,id) DO UPDATE
                    SET payload=EXCLUDED.payload,observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at',target_table)
                USING u.id,r.scope_id,r.resource_id,r.payload,r.observed_at,r.changed_at,r.deleted_at;
                IF r.kind='transaction' THEN
                    UPDATE public.redbark_transaction SET category_id=(SELECT id FROM public.redbark_category
                        WHERE user_redbark_id=u.id AND id=r.payload->>'category')
                    WHERE user_redbark_id=u.id AND account_id=r.scope_id AND id=r.resource_id;
                END IF;
            END IF;
        END IF;
    END LOOP;
END;
$$;
