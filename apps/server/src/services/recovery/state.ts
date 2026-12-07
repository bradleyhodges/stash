import type pg from "pg";

/** Static recovery failures never expose SQL, restored credentials or database diagnostics. */
export class RecoveryStateError extends Error {
    constructor(
        readonly code:
            | "transaction_required"
            | "configured"
            | "administrator_required"
            | "state_failed"
            | "cancelled",
    ) {
        super(`Recovery state operation failed (${code})`);
        this.name = "RecoveryStateError";
    }
}

/**
 * Run one state operation inside the caller's transaction.
 *
 * @param client - The session that owns the transaction.
 * @param signal - The caller's cancellation signal.
 * @param operation - The recovery state work protected by a savepoint.
 *
 * @throws {RecoveryStateError} If no transaction exists or the state work fails.
 */
const inCallerTransaction = async (
    client: pg.Client,
    signal: AbortSignal,
    operation: () => Promise<void>,
): Promise<void> => {
    let saved = false;
    try {
        signal.throwIfAborted();

        try {
            await client.query("SAVEPOINT stash_recovery_state");
            saved = true;
        } catch (error) {
            if (
                error instanceof Error &&
                "code" in error &&
                error.code === "25P01"
            )
                throw new RecoveryStateError("transaction_required");
            throw error;
        }

        // Leave the surrounding transaction and roll back only this helper on failure
        await operation();
        signal.throwIfAborted();
        await client.query("RELEASE SAVEPOINT stash_recovery_state");
    } catch (error) {
        if (saved) {
            try {
                await client.query(
                    "ROLLBACK TO SAVEPOINT stash_recovery_state",
                );
                await client.query("RELEASE SAVEPOINT stash_recovery_state");
            } catch {
                throw new RecoveryStateError(
                    signal.aborted ? "cancelled" : "state_failed",
                );
            }
        }

        if (signal.aborted) throw new RecoveryStateError("cancelled");

        throw error instanceof RecoveryStateError
            ? error
            : new RecoveryStateError("state_failed");
    }
};

/**
 * Fence first-run restore against administrator provisioning until transaction end.
 *
 * @param client - A READ COMMITTED transaction with finite query and lock waits.
 * @param signal - The operation lifetime that owns the fence.
 *
 * @throws {RecoveryStateError} If an existing user or completed setup closes admission.
 *
 * @remarks Call before copying rows so existing users can close setup.
 */
export const assertRecoveryFirstRunInTransaction = (
    client: pg.Client,
    signal: AbortSignal,
): Promise<void> =>
    inCallerTransaction(client, signal, async () => {
        // A fresh snapshot must see any administrator committed while waiting for the fence
        const isolation = await client.query<{ transaction_isolation: string }>(
            "SHOW transaction_isolation",
        );
        if (isolation.rows[0]?.transaction_isolation !== "read committed")
            throw new RecoveryStateError("state_failed");

        await client.query("SELECT pg_catalog.pg_advisory_xact_lock(782341,2)");
        signal.throwIfAborted();

        // Fence writers that do not use the bootstrap advisory key
        await client.query(
            'LOCK TABLE stash."user",stash.instance_config IN SHARE ROW EXCLUSIVE MODE',
        );
        const state = (
            await client.query<{ complete: boolean; users: boolean }>(
                'SELECT coalesce(is_setup_complete,false) AS complete,EXISTS(SELECT 1 FROM stash."user") AS users FROM stash.instance_config WHERE singleton',
            )
        ).rows[0];
        if (!state) throw new RecoveryStateError("state_failed");

        if (state.complete || state.users)
            throw new RecoveryStateError("configured");
    });

/**
 * Finalize copied current-schema data inside the first-run restore transaction.
 *
 * @param client - The caller's session after fencing first-run admission and pausing workers.
 * @param signal - The operation lifetime for finalization.
 *
 * @remarks Financial data and completed history stay intact while stale execution authority,
 * authentication sessions and the legacy database product key are invalidated.
 */
export const finalizeRecoveryStateInTransaction = (
    client: pg.Client,
    signal: AbortSignal,
): Promise<void> =>
    inCallerTransaction(client, signal, async () => {
        // Require a restored administrator before making setup complete
        await client.query(
            'LOCK TABLE stash."user",stash.user_role,stash.instance_config IN SHARE ROW EXCLUSIVE MODE',
        );
        const administrator = await client.query(
            'SELECT 1 FROM stash.user_role r JOIN stash."user" u ON u.id=r."user" WHERE r.role=\'admin\' LIMIT 1',
        );
        if (!administrator.rowCount)
            throw new RecoveryStateError("administrator_required");

        const configured = await client.query(
            "UPDATE stash.instance_config SET is_setup_complete=true,stash_pro_product_key=NULL,version=version+1,updated_at=clock_timestamp() WHERE singleton RETURNING singleton",
        );
        if (configured.rowCount !== 1)
            throw new RecoveryStateError("state_failed");
        signal.throwIfAborted();

        // Expire restored sessions and finish interrupted notification work
        await client.query("DELETE FROM stash.session");
        await client.query("DELETE FROM stash.verification_token");
        // Preserve uncertainty for sends that may already have reached the provider
        await client.query(
            "UPDATE stash.notification_delivery SET status=CASE WHEN status='sending' THEN 'uncertain' ELSE 'cancelled' END,error_code='worker_interrupted',completed_at=clock_timestamp(),lease_token=NULL,lease_until=NULL WHERE status IN ('pending','sending')",
        );
        await client.query(
            "UPDATE stash.notification_job SET status='failed',last_finished_at=clock_timestamp() WHERE status='running'",
        );
        signal.throwIfAborted();

        await client.query(
            "UPDATE stash.job_run SET status='interrupted',error_code='runtime_stopped',finished_at=clock_timestamp(),lease_token=NULL,lease_expires_at=NULL WHERE status IN ('queued','running')",
        );
        await client.query("DELETE FROM stash.job_lease");

        // Retire archived Redbark cycles without reconciling cached financial records
        await client.query(
            "UPDATE stash.redbark_consumer_task t SET status='failed',error_code='worker_interrupted',revision=revision+1,updated_at=clock_timestamp() FROM stash.redbark_consumer_cycle c WHERE t.cycle_id=c.id AND c.status='running' AND t.status='pending'",
        );
        await client.query(
            "UPDATE stash.redbark_consumer_cycle SET status='partial',finished_at=clock_timestamp() WHERE status='running'",
        );
        await client.query("DELETE FROM stash.redbark_consumer_lease");
        signal.throwIfAborted();

        // Preserve provider cursors and queues while expiring the old process's claims
        await client.query(
            "UPDATE stash.stripe_connection SET lease_token=NULL,lease_until=NULL WHERE lease_token IS NOT NULL OR lease_until IS NOT NULL",
        );
        await client.query(
            "UPDATE stash.merchant_enrichment_job SET state='pending',owner=NULL,lease_until=NULL,last_error='worker_interrupted',updated_at=clock_timestamp() WHERE state='processing'",
        );
        await client.query(
            "UPDATE stash.precious_metal_request SET status='failed',error_code='worker_interrupted',completed_at=clock_timestamp() WHERE status='pending'",
        );
    });
