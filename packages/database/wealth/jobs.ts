import "server-only";
import { inTransaction } from "../transaction";
import { captureSnapshot, wealthToday } from "./snapshots";

/** Bounded, per-user snapshot transactions allow independent workers without duplicate captures. */
export async function captureDailySnapshots(signal: AbortSignal, limit = 100) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500)
        throw new Error("Invalid snapshot batch limit");
    let captured = 0,
        failed = 0;
    const deadline = Date.now() + 35000;
    for (let i = 0; i < limit; i++) {
        signal.throwIfAborted();
        if (Date.now() >= deadline) break;
        const outcome = await inTransaction(async (sql) => {
            const date = wealthToday();
            const [owner] = await sql<
                { id: string }[]
            >`select u.id from public."User" u left join public.wealth_snapshot_job j on j."user"=u.id
                where not exists(select 1 from public.wealth_snapshot s where s."user"=u.id and s.date=${date}::date and s.currency='AUD')
                and (j.last_attempt_at is null or j.last_attempt_at<now()-interval '30 minutes')
                and (exists(select 1 from public.redbark_account a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from public.property a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from public.vehicle a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from public.other_asset a where a."user"=u.id and a.deleted_at is null)
                    or exists(select 1 from public.liability l where l."user"=u.id and l.deleted_at is null)
                    or exists(select 1 from public.holding h where h."user"=u.id)
                    or exists(select 1 from public.super_account s where s."user"=u.id))
                order by j.last_attempt_at nulls first,u.id limit 1 for update of u skip locked`;
            if (!owner) return null;
            let code: string | null = null;
            try {
                await sql.savepoint(async (child) => {
                    await child`select pg_advisory_xact_lock(hashtextextended(${`wealth:${owner.id}`},0))`;
                    await captureSnapshot(child, owner.id, date);
                });
            } catch (error) {
                code =
                    error &&
                    typeof error === "object" &&
                    "code" in error &&
                    typeof error.code === "string"
                        ? error.code
                        : "snapshot_failed";
            }
            const status = code ? "failed" : "complete";
            await sql`insert into public.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status,error_code) values(${owner.id},now(),${date},${status},${code})
                on conflict("user") do update set last_attempt_at=now(),snapshot_date=excluded.snapshot_date,status=excluded.status,error_code=excluded.error_code`;
            return status;
        }, "repeatable read");
        if (!outcome) return { captured, failed, status: "complete" };
        if (outcome === "complete") captured++;
        else failed++;
    }
    return { captured, failed, status: "pending" };
}
