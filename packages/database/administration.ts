import "server-only";

import { JobAccessError } from "./jobs/types";
import { inTransaction, type Transaction } from "./transaction";

/** Share the instance lock with administrator revocation and settings writes. */
export async function administrator(
    sql: Transaction,
    actor: string,
    mutation = false,
) {
    if (
        mutation &&
        !(
            await sql`select singleton from stash.instance_config where singleton for update`
        ).length
    )
        throw new JobAccessError("Instance configuration is unavailable", 503);
    if (
        !(
            await sql`select r."user" from stash.user_role r join stash."user" u on u.id=r."user" where r."user"=${actor} and r.role='admin'`
        ).length
    )
        throw new JobAccessError("Administrator access required", 403);
}

/** Rate limit across processes using the same lock and audit trail as mutations. */
export async function mutationLimit(sql: Transaction, actor: string) {
    if (
        (
            await sql`select id from stash.application_audit where actor=${actor} and created_at>clock_timestamp()-interval '1 minute' limit 30`
        ).length >= 30
    )
        throw new JobAccessError(
            "Too many settings changes. Try again shortly",
            429,
        );
}

const serviceActions = [
    "backup_settings",
    "backup_recovery_key",
    "backup_download",
    "pro_activate",
    "pro_check",
] as const;
export type ServiceAction = (typeof serviceActions)[number];

/** Audit authorization before file/network work without holding a database transaction open. */
export async function authorizeServiceAction(
    actor: string,
    action: ServiceAction,
): Promise<void> {
    if (!serviceActions.includes(action))
        throw new JobAccessError("Invalid administration action");
    await inTransaction(async (sql) => {
        await administrator(sql, actor, true);
        await mutationLimit(sql, actor);
        await sql`insert into stash.application_audit(actor,action,target) values(${actor},${action},'instance')`;
    });
}
