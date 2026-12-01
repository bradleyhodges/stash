import "server-only";

import { randomUUID } from "node:crypto";

import { inTransaction } from "../transaction";
import { createJobAdministration } from "./admin";
import { databaseNow, type ScheduleRow } from "./shared";
import type {
    JobClaim,
    JobCompletion,
    JobMetadata,
    NextOccurrence,
} from "./types";

export const LEASE_SECONDS = 60;

/** Durable, allowlisted scheduling. No transaction spans a runner or provider call. */
export function createJobStore(
    definitions: readonly JobMetadata[],
    next: NextOccurrence,
) {
    const registry = new Map(definitions.map((item) => [item.id, item]));
    if (
        !definitions.length ||
        registry.size !== definitions.length ||
        definitions.length > 50
    )
        throw new Error("Invalid job registry");
    const ids = [...registry.keys()];

    return {
        ...createJobAdministration(registry, next),
        async initialize() {
            await inTransaction(async (sql) => {
                const now = await databaseNow(sql);
                for (const item of definitions) {
                    const nextRun = next(item.schedule, item.timezone, now);
                    await sql`insert into stash.job_schedule(id,enabled,schedule,timezone,next_run_at) values(${item.id},${item.enabled !== false},${item.schedule},${item.timezone},${nextRun.toISOString()}) on conflict(id) do nothing`;
                }
            });
        },
        async dispatch() {
            await inTransaction(async (sql) => {
                // Lease expiry records uncertainty, never replays the interrupted run.
                const expired = await sql<
                    { run_id: string; token: string }[]
                >`select run_id,token from stash.job_lease where expires_at<=clock_timestamp() for update skip locked`;
                for (const lease of expired) {
                    await sql`update stash.job_run set status='interrupted',finished_at=clock_timestamp(),error_code='lease_lost' where id=${lease.run_id} and lease_token=${lease.token} and status='running'`;
                    await sql`delete from stash.job_lease where run_id=${lease.run_id} and token=${lease.token}`;
                }
                const rows = await sql<
                    ScheduleRow[]
                >`select * from stash.job_schedule where id=any(${ids}) and enabled and next_run_at<=clock_timestamp() order by next_run_at,id for update skip locked limit 50`;
                const now = await databaseNow(sql);
                for (const row of rows) {
                    const item = registry.get(row.id);
                    if (!item) throw new Error("Job is unavailable");
                    await sql`insert into stash.job_run(job_id,concurrency_group,trigger,scheduled_for) values(${row.id},${item.group},'scheduled',${row.next_run_at}) on conflict do nothing`;
                    await sql`update stash.job_schedule set next_run_at=${next(row.schedule, row.timezone, now).toISOString()} where id=${row.id}`;
                }
            });
        },
        async claim(
            owner: string,
            excludedGroups: readonly string[],
        ): Promise<JobClaim | null> {
            return inTransaction(async (sql) => {
                const candidates = await sql<
                    { id: string; job_id: string; concurrency_group: string }[]
                >`select r.id,r.job_id,r.concurrency_group from stash.job_run r where r.status='queued' and r.job_id=any(${ids}) and not(r.concurrency_group=any(${[...excludedGroups]}::text[])) and not exists(select 1 from stash.job_lease l where l.concurrency_group=r.concurrency_group) order by r.requested_at,r.id for update of r skip locked limit 1`;
                const run = candidates[0];
                if (!run) return null;
                const token = randomUUID();
                const lease =
                    await sql`insert into stash.job_lease(concurrency_group,run_id,owner,token,expires_at) values(${run.concurrency_group},${run.id},${owner},${token},clock_timestamp()+${LEASE_SECONDS}*interval '1 second') on conflict(concurrency_group) do nothing returning token`;
                if (!lease.length) return null;
                await sql`update stash.job_run set status='running',started_at=clock_timestamp(),lease_token=${token},lease_expires_at=(select expires_at from stash.job_lease where token=${token}) where id=${run.id}`;

                return {
                    id: run.id,
                    jobId: run.job_id,
                    group: run.concurrency_group,
                    token,
                };
            });
        },
        async renew(claim: JobClaim) {
            return inTransaction(async (sql) => {
                const lease =
                    await sql`update stash.job_lease set expires_at=clock_timestamp()+${LEASE_SECONDS}*interval '1 second' where concurrency_group=${claim.group} and run_id=${claim.id} and token=${claim.token} and expires_at>clock_timestamp() returning expires_at`;
                if (!lease.length)
                    return { owned: false, cancelRequested: false };
                const [run] = await sql<
                    { cancel_requested_at: Date | null }[]
                >`update stash.job_run set lease_expires_at=(select expires_at from stash.job_lease where token=${claim.token}) where id=${claim.id} and status='running' and lease_token=${claim.token} returning cancel_requested_at`;

                // Release the group immediately if this lease no longer belongs to a running job.
                if (!run) {
                    await sql`delete from stash.job_lease where concurrency_group=${claim.group} and run_id=${claim.id} and token=${claim.token}`;
                    return { owned: false, cancelRequested: false };
                }

                return {
                    owned: true,
                    cancelRequested: Boolean(run.cancel_requested_at),
                };
            });
        },
        async finish(claim: JobClaim, result: JobCompletion) {
            return inTransaction(async (sql) => {
                const lease =
                    await sql`select token from stash.job_lease where concurrency_group=${claim.group} and run_id=${claim.id} and token=${claim.token} and expires_at>clock_timestamp() for update`;
                if (!lease.length) return false;
                const changed =
                    await sql`update stash.job_run set status=${result.status},counts=${sql.json(result.counts)},error_code=${result.errorCode ?? null},finished_at=clock_timestamp() where id=${claim.id} and lease_token=${claim.token} and status='running' returning id`;
                await sql`delete from stash.job_lease where run_id=${claim.id} and token=${claim.token}`;

                return changed.length > 0;
            });
        },
        async prune() {
            await inTransaction(async (sql) => {
                await sql`delete from stash.job_run where id in (select id from stash.job_run where finished_at<clock_timestamp()-interval '90 days' order by finished_at limit 1000 for update skip locked)`;
                await sql`delete from stash.application_audit where id in (select id from stash.application_audit where created_at<clock_timestamp()-interval '1 year' order by created_at limit 1000 for update skip locked)`;
            });
        },
    };
}
export type DurableJobStore = ReturnType<typeof createJobStore>;
