import { readBudgetPlan } from "./budget/read";
import { publicAllocationPlan } from "./records/wire/budget";
import { createSupabaseServiceClient } from "./server";
import { transactionClient } from "./transaction";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = await createSupabaseServiceClient({
        fetch: async (...args) => {
            const response = await fetch(...args);
            if (!response.ok) {
                const path = new URL(String(args[0])).pathname;
                const body = await response
                    .clone()
                    .json()
                    .catch(() => ({}));
                console.log(
                    JSON.stringify({
                        path,
                        status: response.status,
                        code: body.code,
                        message: body.message,
                    }),
                );
            }
            return response;
        },
    });
    const { data, error } = await db
        .from("User")
        .select("id")
        .order("id")
        .limit(10);
    if (error) throw new Error(`user_lookup_${error.code}`);
    for (const [index, user] of (data ?? []).entries()) {
        for (const date of ["2026-10-12", "2026-10-13"]) {
            try {
                const plan = publicAllocationPlan(
                    await readBudgetPlan(user.id, date, db),
                );
                console.log(
                    JSON.stringify({
                        userIndex: index,
                        date,
                        result: "ok",
                        entries: plan.entries.length,
                    }),
                );
            } catch (error) {
                console.log(
                    JSON.stringify({
                        userIndex: index,
                        date,
                        error:
                            error instanceof Error
                                ? {
                                      name: error.name,
                                      message: error.message,
                                      stack: error.stack
                                          ?.split("\n")
                                          .slice(1, 7),
                                  }
                                : String(error),
                    }),
                );
            }
        }
    }
}
main()
    .catch((error) => {
        console.log({
            name: error.name,
            code: error.code,
            message: error.message,
        });
        process.exitCode = 1;
    })
    .finally(() => transactionClient().end());
