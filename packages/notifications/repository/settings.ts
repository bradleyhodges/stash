import "server-only";

import {
    invalidateInstanceConfig,
    saveInstanceConfigInTransaction,
} from "@repo/database/instance-config";
import type { InstanceConfig } from "@repo/database/instance-config/schema";
import {
    inTransaction,
    lockOwner,
    type Transaction,
} from "@repo/database/transaction";
import type { z } from "zod/v4";
import { NotificationError } from "../errors";
import type { preferencesSchema } from "../schemas";

type AdminChange =
    | { action: "role"; userId: string; role: "admin" | "user" }
    | {
          action: "settings";
          version: number;
          values: Partial<InstanceConfig>;
      };

/** Serializes administrator edits to protect configuration and the last administrator role. */
export const adminInTransaction = async (
    sql: Transaction,
    actor: string,
    change: AdminChange,
): Promise<void> => {
    if (change.action === "settings") {
        await saveInstanceConfigInTransaction(sql, actor, {
            version: change.version,
            values: change.values,
        });

        return;
    }

    // Lock the same singleton used by configuration writes before authorizing a role change
    const locked =
        await sql`select singleton from stash.instance_config where singleton for update`;
    if (!locked.length)
        throw new NotificationError("Instance settings are unavailable", 503);
    if (
        !(
            await sql`select "user" from stash.user_role where "user"=${actor} and role='admin'`
        ).length
    )
        throw new NotificationError("Administrator access required", 403);

    // Self-demotion would lock the acting administrator out of these settings
    if (change.userId === actor && change.role !== "admin")
        throw new NotificationError(
            "You cannot remove your own administrator role. Ask another administrator to change it",
            409,
        );

    if (
        (
            await sql`select id from stash.application_audit where actor=${actor} and created_at>now()-interval '1 minute' limit 30`
        ).length >= 30
    )
        throw new NotificationError("Too many settings changes", 429);
    if (
        !(await sql`select id from stash."user" where id=${change.userId}`)
            .length
    )
        throw new NotificationError("User is unavailable", 404);

    // The lock prevents two administrators passing this check against the same old role set
    if (
        change.role === "user" &&
        (
            await sql`select "user" from stash.user_role where "user"=${change.userId} and role='admin'`
        ).length &&
        (
            await sql`select "user" from stash.user_role where role='admin' limit 2`
        ).length <= 1
    )
        throw new NotificationError("Keep at least one administrator", 409);

    await sql`insert into stash.user_role("user",role) values(${change.userId},${change.role}) on conflict("user") do update set role=excluded.role,updated_at=now()`;
    await sql`insert into stash.application_audit(actor,action,target) values(${actor},'role',${change.userId})`;
};

/** Invalidates the configuration cache after a committed settings change. */
export const saveAdmin = async (
    actor: string,
    change: AdminChange,
): Promise<void> => {
    await inTransaction((sql) => adminInTransaction(sql, actor, change));
    if (change.action === "settings") invalidateInstanceConfig();
};

type UserChange =
    | {
          action: "preferences";
          version: number;
          config: z.infer<typeof preferencesSchema>;
          webhook: string | null;
      }
    | {
          action: "subscribe";
          label: string;
          hash: string;
          legacyHash: string;
          subscription: string;
      }
    | { action: "unsubscribe"; id: string };

/** Applies notification preferences and device changes under the owner's lock. */
export const userInTransaction = async (
    sql: Transaction,
    user: string,
    change: UserChange,
): Promise<void> => {
    await lockOwner(sql, user);

    if (change.action === "preferences") {
        const [current] = await sql<
            { version: number }[]
        >`select version from stash.notification_preference where "user"=${user} for update`;
        if ((current?.version ?? 0) !== change.version)
            throw new NotificationError(
                "Settings changed. Reload before saving",
                409,
            );

        // Bring the next scan forward so the worker sees the saved preferences promptly
        await sql`insert into stash.notification_preference("user",version,config,discord_webhook) values(${user},1,${sql.json(change.config)},${change.webhook}) on conflict("user") do update set version=notification_preference.version+1,config=excluded.config,discord_webhook=excluded.discord_webhook,updated_at=now(),next_scan_at=least(notification_preference.next_scan_at,now())`;
    } else if (change.action === "subscribe") {
        const foreignMessage =
            "This browser is registered to another account. Remove its subscription first";
        const devices = await sql<
            { id: string; user: string; endpoint_hash: string }[]
        >`select id,"user",endpoint_hash from stash.push_subscription
            where endpoint_hash in (${change.hash},${change.legacyHash}) for update`;
        if (devices.some((device) => device.user !== user))
            throw new NotificationError(foreignMessage, 409);

        // Rekey the existing row so outstanding deliveries retain their device reference
        if (
            devices.length === 1 &&
            devices[0]?.endpoint_hash === change.legacyHash
        ) {
            await sql`update stash.push_subscription
                set endpoint_hash=${change.hash},subscription=${change.subscription},label=${change.label}
                where id=${devices[0].id} and "user"=${user}`;

            return;
        }

        if (
            devices.length === 0 &&
            (
                await sql`select id from stash.push_subscription where "user"=${user} limit 10`
            ).length >= 10
        )
            throw new NotificationError(
                "Remove a device before adding another",
                409,
            );

        // The guarded upsert also handles two owners racing to register one endpoint
        const saved =
            await sql`insert into stash.push_subscription("user",endpoint_hash,subscription,label) values(${user},${change.hash},${change.subscription},${change.label}) on conflict(endpoint_hash) do update set subscription=excluded.subscription,label=excluded.label where push_subscription."user"=${user} returning id`;
        if (!saved.length) throw new NotificationError(foreignMessage, 409);
    } else
        await sql`delete from stash.push_subscription where id=${change.id} and "user"=${user}`;
};

export const saveUser = (user: string, change: UserChange): Promise<void> =>
    inTransaction((sql) => userInTransaction(sql, user, change));
