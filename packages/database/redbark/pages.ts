import "server-only";

import { applyImportedMerchantCorrections } from "../merchants/corrections";
import { applyMerchantRules } from "../merchants/rules";
import { DomainError } from "../query";
import type { Transaction } from "../transaction";
import type { Cycle, RedbarkCommand, Task } from "./commands";
import { lockRedbarkOwners, mergeRedbarkDuplicates } from "./duplicates";
import { insertJobs } from "./queue";

/** Persist one validated provider page and its next checkpoint in the same transaction. */
export async function commitPage(
    sql: Transaction,
    cycle: Cycle,
    task: Task,
    c: Extract<RedbarkCommand, { action: "commit" }>,
) {
    const rows = c.records.map((r) => {
        if (
            task.kind === "institution" &&
            (typeof r.payload.provider !== "string" ||
                typeof r.payload.id !== "string")
        )
            throw new DomainError("Invalid institution identity");

        return {
            source_account_id: cycle.source_account_id,
            kind: task.kind,
            scope_id: task.scope_id,
            resource_id:
                task.kind === "institution"
                    ? JSON.stringify([r.payload.provider, r.payload.id])
                    : r.id,
            payload: r.payload,
            seen_cycle: cycle.id,
        };
    });
    // A duplicate provider ID in a page must not produce a partial projection.
    if (new Set(rows.map((r) => r.resource_id)).size !== rows.length)
        throw new DomainError("Duplicate Redbark page identity");
    // Category sync can rename assigned labels, so serialize it with owner edits too
    if (
        (task.kind === "transaction" || task.kind === "category") &&
        rows.length
    )
        await lockRedbarkOwners(sql, cycle.source_account_id);
    if (rows.length)
        await sql`insert into stash.redbark_resource ${sql(rows)} on conflict(source_account_id,kind,scope_id,resource_id) do update set payload=excluded.payload,seen_cycle=excluded.seen_cycle,observed_at=now(),deleted_at=null,changed_at=case when redbark_resource.payload is distinct from excluded.payload then now() else redbark_resource.changed_at end`;
    if (task.kind === "transaction" && rows.length) {
        // Reconcile duplicate projections before advancing the durable cursor
        const ids = rows.map((row) => row.resource_id);
        await mergeRedbarkDuplicates(sql, cycle.source_account_id, ids);
        const scope = {
            sourceAccountId: cycle.source_account_id,
            accountId: task.scope_id,
            ids,
        };
        await applyImportedMerchantCorrections(sql, scope);
        await applyMerchantRules(sql, 1000, scope);
    }
    await insertJobs(sql, cycle.id, c.children);
    await sql`update stash.redbark_consumer_task set state=${sql.json(c.state)},revision=revision+1,pages=pages+1,rows_seen=rows_seen+${rows.length},attempts=0,error_code=null,request_id=null,updated_at=now(),status=${c.complete ? "completed" : "pending"} where id=${task.id}`;

    return {};
}
export async function failTask(
    sql: Transaction,
    cycle: Cycle,
    task: Task,
    c: Extract<RedbarkCommand, { action: "fail" }>,
) {
    const spec =
        task.spec && typeof task.spec === "object" && !Array.isArray(task.spec)
            ? task.spec
            : null;
    if (
        ["resource_missing", "resource_not_found"].includes(c.code) &&
        ["get_link_session", "get_destination_link"].includes(
            String(spec?.operation),
        )
    ) {
        await sql`update stash.redbark_resource set deleted_at=now() where source_account_id=${cycle.source_account_id} and kind=${task.kind} and resource_id=${sql.json(task.spec)}#>>'{input,path,id}' and deleted_at is null`;
    }
    const status = c.skip
        ? "skipped"
        : c.retry && task.attempts < 4
          ? "pending"
          : "failed";
    await sql`update stash.redbark_consumer_task set status=${status},attempts=attempts+1,revision=revision+1,updated_at=now(),available_at=now()+make_interval(secs=>${c.delay_seconds}),error_code=${c.code},request_id=${c.request_id ?? null} where id=${task.id}`;

    return { status };
}
