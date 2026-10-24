ALTER TABLE stash.user_preferences ADD COLUMN whats_new_last_seen_version text;

-- Migration time distinguishes existing accounts from accounts created later.
INSERT INTO stash.user_preferences ("user", whats_new_last_seen_version)
SELECT id, 'legacy' FROM stash."user"
ON CONFLICT ("user") DO UPDATE SET whats_new_last_seen_version = 'legacy';
