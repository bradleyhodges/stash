import { jobCommandSchema, jobHistorySchema } from "@repo/shared/jobs/schema";
import { administrator, mutationLimit } from "../administration";
import { inTransaction } from "../transaction";
import { databaseNow, type ScheduleRow } from "./shared";
import { JobAccessError, type JobMetadata, type NextOccurrence } from "./types";

interface RunRow {
    id: string;
    job_id: string;
    trigger: "manual" | "scheduled" | "rule_change";
    status: string;
    requested_at: string;
    started_at: string | null;
    finished_at: string | null;
    scheduled_for: string | null;
    counts: Record<string, number>;
    error_code: string | null;
    cancel_requested_at: string | null;
}

/** Checks the current administrator role using the database. */
export const assertAdministrator = async (actor: string): Promise<void> => {
    await inTransaction((sql) => administrator(sql, actor));
};

type JobHistory = {
    schedules: (ScheduleRow &
        Pick<JobMetadata, "label" | "description" | "timeoutMs">)[];
    runs: RunRow[];
    nextCursor: string | null;
};

type JobAdministration = {
    read(actor: string, input?: unknown): Promise<JobHistory>;
    command(actor: string, input: unknown): Promise<{ runId?: string }>;
};

/** Creates administrator operations constrained to the runtime job registry. */
export const createJobAdministration = (
    registry: ReadonlyMap<string, JobMetadata>,
    next: NextOccurrence,
): JobAdministration => {
    const ids = [...registry.keys()];

    /** Resolves a requested job only if the runtime registry recognises it. */
    const definition = (id: string): JobMetadata => {
        const item = registry.get(id);
        if (!item) throw new JobAccessError("Job is unavailable", 404);

        return item;
    };

    return {
        /** Reads schedules and cursor-paginated history after authorising the administrator. */
        read: async (
            actor: string,
            input: unknown = {},
        ): Promise<JobHistory> => {
            const parsed = jobHistorySchema.safeParse(input);
            if (!parsed.success)
                throw new JobAccessError("Check history filters");
            const query = parsed.data;
            if (query.jobId) definition(query.jobId);

            return inTransaction(async (sql) => {
                await administrator(sql, actor);

                const schedules = await sql<
                    ScheduleRow[]
                >`select id,enabled,schedule,timezone,version,next_run_at,updated_at from stash.job_schedule where id=any(${ids}) order by id`;
                const runs = await sql<
                    RunRow[]
                >`select id,job_id,trigger,status,requested_at,started_at,finished_at,scheduled_for,counts,error_code,cancel_requested_at from stash.job_run where job_id=any(${ids}) ${query.jobId ? sql`and job_id=${query.jobId}` : sql``} ${query.cursor ? sql`and id<${query.cursor}` : sql``} order by id desc limit ${query.limit + 1}`;

                // The extra row establishes whether to issue the next cursor
                const more = runs.length > query.limit;
                if (more) runs.pop();

                return {
                    schedules: schedules.map((row) => ({
                        ...row,
                        label: definition(row.id).label,
                        description: definition(row.id).description,
                        timeoutMs: definition(row.id).timeoutMs,
                    })),
                    runs: [...runs],
                    nextCursor: more ? (runs.at(-1)?.id ?? null) : null,
                };
            });
        },
        /** Applies a versioned schedule edit or an idempotent run or cancellation request. */
        command: async (
            actor: string,
            input: unknown,
        ): Promise<{ runId?: string }> => {
            const parsed = jobCommandSchema.safeParse(input);
            if (!parsed.success)
                throw new JobAccessError("Check the job command");
            const command = parsed.data;
            if (command.action !== "cancel") definition(command.jobId);

            return inTransaction(async (sql) => {
                await administrator(sql, actor, true);

                if (command.action === "configure") {
                    await mutationLimit(sql, actor);
                    const nextRun = next(
                        command.schedule,
                        command.timezone,
                        await databaseNow(sql),
                    );

                    // Use the editor's version so concurrent settings changes cannot overwrite it
                    const rows =
                        await sql`update stash.job_schedule set enabled=${command.enabled},schedule=${command.schedule},timezone=${command.timezone},version=version+1,next_run_at=${nextRun.toISOString()},updated_at=clock_timestamp(),updated_by=${actor} where id=${command.jobId} and version=${command.version} returning id`;
                    if (!rows.length)
                        throw new JobAccessError(
                            "Job settings changed. Reload before saving",
                            409,
                        );
                    await sql`insert into stash.application_audit(actor,action,target) values(${actor},'job_configure',${command.jobId})`;

                    return {};
                }

                // Replayed requests return the recorded result before consuming mutation capacity
                const target =
                    command.action === "run" ? command.jobId : command.runId;
                const [prior] = await sql<
                    { action: string; target: string; run_id: string }[]
                >`select action,target,run_id from stash.job_request where actor=${actor} and request_id=${command.requestId}`;
                if (prior) {
                    if (
                        prior.action !== command.action ||
                        prior.target !== target
                    )
                        throw new JobAccessError(
                            "Request identifier was already used",
                            409,
                        );

                    return { runId: prior.run_id };
                }

                await mutationLimit(sql, actor);
                let runId: string;
                if (command.action === "run") {
                    const job = definition(command.jobId);
                    const [run] = await sql<
                        { id: string }[]
                    >`insert into stash.job_run(job_id,concurrency_group,trigger,requested_by) values(${job.id},${job.group},'manual',${actor}) on conflict do nothing returning id`;
                    if (!run)
                        throw new JobAccessError(
                            "This job already has a manual run waiting",
                            409,
                        );
                    runId = run.id;
                } else {
                    const [run] = await sql<
                        { id: string }[]
                    >`update stash.job_run set cancel_requested_at=coalesce(cancel_requested_at,clock_timestamp()),status=case when status='queued' then 'cancelled' else status end,finished_at=case when status='queued' then clock_timestamp() else finished_at end where id=${command.runId} and job_id=any(${ids}) returning id`;
                    if (!run)
                        throw new JobAccessError("Run is unavailable", 404);
                    runId = run.id;
                }

                // Record the command and audit entry in the same transaction as the outcome
                await sql`insert into stash.job_request(actor,request_id,action,target,run_id) values(${actor},${command.requestId},${command.action},${target},${runId})`;
                await sql`insert into stash.application_audit(actor,action,target) values(${actor},${`job_${command.action}`},${target})`;

                return { runId };
            });
        },
    };
};
