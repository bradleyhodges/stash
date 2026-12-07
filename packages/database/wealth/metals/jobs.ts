import "server-only";

import type {
    MetalQuoteInput,
    MetalSymbol,
} from "@repo/shared/wealth/metals/types";
import { inTransaction } from "../../transaction";
import { claimMetalRequest, recordMetalPrice } from "./repository";

const METALS = ["XAU", "XAG", "XPT"] as const;

type MetalSyncResult = {
    updated: number;
    failed: number;
    skipped: number;
    status: "partial" | "complete";
};

/** Each daily attempt is committed before fetch; failures never spend quota on automatic retries. */
export const syncMetalPrices = async ({
    signal,
    readPrice,
    reportFailure,
}: {
    signal: AbortSignal;
    readPrice: (
        metal: MetalSymbol,
        currency: string,
        signal: AbortSignal,
    ) => Promise<MetalQuoteInput>;
    reportFailure?: (
        error: unknown,
        context: {
            metal: MetalSymbol;
            currency: string;
            requestId: string;
            stage: "fetch" | "save";
        },
    ) => void;
}): Promise<MetalSyncResult> => {
    let updated = 0;
    let failed = 0;
    let skipped = 0;

    for (const metal of METALS) {
        signal.throwIfAborted();
        const request = await inTransaction((sql) =>
            claimMetalRequest(sql, metal),
        );
        if (!request) {
            skipped++;

            continue;
        }

        // Fetch outside the transaction since the attempt already counts against quota
        let stage: "fetch" | "save" = "fetch";
        try {
            const quote = await readPrice(metal, request.currency, signal);
            stage = "save";
            await inTransaction((sql) =>
                recordMetalPrice(sql, request.id, quote),
            );
            updated++;
        } catch (error) {
            if (!signal.aborted)
                reportFailure?.(error, {
                    metal,
                    currency: request.currency,
                    requestId: request.id,
                    stage,
                });
            await inTransaction(async (sql) => {
                await sql`update stash.precious_metal_request set status='failed',completed_at=now(),error_code='price_sync_failed' where id=${request.id} and status='pending'`;
            });
            failed++;
        }
    }

    return {
        updated,
        failed,
        skipped,
        status: failed ? "partial" : "complete",
    };
};
