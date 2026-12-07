import "server-only";

import type {
    BudgetItemsSaveResult,
    BudgetPlanResult,
} from "@repo/shared/budget/editor-types";
import {
    type BudgetPlanCommand,
    budgetPlanCommandSchema,
} from "@repo/shared/budget/schemas";
import type { PlanSource } from "@repo/shared/budget/types";
import { readReportingCurrencyInTransaction } from "../instance-config/currency";
import { resolvePayeesInTransaction } from "../payees/resolve";
import { DomainError } from "../query";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";
import { saveCalendarPreferences } from "./calendar-preferences";
import { requireBudgetCategories } from "./category-validation";
import { saveEditorItems } from "./editor-write";
import { combinedPaydayFrequency } from "./payday-options";

const MAX_UPDATES_PER_MINUTE = 60;

const SOURCE_TABLES = {
    employment: "employment",
    rental: "rental_income",
    liability: "liability",
    budget: "budget",
} as const;

/** Loads a source from the closed set of owned budget tables and checks rental property access. */
const source = async (
    sql: Transaction,
    user: string,
    key: string,
): Promise<{
    currency: string;
    direction: string | undefined;
    kind: string;
}> => {
    const [kind, id] = key.split(":");
    if (!(kind in SOURCE_TABLES))
        throw new DomainError("Choose an available source");

    const table = SOURCE_TABLES[kind as keyof typeof SOURCE_TABLES];
    const currency = kind === "employment" ? "pay_currency" : "currency";
    const row = requireRow(
        await sql<
            { currency: string; direction?: string }[]
        >`select ${sql(currency)} as currency${kind === "budget" ? sql`,direction` : sql``} from stash.${sql(table)} where id=${id} and "user"=${user} and deleted_at is null`,
        "This source is no longer available",
    );

    // Rentals depend on a separately owned and active property
    if (kind === "rental")
        requireRow(
            await sql`select r.id from stash.rental_income r join stash.property p on p.id=r.property_id and p."user"=${user} and p.deleted_at is null where r.id=${id} and r."user"=${user}`,
            "This rental property is no longer available",
        );

    return {
        currency: row.currency,
        direction:
            kind === "budget"
                ? row.direction
                : kind === "liability"
                  ? "expense"
                  : "income",
        kind,
    };
};
/** Checks that the selected account belongs to the owner and uses the source currency. */
const account = async (
    sql: Transaction,
    user: string,
    id: string | null,
    currency: string,
): Promise<void> => {
    if (!id) return;

    // Compare the account's effective currency after normalising provider values
    const [row] = await sql<
        { currency: string }[]
    >`select upper(coalesce(b.currency,a.currency,'UNKNOWN')) as currency from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=${user} left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null where a.id=${id} and a."user"=${user} and a.deleted_at is null`;
    if (!row || row.currency !== currency)
        throw new DomainError(
            "Choose an available account in the same currency",
        );
};
/** Applies the validated command inside the transaction that owns the request ledger. */
const dispatch = async (
    sql: Transaction,
    user: string,
    command: BudgetPlanCommand,
): Promise<string | BudgetItemsSaveResult> => {
    if (command.action === "preferences.save") {
        if (
            command.paydaySource &&
            !combinedPaydayFrequency(command.paydaySource)
        ) {
            const income = await source(sql, user, command.paydaySource);
            const currency = await readReportingCurrencyInTransaction(sql);
            if (income.direction !== "income" || income.currency !== currency)
                throw new DomainError(
                    `Choose an available ${currency} income source`,
                );
        }

        // Retain existing editor settings when a preference field is omitted
        await sql`insert into stash.budget_editor_state("user") values(${user}) on conflict("user") do nothing`;
        await sql`update stash.budget_editor_state set
            visible_columns=coalesce(${command.visibleColumns ?? null}::text[],visible_columns),
            show_category_totals=coalesce(${command.showCategoryTotals ?? null},show_category_totals),
            show_cents=coalesce(${command.showCents ?? null},show_cents),
            payday_source=coalesce(${command.paydaySource ?? null},payday_source),
            updated_at=now() where "user"=${user}`;

        return user;
    }

    if (command.action === "items.save")
        return saveEditorItems(sql, user, command);
    if (command.action === "calendar.save") {
        const preferences = command.preferences;
        await source(sql, user, preferences.sourceKey);
        await saveCalendarPreferences(
            sql,
            user,
            preferences.sourceKey,
            preferences.sourceKey.split(":")[0] as PlanSource,
            preferences,
        );

        return preferences.sourceKey;
    }

    if (command.action === "assignment.save") {
        const a = command.assignment;
        const original = await source(sql, user, a.sourceKey);
        await requireBudgetCategories(sql, user, [a.category]);
        if (
            (original.kind === "employment" || original.kind === "rental") &&
            a.accountId
        )
            throw new DomainError("Set the receiving account in Income");
        await account(sql, user, a.accountId, original.currency);
        if (a.fundingSourceKey) {
            // An assignment can route only same-currency income to an expense
            const funding = await source(sql, user, a.fundingSourceKey);
            if (
                original.direction !== "expense" ||
                funding.direction !== "income" ||
                funding.currency !== original.currency
            )
                throw new DomainError(
                    "Choose income in the same currency to fund this expense",
                );
        }

        const payees = await resolvePayeesInTransaction(sql, user, [a]);
        const payee = payees.get(a.sourceKey);
        if (!payee) throw new DomainError("Choose an available payee");
        await sql`insert into stash.budget_assignment ${sql({ user, source_key: a.sourceKey, category: a.category, merchant: payee.merchant, payee_id: payee.payeeId, account_id: a.accountId, funding_source_key: a.fundingSourceKey })} on conflict("user",source_key) do update set category=excluded.category,merchant=excluded.merchant,payee_id=excluded.payee_id,account_id=excluded.account_id,funding_source_key=excluded.funding_source_key,updated_at=now()`;

        return a.sourceKey;
    }

    if (command.action === "allocation.archive")
        return requireRow(
            await sql<
                { id: string }[]
            >`update stash.budget_allocation set deleted_at=now() where id=${command.id} and "user"=${user} and deleted_at is null returning id`,
        ).id;
    const a = command.allocation;
    const currency = a.currency ?? "AUD";
    const existing = await sql<
        { user: string; deleted_at: string | null; currency: string }[]
    >`select "user",deleted_at,currency from stash.budget_allocation where id=${a.id}`;
    if (
        existing.length &&
        (existing[0].user !== user || existing[0].deleted_at)
    )
        throw new DomainError("Allocation is unavailable");
    if (existing[0] && existing[0].currency !== currency)
        throw new DomainError(
            "Create a new allocation to use a different currency",
        );

    // Check funding and goal ownership while the same owner lock protects the write
    await account(sql, user, a.accountId, currency);
    if (a.goalId)
        requireRow(
            await sql`select id from stash.wealth_goal where id=${a.goalId} and "user"=${user} and currency=${currency} and deleted_at is null`,
            `Choose an active goal in ${currency}`,
        );

    if (
        a.preset !== "custom" &&
        (
            await sql`select id from stash.budget_allocation where "user"=${user} and currency=${currency} and preset=${a.preset} and id<>${a.id} and deleted_at is null`
        ).length
    )
        throw new DomainError(
            "This preset is already configured. Edit the existing allocation.",
        );
    if (
        a.goalId &&
        (
            await sql`select id from stash.budget_allocation where "user"=${user} and goal_id=${a.goalId} and id<>${a.id} and deleted_at is null`
        ).length
    )
        throw new DomainError("This goal already has a budget allocation");
    if (
        a.mode === "remainder" &&
        a.enabled &&
        (
            await sql`select id from stash.budget_allocation where "user"=${user} and currency=${currency} and mode='remainder' and enabled and id<>${a.id} and deleted_at is null`
        ).length
    )
        throw new DomainError(
            "Only one allocation can receive the remaining income",
        );
    const values = {
        currency,
        name: a.name,
        preset: a.preset,
        mode: a.mode,
        amount: a.amount,
        account_id: a.accountId,
        goal_id: a.goalId,
        enabled: a.enabled,
    };

    await sql`insert into stash.budget_allocation ${sql({ id: a.id, user, ...values })} on conflict(id) do update set ${sql(values)},updated_at=now() where budget_allocation."user"=${user}`;

    return a.id;
};
/** Owner locking and the existing request ledger make duplicate form submits safe across domains. */
export const writeBudgetPlanInTransaction = async (
    sql: Transaction,
    user: string,
    command: BudgetPlanCommand,
): Promise<BudgetPlanResult> => {
    await lockOwner(sql, user);

    // A replay returns its original result before taking another mutation slot
    const body = sql.json(JSON.parse(JSON.stringify(command)));
    const [previous] = await sql<
        { matches: boolean; result: BudgetPlanResult }[]
    >`select command=${body} as matches,result from stash.wealth_request where "user"=${user} and request_id=${command.requestId}`;
    if (previous) {
        if (!previous.matches)
            throw new DomainError(
                "Request key was already used with different data",
            );

        return previous.result;
    }

    const [rate] = await sql<
        { count: number }[]
    >`select count(*)::int as count from stash.wealth_request where "user"=${user} and created_at>now()-interval '1 minute'`;
    if (rate.count >= MAX_UPDATES_PER_MINUTE)
        throw new DomainError("Too many updates; try again in a minute", 429);

    const saved = await dispatch(sql, user, command);
    const result =
        typeof saved === "string"
            ? { success: true as const, id: saved }
            : saved;

    // Keep the result and its request identity in the same transaction
    await sql`insert into stash.wealth_request("user",request_id,command,result) values(${user},${command.requestId},${body},${sql.json(result)})`;

    return result;
};
/** Validates the command and performs the owner-scoped write atomically. */
export const writeBudgetPlan = async (
    user: string,
    input: BudgetPlanCommand,
): Promise<BudgetPlanResult> => {
    const parsed = budgetPlanCommandSchema.safeParse(input);
    if (!parsed.success) throw new DomainError("Check the budget fields", 400);

    return inTransaction((sql) =>
        writeBudgetPlanInTransaction(sql, user, parsed.data),
    );
};
