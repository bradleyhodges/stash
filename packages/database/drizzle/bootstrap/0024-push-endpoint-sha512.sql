-- Old writers must stop before they can claim a browser under its old SHA-256 hash.
-- Ordinary delivery updates can still update legacy device rows.
CREATE FUNCTION stash.require_push_endpoint_sha512()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
    IF NEW.endpoint_hash !~ '^[a-f0-9]{128}$' THEN
        RAISE EXCEPTION 'New Web Push endpoint identifiers require SHA-512'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION stash.require_push_endpoint_sha512() FROM PUBLIC;

CREATE TRIGGER push_subscription_endpoint_sha512
BEFORE INSERT OR UPDATE OF endpoint_hash ON stash.push_subscription
FOR EACH ROW EXECUTE FUNCTION stash.require_push_endpoint_sha512();
