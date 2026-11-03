import "server-only";

import type { IncomeState } from "@repo/shared/income/types";
import { queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import { accountDto, propertyDto } from "./dto";
import {
    incomeAccountsQuery,
    incomePage,
    incomePropertiesQuery,
    incomeReferences,
} from "./queries";

/** Detail forms need account choices, plus property choices for rent; other income sections stay unloaded. */
export async function readIncomeDetailChoices(
    db: DatabaseClient,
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
                incomeAccountsQuery(db, user, {
                    from,
                    to,
                    active: true,
                    signal: queryTimeout(),
                }),
            page,
            limit,
        ),
        kind === "rental"
            ? incomePage(
                  (from, to) =>
                      incomePropertiesQuery(db, user, {
                          from,
                          to,
                          active: true,
                          signal: queryTimeout(),
                      }),
                  page,
                  limit,
              )
            : { rows: [], pagination: empty },
    ]);
    const selectedAccount =
        accountId && !accounts.rows.some((row) => row.id === accountId)
            ? await incomeReferences([accountId], (ids) =>
                  incomeAccountsQuery(db, user, {
                      ids,
                      signal: queryTimeout(),
                  }),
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
            stripeAvailable: false,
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
