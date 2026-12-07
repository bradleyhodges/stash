import "server-only";

import { readReportingCurrencyInTransaction } from "../instance-config/currency";
import { DomainError } from "../query";
import { inTransaction } from "../transaction";
import { captureSnapshot, wealthToday } from "./snapshots";

const DEFAULT_SNAPSHOT_BATCH_SIZE = 100;
const MAX_SNAPSHOT_BATCH_SIZE = 500;
const SNAPSHOT_BATCH_TIMEOUT_MS = 35_000;

type SnapshotBatchResult = { captured: number; failed: number; status: string };

/** Bounded, per-user snapshot transactions allow independent workers without duplicate captures. */
export const captureDailySnapshots = async (
    signal: AbortSignal,
    limit: number = DEFAULT_SNAPSHOT_BATCH_SIZE,
): Promise<SnapshotBatchResult> => {
    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > MAX_SNAPSHOT_BATCH_SIZE
    )
        throw new Error("Invalid snapshot batch limit");

    let captured = 0;
    let failed = 0;
    const date = wealthToday();
    const monthly = date.endsWith("-01");
    const attemptedOwners: string[] = [];
    let deferred = false;
    const deadline = Date.now() + SNAPSHOT_BATCH_TIMEOUT_MS;

    // Bound each batch and release the owner's lock before selecting the next account
    for (let attempt = 0; attempt < limit; attempt++) {
        signal.throwIfAborted();
        if (Date.now() >= deadline) break;

        const outcome = await inTransaction(async (sql) => {
            signal.throwIfAborted();
            const currency = await readReportingCurrencyInTransaction(sql);
            const [owner] = await sql<
                { id: string }[]
            >`select u.id from stash."user" u left join stash.wealth_snapshot_job j on j."user"=u.id
                where u.id <> all(${[...attemptedOwners]}::text[])
                and not exists(select 1 from stash.wealth_snapshot s where s."user"=u.id and s.date=${date}::date and s.currency=${currency}
                    and (not ${monthly}::boolean or s.details is not null))
                and (j.status='complete' or j.last_attempt_at is null or j.snapshot_date<>${date}::date or j.last_attempt_at<now()-interval '30 minutes')
                and (exists(select 1 from stash.redbark_account a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from stash.property a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from stash.vehicle a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from stash.other_asset a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from stash.liability l where l."user"=u.id and l.deleted_at is null)
                    or exists(select 1 from stash.holding h where h."user"=u.id)
                    or exists(select 1 from stash.super_account s where s."user"=u.id)
                    or exists(select 1 from stash.wealth_snapshot s where s."user"=u.id))
                order by j.last_attempt_at nulls first,u.id limit 1 for update of u skip locked`;
            signal.throwIfAborted();
            if (!owner) return null;

            attemptedOwners.push(owner.id);
            let code: string | null = null;
            try {
                // Keep selection and the outcome while a failed snapshot rolls back independently
                const snapshotOutcome = await sql.savepoint(async (child) => {
                    signal.throwIfAborted();
                    const [lock] = await child<
                        { acquired: boolean }[]
                    >`select pg_try_advisory_xact_lock(hashtextextended(${`wealth:${owner.id}`},0)) as acquired`;
                    signal.throwIfAborted();
                    if (!lock?.acquired) return "busy";
                    const now = new Date();
                    if (wealthToday(now) !== date) return "rollover";
                    await captureSnapshot(child, owner.id, date, {
                        automatic: true,
                        currency,
                        now,
                    });
                    signal.throwIfAborted();

                    return "captured";
                });
                if (snapshotOutcome !== "captured") return snapshotOutcome;
            } catch (error) {
                signal.throwIfAborted();
                code =
                    error instanceof DomainError
                        ? "snapshot_invalid"
                        : error &&
                            typeof error === "object" &&
                            "code" in error &&
                            typeof error.code === "string" &&
                            /^[0-9A-Z]{5}$/.test(error.code)
                          ? error.code
                          : "snapshot_failed";
            }

            signal.throwIfAborted();
            const status = code ? "failed" : "complete";
            await sql`insert into stash.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status,error_code) values(${owner.id},now(),${date},${status},${code})
                on conflict("user") do update set last_attempt_at=now(),snapshot_date=excluded.snapshot_date,status=excluded.status,error_code=excluded.error_code`;
            signal.throwIfAborted();

            return status;
        }, "repeatable read");

        if (outcome === "rollover")
            return { captured, failed, status: "pending" };
        if (!outcome)
            return {
                captured,
                failed,
                status: deferred ? "pending" : "complete",
            };
        if (outcome === "complete") captured++;
        else if (outcome === "busy") deferred = true;
        else failed++;
    }

    return { captured, failed, status: "pending" };
};
