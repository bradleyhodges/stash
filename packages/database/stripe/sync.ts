import {
    createStripeReader,
    type StripeCacheRow,
    StripeReadError,
} from "./client.ts";
import { decryptStripeKey } from "./credentials.ts";

export interface StripeClaim {
    id: string;
    user: string;
    encrypted_key: string;
    lease_token: string;
    sync_from: number;
    sync_until: number;
    sync_cursor: string | null;
}
export interface StripeSyncStore {
    claim(): Promise<StripeClaim[]>;
    pending(connection: string): Promise<string[]>;
    checkpoint(
        connection: string,
        lease: string,
        rows: StripeCacheRow[],
        cursor: string | null,
        complete: boolean,
    ): Promise<void>;
    fail(connection: string, lease: string, code: string): Promise<void>;
    refresh(
        connection: string,
        lease: string,
        rows: StripeCacheRow[],
    ): Promise<void>;
    release(connection: string, lease: string): Promise<void>;
}

/** Each bounded page is committed with its cursor under a fenced lease, so retries cannot duplicate receipts. */
export async function syncStripe(
    store: StripeSyncStore,
    signal: AbortSignal,
    options: {
        reader?: typeof createStripeReader;
        decrypt?: typeof decryptStripeKey;
        maxPages?: number;
    } = {},
) {
    let pages = 0;
    let updated = 0;
    let failed = 0;
    let remaining = false;
    const claims = await store.claim();
    for (const claim of claims) {
        try {
            signal.throwIfAborted();
            const key = (options.decrypt ?? decryptStripeKey)(
                claim.encrypted_key,
                claim.user,
            );
            const reader = (options.reader ?? createStripeReader)(key);
            let cursor = claim.sync_cursor;
            for (let i = 0; i < (options.maxPages ?? 2); i++) {
                signal.throwIfAborted();
                const page = await reader.list(
                    claim.sync_from,
                    claim.sync_until,
                    cursor,
                    signal,
                );
                if (!page.complete && page.cursor === cursor)
                    throw new StripeReadError("stripe_invalid_response");
                const rows = page.rows;
                await store.checkpoint(
                    claim.id,
                    claim.lease_token,
                    rows,
                    page.cursor,
                    page.complete,
                );
                pages++;
                updated += rows.length;
                if (page.complete) break;
                cursor = page.cursor;
                if (i === (options.maxPages ?? 2) - 1) remaining = true;
            }
            // Refresh one pending entry or historical refund missing its charge link per run.
            // A slow or broken historical entry must never starve incoming receipts.
            const pending = await store.pending(claim.id);
            for (const id of pending.slice(0, 1)) {
                signal.throwIfAborted();
                await store.refresh(claim.id, claim.lease_token, [
                    await reader.transaction(id, signal),
                ]);
                updated++;
            }
            await store.release(claim.id, claim.lease_token);
        } catch (error) {
            failed++;
            // Neither provider error bodies nor decrypted secrets reach diagnostics/database health.
            await store.fail(
                claim.id,
                claim.lease_token,
                error instanceof StripeReadError
                    ? error.code
                    : signal.aborted
                      ? "stripe_timeout"
                      : "stripe_sync_failed",
            );
        }
    }

    return {
        connections: claims.length,
        pages,
        updated,
        failed,
        status: remaining ? "pending" : "complete",
    };
}
