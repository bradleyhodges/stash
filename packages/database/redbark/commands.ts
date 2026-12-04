import "server-only";

import { z } from "zod/v4";

import { DomainError } from "../query";
import { inTransaction, type Transaction } from "../transaction";
import type { Json } from "../types/supabase";
import { checkProfileGate, recordCooldown } from "./gates";
import { commitPage, failTask } from "./pages";
import { enqueueCycle, finishCycle, nextTask } from "./queue";

export const jsonObject = z.record(z.string(), z.json());
export const REDBARK_CONSUMER_LEASE_SECONDS = 330;
const credentialId = z.string().regex(/^[0-9a-f]{128}$/);
export const jobSchema = z.object({
    key: z.string().min(1).max(500),
    operation: z.string().min(1).max(150),
    input: jsonObject,
    kind: z.string().min(1).max(100),
    scope: z.string().max(500),
    reconcile: z.boolean(),
    priority: z.number().int().min(0).max(1000),
});
export const commandSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("acquire") }),
    z.object({ action: z.literal("renew") }),
    z.object({ action: z.literal("release") }),
    z.object({
        action: z.literal("profile"),
        credential: credentialId,
        legacy_credential: z
            .string()
            .regex(/^[0-9a-f]{64}$/)
            .optional(),
        enqueue: z.boolean(),
    }),
    z.object({
        action: z.literal("cooldown"),
        credential: credentialId,
        operations: z.array(z.string().min(1).max(150)).min(1).max(100),
        scope: z.string().max(500),
        delay_seconds: z.number().int().positive().max(2_147_483_647),
        code: z.string().min(1).max(100),
        request_id: z.string().max(100).nullable(),
    }),
    z.object({
        action: z.literal("enqueue"),
        credential: credentialId,
        profile: jsonObject,
        jobs: z.array(jobSchema).max(1000),
    }),
    z.object({
        action: z.literal("next"),
        credential: credentialId,
        account: z.string().min(1).max(255),
    }),
    z.object({
        action: z.literal("finish"),
        account: z.string().min(1).max(255),
    }),
    z.object({
        action: z.literal("commit"),
        account: z.string().min(1).max(255),
        task_id: z.uuid(),
        revision: z.number().int().nonnegative(),
        records: z
            .array(
                z.object({
                    id: z.string().min(1).max(500),
                    payload: jsonObject,
                }),
            )
            .max(1000),
        children: z.array(jobSchema).max(1000),
        state: jsonObject,
        complete: z.boolean(),
    }),
    z.object({
        action: z.literal("fail"),
        account: z.string().min(1).max(255),
        task_id: z.uuid(),
        revision: z.number().int().nonnegative(),
        code: z.string().max(100),
        request_id: z.string().max(100).nullish(),
        skip: z.boolean(),
        retry: z.boolean(),
        delay_seconds: z
            .number()
            .int()
            .nonnegative()
            .transform((value) => Math.max(1, Math.min(86400, value))),
    }),
]);
export type RedbarkCommand = z.infer<typeof commandSchema>;
export interface Cycle {
    id: string;
    source_account_id: string;
    started_at: string;
}
export interface Task {
    id: string;
    kind: string;
    scope_id: string;
    spec: Json;
    attempts: number;
    revision: number;
}
export const lostLease = () => new DomainError("lease_or_revision_lost", 409);

/** Global lease and task revisions fence ambiguous commits and concurrent import runs. */
export async function redbarkInTransaction(
    sql: Transaction,
    owner: string,
    c: RedbarkCommand,
): Promise<Record<string, unknown>> {
    if (c.action === "acquire") {
        const rows =
            await sql`insert into stash.redbark_consumer_lease(id,owner,expires_at) values(true,${owner},clock_timestamp()+make_interval(secs=>${REDBARK_CONSUMER_LEASE_SECONDS})) on conflict(id) do update set owner=excluded.owner,expires_at=clock_timestamp()+make_interval(secs=>${REDBARK_CONSUMER_LEASE_SECONDS}) where redbark_consumer_lease.expires_at<=clock_timestamp() returning id`;

        return { acquired: rows.length === 1 };
    }
    if (c.action === "renew") {
        // An expired owner must re-enter through acquisition and obtain a new worker identity.
        const rows =
            await sql`update stash.redbark_consumer_lease set expires_at=clock_timestamp()+make_interval(secs=>${REDBARK_CONSUMER_LEASE_SECONDS}) where id and owner=${owner} and expires_at>clock_timestamp() returning id`;

        return { owned: rows.length === 1 };
    }
    if (
        !(
            await sql`select id from stash.redbark_consumer_lease where id and owner=${owner} and expires_at>clock_timestamp() for update`
        ).length
    )
        throw lostLease();
    if (c.action === "release") {
        await sql`delete from stash.redbark_consumer_lease where id and owner=${owner}`;

        return {};
    }
    if (c.action === "profile") return checkProfileGate(sql, c);
    if (c.action === "cooldown") return recordCooldown(sql, c);
    if (c.action === "enqueue") {
        const cycle = await enqueueCycle(sql, c);

        // Acknowledge discovery only after the inventory is durable in this transaction.
        await sql`update stash.redbark_request_gate set snapshot_pending=false
            where credential_id=${c.credential} and operation='get_me' and scope_id='' and snapshot_pending`;

        return cycle;
    }
    const [cycle] = await sql<
        Cycle[]
    >`select id,source_account_id,started_at from stash.redbark_consumer_cycle where source_account_id=${c.account} and status='running' for update`;
    if (!cycle) return { idle: true };
    if (c.action === "next") return nextTask(sql, cycle, c.credential);
    if (c.action === "finish") return finishCycle(sql, cycle);
    const [task] = await sql<
        Task[]
    >`select id,kind,scope_id,spec,attempts,revision from stash.redbark_consumer_task where id=${c.task_id} and cycle_id=${cycle.id} and status='pending' for update`;
    if (!task || task.revision !== c.revision) throw lostLease();

    return c.action === "fail"
        ? failTask(sql, cycle, task, c)
        : commitPage(sql, cycle, task, c);
}
export function redbarkCommand(
    owner: string,
    action: string,
    data: Record<string, unknown> = {},
) {
    z.uuid().parse(owner);
    const command = commandSchema.parse({ ...data, action });
    if (Buffer.byteLength(JSON.stringify(command)) > 8 * 1024 * 1024)
        throw new DomainError("Redbark batch exceeds size limit");

    return inTransaction((sql) => redbarkInTransaction(sql, owner, command));
}
