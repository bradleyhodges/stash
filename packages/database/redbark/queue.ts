import "server-only";

import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import type { Cycle, RedbarkCommand } from "./commands";
import { lockRedbarkOwners, restoreRedbarkDuplicates } from "./duplicates";

/** Add discovered jobs without creating a second task for an existing checkpoint. */
export const insertJobs = async (
    sql: Transaction,
    cycle: string,
    jobs: Extract<RedbarkCommand, { action: "enqueue" }>["jobs"],
): Promise<void> => {
    if (!jobs.length) return;
    const rows = jobs.map((spec) => ({
        job_key: spec.key,
        kind: spec.kind,
        scope_id: spec.scope,
        spec,
        reconcile: spec.reconcile,
        priority: spec.priority,
    }));

    // Compare the stored request for an older task and keep its existing state and revision.
    await sql`
        insert into stash.redbark_consumer_task
            (cycle_id, job_key, kind, scope_id, spec, reconcile, priority)
        select ${cycle}, planned.job_key, planned.kind, planned.scope_id,
            planned.spec, planned.reconcile, planned.priority
        from jsonb_to_recordset(${sql.json(rows)}) as planned(
            job_key text, kind text, scope_id text, spec jsonb, reconcile boolean, priority integer
        )
        where not exists (
            select 1 from stash.redbark_consumer_task as previous
            where planned.job_key ~ '^[0-9a-f]{128}$'
                and previous.cycle_id = ${cycle}
                and previous.kind = planned.kind
                and previous.scope_id = planned.scope_id
                and previous.job_key ~ '^[0-9a-f]{64}$'
                and previous.spec->>'operation' = planned.spec->>'operation'
                and previous.spec->'input' = planned.spec->'input'
        )
        on conflict (cycle_id, job_key) do nothing`;
};
export async function enqueueCycle(
    sql: Transaction,
    c: Extract<RedbarkCommand, { action: "enqueue" }>,
): Promise<Record<string, unknown>> {
    const profile = c.profile,
        account = profile.id;
    if (typeof account !== "string" || profile.object !== "account")
        throw new DomainError("Invalid Redbark account");
    requireRow(
        await sql`select id from stash.user_redbark where remote_id=${account} limit 1`,
        "Redbark account has no local association",
    );
    const [old] = await sql<
        { id: string }[]
    >`select id from stash.redbark_consumer_cycle where source_account_id=${account} and status='running'`;
    if (old) return { cycle_id: old.id, resumed: true };
    const [cycle] = await sql<
        { id: string }[]
    >`insert into stash.redbark_consumer_cycle(source_account_id,scheduled_hour) values(${account},date_trunc('hour',now())) on conflict do nothing returning id`;
    if (!cycle) return { already_scheduled: true };
    const body = sql.json(profile);
    await sql`update stash.user_redbark set plan=${body}->>'plan',status=${body}->>'status',entitlements=${body}->'entitlements',limits=${body}->'limits',billing=${body}->'billing',timezone=${body}->>'timezone',api_version=${body}->>'api_version',modified_at=now(),payload=${body},observed_at=now() where remote_id=${account}`;
    await sql`insert into stash.redbark_resource(source_account_id,kind,resource_id,payload,seen_cycle) values(${account},'account',${account},${body},${cycle.id}) on conflict(source_account_id,kind,scope_id,resource_id) do update set payload=excluded.payload,seen_cycle=excluded.seen_cycle,observed_at=now(),deleted_at=null,changed_at=case when redbark_resource.payload is distinct from excluded.payload then now() else redbark_resource.changed_at end`;
    await insertJobs(sql, cycle.id, c.jobs);
    // Hosted flows cannot be enumerated; known IDs are refreshed from their retained cache identity.
    await sql`insert into stash.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority) select ${cycle.id},'known:'||kind||':'||resource_id,kind,'',jsonb_build_object('key','known:'||kind||':'||resource_id,'operation','get_'||kind,'input',jsonb_build_object('path',jsonb_build_object('id',resource_id)),'kind',kind,'scope','','reconcile',false,'priority',45),false,45 from stash.redbark_resource where source_account_id=${account} and kind in ('link_session','destination_link') and deleted_at is null on conflict do nothing`;
    await sql`delete from stash.redbark_consumer_cycle where id in (select id from stash.redbark_consumer_cycle where status<>'running' and finished_at<now()-interval '30 days' limit 500)`;

    return { cycle_id: cycle.id, resumed: false };
}
export async function nextTask(
    sql: Transaction,
    cycle: Cycle,
    credential: string,
): Promise<Record<string, unknown>> {
    const [task] = await sql<
        { data: Record<string, unknown> }[]
    >`select to_jsonb(t) as data from stash.redbark_consumer_task t
        where cycle_id=${cycle.id} and status='pending' and available_at<=now()
        and not exists (
            select 1 from stash.redbark_request_gate g
            where g.credential_id=${credential} and g.operation=t.spec->>'operation'
            and g.scope_id in ('', t.scope_id) and g.retry_at>now()
        )
        order by priority,updated_at,id limit 1`;
    if (task) return { task: task.data, started_at: cycle.started_at };

    return {
        waiting:
            (
                await sql`select id from stash.redbark_consumer_task where cycle_id=${cycle.id} and status='pending' limit 1`
            ).length > 0,
    };
}
/**
 * Reconcile completed scopes and record the coverage of a complete transaction scan.
 *
 * @param sql - The transaction holding the current cycle lock.
 * @param cycle - The running import cycle and its transaction history cutoff.
 *
 * @returns The cycle outcome and task counts, or the pending work count.
 */
export const finishCycle = async (
    sql: Transaction,
    cycle: Cycle,
): Promise<Record<string, unknown>> => {
    const { deferred } = requireRow(
        await sql<{ deferred: number }[]>`
        select count(*)::int as deferred from stash.redbark_consumer_task
        where cycle_id=${cycle.id} and status='pending'`,
    );
    if (deferred) return { status: "pending", deferred };
    // Reconcile deletions only for scopes backed by complete inventory
    await lockRedbarkOwners(sql, cycle.source_account_id);
    await sql`update stash.redbark_resource r set deleted_at=now() where r.source_account_id=${cycle.source_account_id} and r.seen_cycle<>${cycle.id} and r.deleted_at is null and exists(select 1 from stash.redbark_consumer_task t where t.cycle_id=${cycle.id} and t.kind=r.kind and t.scope_id=r.scope_id group by t.kind,t.scope_id having bool_and(t.status='completed') and bool_or(t.reconcile))`;
    await sql`update stash.redbark_resource child set deleted_at=now() where child.source_account_id=${cycle.source_account_id} and child.deleted_at is null and exists(select 1 from stash.redbark_resource parent where parent.source_account_id=${cycle.source_account_id} and parent.deleted_at is not null and parent.resource_id=child.scope_id and ((parent.kind='account_item' and child.kind in ('balance','account_details','transaction','holding','trade')) or (parent.kind='sync' and child.kind in ('sync_run','category_mapping')) or (parent.kind='ruleset' and child.kind='rule') or (parent.kind='destination' and child.kind='destination_resource')))`;
    await restoreRedbarkDuplicates(sql, cycle.source_account_id);

    // Keep the overall job outcome separate from the completeness of bank history
    const counts = requireRow(
        await sql<
            {
                tasks: number;
                failed: number;
                skipped: number;
                incomplete: number;
                transactions_complete: boolean;
            }[]
        >`select count(*)::int as tasks,
            count(*) filter (where status='failed')::int as failed,
            count(*) filter (where status='skipped')::int as skipped,
            count(*) filter (where status<>'completed')::int as incomplete,
            count(*) filter (where kind='account_item') > 0 and
                count(*) filter (where kind in ('account_item','transaction') and status<>'completed') = 0
                as transactions_complete
        from stash.redbark_consumer_task where cycle_id=${cycle.id}`,
    );
    const status = counts.incomplete ? "partial" : "succeeded";
    await sql`update stash.redbark_consumer_cycle set status=${status},finished_at=now() where id=${cycle.id}`;

    // Bank scans end at cycle start even if pagination carries them into a later day
    if (counts.transactions_complete)
        await sql`update stash.user_redbark
            set last_synced_at=greatest(last_synced_at,${cycle.started_at}::timestamptz)
            where remote_id=${cycle.source_account_id}`;

    return {
        status,
        cycle_id: cycle.id,
        tasks: counts.tasks,
        failed: counts.failed,
        skipped: counts.skipped,
    };
};
