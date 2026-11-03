import { incomeStateSchema } from "@repo/shared/income/schemas";
import { queryRows, sql } from "../drizzle/query";
import { readIncomeState } from "../income/read";
import { readIncomeRecord } from "../records/read-income";
import { createDatabaseClient } from "../server";
import { closeDatabase } from "../transaction";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = await createDatabaseClient();
    const users = await queryRows<{ id: string }>(
        db,
        sql`select id from stash."user" order by id limit 3`,
    );

    let checks = 0;
    for (const user of users) {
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
        `Verified ${checks} live income reads for ${users.length} owners; no writes.`,
    );
}

main()
    .finally(closeDatabase)
    .catch((error: unknown) => {
        console.error(
            error instanceof Error
                ? error.message
                : "Income read verification failed",
        );
        process.exitCode = 1;
    });
