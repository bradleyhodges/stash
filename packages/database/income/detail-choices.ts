import "server-only";
import { queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import { accountDto, propertyDto } from "./dto";
import {
    incomeAccountsQuery,
    incomePage,
    incomePropertiesQuery,
    incomeReferences,
} from "./queries";
import type { IncomeState } from "./types";

/** Detail forms need account choices, plus property choices for rent; other income sections stay unloaded. */
export async function readIncomeDetailChoices(
    db: SupabaseClient,
    user: string,
    kind: "employment" | "rental",
    accountId: string | null,
): Promise<IncomeState> {
    const page = 1,
        limit = 100;
    const empty = { page, limit, total: 0, hasMore: false };
    const [accounts, properties] = await Promise.all([
        incomePage(
            (from, to) =>
                incomeAccountsQuery(db, user)
                    .is("deleted_at", null)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        kind === "rental"
            ? incomePage(
                  (from, to) =>
                      incomePropertiesQuery(db, user)
                          .is("deleted_at", null)
                          .order("id", { ascending: false })
                          .range(from, to)
                          .abortSignal(queryTimeout()),
                  page,
                  limit,
              )
            : { rows: [], pagination: empty },
    ]);
    const selectedAccount =
        accountId && !accounts.rows.some((row) => row.id === accountId)
            ? await incomeReferences([accountId], (ids) =>
                  incomeAccountsQuery(db, user)
                      .in("id", ids)
                      .abortSignal(queryTimeout()),
              )
            : accounts.rows.filter((row) => row.id === accountId);
    return {
        employments: [],
        employers: [],
        rentals: [],
        rules: [],
        stripeConnections: [],
        accounts: accounts.rows.map(accountDto),
        properties: properties.rows.map(propertyDto),
        // These preferences are unused by detail editors; the income page reads the actual settings.
        preferences: {
            startOfWeek: 0,
            stripeEnabled: false,
            stripeHasKey: false,
        },
        references: {
            employments: [],
            employers: [],
            rentals: [],
            properties: [],
            stripeConnections: [],
            accounts: selectedAccount.map(accountDto),
        },
        pagination: {
            employments: empty,
            employers: empty,
            rentals: empty,
            rules: empty,
            stripeConnections: empty,
            accounts: accounts.pagination,
            properties: properties.pagination,
        },
    };
}
