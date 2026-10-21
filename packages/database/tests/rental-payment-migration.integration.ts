import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { inTransaction, transactionClient } from "../transaction";

/** Rehearses additive DDL and queue compatibility in one rolled-back transaction. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const [installed] = await sql<{ exists: boolean }[]>`
                select exists(select 1 from information_schema.columns where table_schema='public'
                and table_name='rental_income' and column_name='payment_provider') as exists`;
            if (!installed.exists) {
                await sql.unsafe(
                    readFileSync(
                        new URL(
                            "../../setup/supabase/migrations/20261018145603_rental_payment_tracking.sql",
                            import.meta.url,
                        ),
                        "utf8",
                    ),
                );
                const [existing] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from public.rental_income where payment_provider is not null`;
                assert.equal(
                    existing.count,
                    0,
                    "Existing rentals must require explicit tracking setup",
                );
            }
            const [windowColumn] = await sql<{ exists: boolean }[]>`
                select exists(select 1 from information_schema.columns where table_schema='public'
                and table_name='rental_income' and column_name='payment_start_date') as exists`;
            if (!windowColumn.exists)
                await sql.unsafe(
                    readFileSync(
                        new URL(
                            "../../setup/supabase/migrations/20261018150655_rental_payment_window.sql",
                            import.meta.url,
                        ),
                        "utf8",
                    ),
                );
            const [windowSchema] = await sql<
                {
                    is_nullable: string;
                    column_default: string | null;
                    data_type: string;
                }[]
            >`
                select is_nullable,column_default,data_type from information_schema.columns
                where table_schema='public' and table_name='rental_income' and column_name='payment_start_date'`;
            assert.deepEqual(windowSchema, {
                is_nullable: "YES",
                column_default: null,
                data_type: "date",
            });
            const [windowConstraint] = await sql<
                { valid: boolean; definition: string }[]
            >`
                select convalidated as valid,pg_get_constraintdef(oid) as definition from pg_constraint
                where conrelid='public.rental_income'::regclass and conname='rental_income_payment_window_check'`;
            assert.equal(windowConstraint.valid, true);
            assert.match(
                windowConstraint.definition,
                /payment_start_date <= next_due/,
            );
            const columns = await sql<
                {
                    table_name: string;
                    is_nullable: string;
                    column_default: string | null;
                }[]
            >`
                select table_name,is_nullable,column_default from information_schema.columns where table_schema='public'
                and ((table_name='rental_income' and column_name='payment_provider') or (table_name='stripe_transaction' and column_name='related_source_id'))
                order by table_name`;
            assert.equal(columns.length, 2);
            for (const column of columns) {
                assert.equal(column.is_nullable, "YES");
                assert.equal(column.column_default, null);
            }
            const user = `rent-migration-${randomUUID()}`;
            await sql`insert into public."User"(id,email,username) values(${user},${`${user}@example.invalid`},${user})`;
            await sql`insert into public.notification_delivery("user",channel,event,dedupe_key,payload)
                values(${user},'email','rent_overdue','fixture','{}'::jsonb)`;
            const [event] = await sql<{ event: string; status: string }[]>`
                select event,status from public.notification_delivery where "user"=${user}`;
            assert.deepEqual(event, {
                event: "rent_overdue",
                status: "pending",
            });
            const grants = await sql<
                {
                    table_name: string;
                    public_read: boolean;
                    service_read: boolean;
                    rls: boolean;
                }[]
            >`
                select relname as table_name,
                    has_table_privilege('anon',oid,'select') or has_table_privilege('authenticated',oid,'select') as public_read,
                    has_table_privilege('service_role',oid,'select') as service_read,relrowsecurity as rls
                from pg_class where oid in ('public.rental_income'::regclass,'public.stripe_transaction'::regclass)`;
            for (const grant of grants) {
                assert.equal(grant.public_read, false);
                assert.equal(grant.service_read, true);
                assert.equal(grant.rls, true);
            }
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
    assert.ok(verified);
    console.log(
        "Rental migration passed: nullable safe rollout, queue compatibility and private grants. DDL and fixtures rolled back.",
    );
}
void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
