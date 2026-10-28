-- The companion authenticates existing purpose-bound envelopes or seals legacy
-- plaintext. It never changes the independent active Pro identity/credentials.
LOCK TABLE stash.instance_config IN SHARE ROW EXCLUSIVE MODE;
