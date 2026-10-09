import "server-only";
import {
    inTransaction,
    lockOwner,
    type Transaction,
} from "@repo/database/transaction";
import type { z } from "zod/v4";
import { NotificationError } from "../errors";
import type { preferencesSchema, settingsSchema } from "../schemas";

type AdminChange =
    | { action: "role"; userId: string; role: "admin" | "user" }
    | {
          action: "settings";
          version: number;
          config: z.infer<typeof settingsSchema>;
          secrets: Record<string, string>;
      };
/** Serialize configuration and role changes so the last administrator cannot be removed concurrently. */
export async function adminInTransaction(
    sql: Transaction,
    actor: string,
    change: AdminChange,
) {
    const [settings] = await sql<
        { version: number }[]
    >`select version from public.application_settings where id for update`;
    if (
        !(
            await sql`select "user" from public.user_role where "user"=${actor} and role='admin'`
        ).length
    )
        throw new NotificationError("Administrator access required", 403);
    if (
        (
            await sql`select id from public.application_audit where actor=${actor} and created_at>now()-interval '1 minute' limit 30`
        ).length >= 30
    )
        throw new NotificationError("Too many settings changes", 429);
    if (change.action === "role") {
        if (
            !(await sql`select id from public."User" where id=${change.userId}`)
                .length
        )
            throw new NotificationError("User is unavailable", 404);
        if (
            change.role === "user" &&
            (
                await sql`select "user" from public.user_role where "user"=${change.userId} and role='admin'`
            ).length &&
            (
                await sql`select "user" from public.user_role where role='admin' limit 2`
            ).length <= 1
        )
            throw new NotificationError("Keep at least one administrator", 409);
        await sql`insert into public.user_role("user",role) values(${change.userId},${change.role}) on conflict("user") do update set role=excluded.role,updated_at=now()`;
    } else {
        if (settings?.version !== change.version)
            throw new NotificationError(
                "Settings changed. Reload before saving",
                409,
            );
        await sql`update public.application_settings set config=${sql.json(change.config)},secrets=${sql.json(change.secrets)},version=version+1,updated_at=now() where id`;
    }
    await sql`insert into public.application_audit(actor,action,target) values(${actor},${change.action},${change.action === "role" ? change.userId : null})`;
}
export const saveAdmin = (actor: string, change: AdminChange) =>
    inTransaction((sql) => adminInTransaction(sql, actor, change));

type UserChange =
    | {
          action: "preferences";
          version: number;
          config: z.infer<typeof preferencesSchema>;
          webhook: string | null;
      }
    | { action: "subscribe"; label: string; hash: string; subscription: string }
    | { action: "unsubscribe"; id: string };
export async function userInTransaction(
    sql: Transaction,
    user: string,
    change: UserChange,
) {
    await lockOwner(sql, user);
    if (change.action === "preferences") {
        const [current] = await sql<
            { version: number }[]
        >`select version from public.notification_preference where "user"=${user} for update`;
        if ((current?.version ?? 0) !== change.version)
            throw new NotificationError(
                "Settings changed. Reload before saving",
                409,
            );
        await sql`insert into public.notification_preference("user",version,config,discord_webhook) values(${user},1,${sql.json(change.config)},${change.webhook}) on conflict("user") do update set version=notification_preference.version+1,config=excluded.config,discord_webhook=excluded.discord_webhook,updated_at=now(),next_scan_at=least(notification_preference.next_scan_at,now())`;
    } else if (change.action === "subscribe") {
        const foreignMessage =
            "This browser is registered to another account. Remove its subscription first";
        const [existing] = await sql<
            { user: string }[]
        >`select "user" from public.push_subscription where endpoint_hash=${change.hash}`;
        if (existing && existing.user !== user)
            throw new NotificationError(foreignMessage, 409);
        if (
            !existing &&
            (
                await sql`select id from public.push_subscription where "user"=${user} limit 10`
            ).length >= 10
        )
            throw new NotificationError(
                "Remove a device before adding another",
                409,
            );
        // The guarded upsert also handles two owners racing to register one endpoint.
        const saved =
            await sql`insert into public.push_subscription("user",endpoint_hash,subscription,label) values(${user},${change.hash},${change.subscription},${change.label}) on conflict(endpoint_hash) do update set subscription=excluded.subscription,label=excluded.label where push_subscription."user"=${user} returning id`;
        if (!saved.length) throw new NotificationError(foreignMessage, 409);
    } else
        await sql`delete from public.push_subscription where id=${change.id} and "user"=${user}`;
}
export const saveUser = (user: string, change: UserChange) =>
    inTransaction((sql) => userInTransaction(sql, user, change));
