/** Read-only verification of live pagination, joins, editor references and response schemas. */
import assert from "node:assert/strict";
import { readIncomeState } from "../income/read";
import { incomeStateSchema } from "../income/schemas";
import { readIncomeRecord } from "../records/read-income";
import { createSupabaseServiceClient } from "../server";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = await createSupabaseServiceClient();
    const users = await db.from("User").select("id").limit(3);
    assert.ifError(users.error);
    let checks = 0;
    for (const user of users.data ?? []) {
        for (const page of [1, 2, 100000]) {
            incomeStateSchema.parse(
                await readIncomeState(user.id, page, 1, db),
            );
            checks++;
        }
        const state = await readIncomeState(user.id, 1, 100, db);
        for (const kind of ["employment", "rental"] as const) {
            const rows =
                kind === "employment" ? state.employments : state.rentals;
            if (rows[0]) {
                const detail = await readIncomeRecord(
                    db,
                    user.id,
                    kind,
                    rows[0].id,
                );
                if ("state" in detail) incomeStateSchema.parse(detail.state);
                checks++;
            }
        }
    }
    console.log(
        `Verified ${checks} live income reads for ${users.data?.length ?? 0} owners; no writes.`,
    );
}

main().catch((error: unknown) => {
    console.error(
        error instanceof Error
            ? error.message
            : "Income read verification failed",
    );
    process.exitCode = 1;
});
