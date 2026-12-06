-- Keep credentials stable while the migration companion authenticates and reseals them.
LOCK TABLE stash.instance_config, stash.notification_preference,
    stash.push_subscription, stash.user_preferences IN SHARE ROW EXCLUSIVE MODE;
