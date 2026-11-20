import "server-only";

import type { Transaction } from "../transaction";
import type { RedbarkCommand } from "./commands";

/**
 * Checks whether the worker may establish the credential's account and permissions.
 * An hourly discovery request survives a throttled profile call and can be resumed by a drain.
 */
export const checkProfileGate = async (
    sql: Transaction,
    command: Extract<RedbarkCommand, { action: "profile" }>,
): Promise<{ deferred: boolean; enqueue: boolean }> => {
    if (command.enqueue)
        await sql`insert into stash.redbark_request_gate (credential_id, operation, snapshot_pending)
            values (${command.credential}, 'get_me', true)
            on conflict (credential_id, operation, scope_id) do update set snapshot_pending=true`;

    const [profile] = await sql<{ deferred: boolean; enqueue: boolean }[]>`
        select retry_at > clock_timestamp() as deferred, snapshot_pending as enqueue
        from stash.redbark_request_gate
        where credential_id=${command.credential} and operation='get_me' and scope_id=''`;

    return profile ?? { deferred: false, enqueue: false };
};

/**
 * Applies a shared deadline to every affected operation without consuming a page attempt.
 * The import lease serialises admission changes, and PostgreSQL supplies the clock for all workers.
 */
export const recordCooldown = async (
    sql: Transaction,
    command: Extract<RedbarkCommand, { action: "cooldown" }>,
): Promise<Record<string, never>> => {
    // Expired gates from retired credentials and completed account imports can be reclaimed.
    await sql`delete from stash.redbark_request_gate where retry_at <= now() and not snapshot_pending`;
    await sql`insert into stash.redbark_request_gate
        (credential_id, operation, scope_id, retry_at, error_code, request_id)
        select ${command.credential}, name, ${command.scope},
            now() + make_interval(secs => ${command.delay_seconds}), ${command.code}, ${command.request_id}
        from unnest(${command.operations}::text[]) as operations(name)
        on conflict (credential_id, operation, scope_id) do update
        set retry_at=greatest(redbark_request_gate.retry_at, excluded.retry_at),
            error_code=excluded.error_code, request_id=excluded.request_id`;

    return {};
};
