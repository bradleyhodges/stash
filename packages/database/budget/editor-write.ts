import "server-only";

import type {
    BudgetItemsSaveResult,
    BudgetSaveFailure,
} from "@repo/shared/budget/editor-types";
import type { BudgetPlanCommand } from "@repo/shared/budget/schemas";
import { saveBillRuleInTransaction } from "../budget-matching/write";
import { resolvePayeesInTransaction } from "../payees/resolve";
import { DomainError } from "../query";
import type { Transaction } from "../transaction";
import { availableBudgetCategories } from "./category-validation";

interface Source {
    key: string;
    currency: string;
    direction: string;
    kind: string;
}

/** Keep each source and its assignment atomic while other valid draft items can still save. */
export const saveEditorItems = async (
    sql: Transaction,
    user: string,
    command: Extract<BudgetPlanCommand, { action: "items.save" }>,
): Promise<BudgetItemsSaveResult> => {
    // A stale draft exits before any individual editor savepoint can change a record
    const [state] = await sql<
        { revision: string }[]
    >`select revision from stash.budget_editor_state where "user"=${user}`;
    if ((state?.revision ?? "initial") !== command.expectedRevision)
        throw new DomainError(
            "Your budget changed while you were editing. Reload it before saving.",
            409,
        );

    const result: BudgetItemsSaveResult = {
        success: true,
        revision: command.expectedRevision,
        savedSourceKeys: [],
        savedRuleIds: [],
        deletedBudgetIds: [],
        failures: [],
    };

    /** Isolates an actionable item failure while letting infrastructure errors abort the write. */
    const attempt = async (
        failure: Omit<BudgetSaveFailure, "error">,
        work: (save: Transaction) => Promise<void>,
    ): Promise<boolean> => {
        try {
            await sql.savepoint(work);

            return true;
        } catch (error) {
            if (!(error instanceof DomainError)) throw error;
            result.failures.push({ ...failure, error: error.message });

            return false;
        }
    };

    // Resolve the owner's budget sources before validating edits and funding references
    const keys = [
        ...new Set([
            ...command.itemOrder,
            ...command.items.flatMap((item) => [
                item.sourceKey,
                ...(item.fundingSourceKey ? [item.fundingSourceKey] : []),
            ]),
        ]),
    ];
    const sources = keys.length
        ? await sql<Source[]>`
        select 'budget:'||id as key,upper(currency) as currency,direction,'budget' as kind from stash.budget where "user"=${user} and deleted_at is null and 'budget:'||id in ${sql(keys)}
        union all select 'employment:'||id,upper(pay_currency),'income','employment' from stash.employment where "user"=${user} and deleted_at is null and 'employment:'||id in ${sql(keys)}
        union all select 'rental:'||r.id,upper(r.currency),'income','rental' from stash.rental_income r join stash.property p on p.id=r.property_id and p."user"=${user} and p.deleted_at is null where r."user"=${user} and r.deleted_at is null and 'rental:'||r.id in ${sql(keys)}
        union all select 'liability:'||id,upper(currency),'expense','liability' from stash.liability where "user"=${user} and deleted_at is null and 'liability:'||id in ${sql(keys)}`
        : [];
    const byKey = new Map(sources.map((source) => [source.key, source]));
    const manuals = command.items.flatMap((item) =>
        item.budget ? [item.budget] : [],
    );
    const existing = manuals.length
        ? await sql<{ id: string; user: string; deleted_at: string | null }[]>`
        select id,"user",deleted_at from stash.budget where id in ${sql(manuals.map((budget) => budget.id))}`
        : [];
    const existingById = new Map(existing.map((budget) => [budget.id, budget]));
    const categories = await availableBudgetCategories(sql, user, [
        ...command.categoryOrder,
        ...command.items.map((item) => item.category),
    ]);
    const accountIds = [
        ...new Set(
            command.items.flatMap((item) =>
                item.accountId ? [item.accountId] : [],
            ),
        ),
    ];
    const accounts = accountIds.length
        ? await sql<{ id: string; currency: string }[]>`
        select a.id,upper(coalesce(b.currency,a.currency,'UNKNOWN')) as currency from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=${user} left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null where a."user"=${user} and a.deleted_at is null and a.id in ${sql(accountIds)}`
        : [];
    const byAccount = new Map(
        accounts.map((account) => [account.id, account.currency]),
    );

    // Save new income before expenses which refer to it as their funding source.
    const orderedItems = [...command.items].sort(
        (a, b) =>
            Number(b.budget?.direction === "income") -
            Number(a.budget?.direction === "income"),
    );
    for (const item of orderedItems) {
        const saved = await attempt(
            { kind: "item", sourceKey: item.sourceKey },
            async (save) => {
                const budget = item.budget;
                const previous = budget
                    ? existingById.get(budget.id)
                    : undefined;
                if (previous && (previous.user !== user || previous.deleted_at))
                    throw new DomainError("This budget is no longer available");
                const source = budget
                    ? {
                          key: item.sourceKey,
                          currency: budget.currency,
                          direction: budget.direction,
                          kind: "budget",
                      }
                    : byKey.get(item.sourceKey);
                if (!source)
                    throw new DomainError("This source is no longer available");
                if (!categories.has(item.category))
                    throw new DomainError(
                        "Choose an available category from the list",
                    );
                if (
                    (source.kind === "employment" ||
                        source.kind === "rental") &&
                    item.accountId
                )
                    throw new DomainError(
                        "Set the receiving account in Income",
                    );
                if (
                    item.accountId &&
                    byAccount.get(item.accountId) !== source.currency
                )
                    throw new DomainError(
                        "Choose an available account in the same currency",
                    );
                if (item.fundingSourceKey) {
                    const funding = byKey.get(item.fundingSourceKey);
                    if (
                        source.direction !== "expense" ||
                        funding?.direction !== "income" ||
                        funding.currency !== source.currency
                    )
                        throw new DomainError(
                            "Choose income in the same currency to fund this expense",
                        );
                }
                if (budget) {
                    const original = byKey.get(item.sourceKey);
                    if (
                        original &&
                        (original.direction !== budget.direction ||
                            original.currency !== budget.currency)
                    ) {
                        const funded =
                            await save`select source_key from stash.budget_assignment where "user"=${user} and funding_source_key=${item.sourceKey} limit 1`;
                        if (funded.length)
                            throw new DomainError(
                                "Remove this income from funded expenses before changing its type or currency",
                            );
                    }
                    const rows =
                        await save`insert into stash.budget ${save({ id: budget.id, user, name: budget.name, direction: budget.direction, amount: budget.amount, currency: budget.currency, frequency: budget.frequency, next_due: budget.nextDue, ...(budget.additionalDates !== undefined ? { additional_dates: budget.additionalDates } : {}), ...(budget.excludedDates !== undefined ? { excluded_dates: budget.excludedDates } : {}) })}
                    on conflict(id) do update set name=excluded.name,direction=excluded.direction,amount=excluded.amount,currency=excluded.currency,frequency=excluded.frequency,next_due=excluded.next_due,additional_dates=coalesce(${budget.additionalDates ?? null}::date[],budget.additional_dates),excluded_dates=coalesce(${budget.excludedDates ?? null}::date[],budget.excluded_dates) where budget."user"=${user} and budget.deleted_at is null returning id`;
                    if (!rows.length)
                        throw new DomainError(
                            "This budget is no longer available",
                        );
                }
                const payees = await resolvePayeesInTransaction(save, user, [
                    item,
                ]);
                const payee = payees.get(item.sourceKey);
                if (!payee) throw new DomainError("Choose an available payee");
                await save`insert into stash.budget_assignment ${save({ user, source_key: item.sourceKey, category: item.category, merchant: payee.merchant, payee_id: payee.payeeId, description: item.description ?? "", tags: item.tags ?? [], show_in_bills_calendar: item.showInBillsCalendar ?? true, notify_upcoming_payments: item.notifyUpcomingPayments ?? false, account_id: item.accountId, funding_source_key: item.fundingSourceKey, priority: item.priority, extra_monthly_payment: item.extraMonthlyPayment ?? 0 })}
                on conflict("user",source_key) do update set category=excluded.category,merchant=excluded.merchant,payee_id=excluded.payee_id,description=coalesce(${item.description ?? null},budget_assignment.description),tags=coalesce(${item.tags ?? null}::text[],budget_assignment.tags),show_in_bills_calendar=coalesce(${item.showInBillsCalendar ?? null},budget_assignment.show_in_bills_calendar),notify_upcoming_payments=coalesce(${item.notifyUpcomingPayments ?? null},budget_assignment.notify_upcoming_payments),account_id=excluded.account_id,funding_source_key=excluded.funding_source_key,priority=excluded.priority,extra_monthly_payment=coalesce(${item.extraMonthlyPayment ?? null},budget_assignment.extra_monthly_payment),updated_at=now()`;
                byKey.set(item.sourceKey, source);
            },
        );
        if (saved) result.savedSourceKeys.push(item.sourceKey);
    }
    for (const id of command.deletedBudgetIds ?? []) {
        const sourceKey = `budget:${id}`;
        const saved = await attempt(
            { kind: "delete", sourceKey },
            async (save) => {
                const rows =
                    await save`update stash.budget set deleted_at=now() where id=${id} and "user"=${user} and deleted_at is null returning id`;
                if (!rows.length)
                    throw new DomainError(
                        "A budget selected for deletion is no longer available",
                    );
                await save`delete from stash.budget_assignment where "user"=${user} and source_key=${sourceKey}`;
                await save`update stash.budget_assignment set funding_source_key=null,updated_at=now() where "user"=${user} and funding_source_key=${sourceKey}`;
            },
        );
        if (saved) {
            result.deletedBudgetIds.push(id);
            byKey.delete(sourceKey);
        }
    }

    // Matching rules run after budget writes so a new rule can refer to a source just saved
    for (const rule of command.matchingRules ?? []) {
        const saved = await attempt(
            { kind: "rule", sourceKey: rule.sourceKey, ruleId: rule.id },
            async (save) => {
                await saveBillRuleInTransaction(save, user, rule);
            },
        );
        if (saved) result.savedRuleIds.push(rule.id);
    }

    // Persist only ordering labels and source keys the editor can still use
    const categoryOrder = command.categoryOrder.filter((name) =>
        categories.has(name),
    );
    const itemOrder = command.itemOrder.filter((key) => byKey.has(key));
    const [savedState] = await sql<{ revision: string }[]>`
        insert into stash.budget_editor_state("user",category_order,item_order,revision) values(${user},${categoryOrder},${itemOrder},gen_random_uuid()::text)
        on conflict("user") do update set category_order=excluded.category_order,item_order=excluded.item_order,revision=excluded.revision,updated_at=now() returning revision`;
    if (command.visibleColumns)
        await sql`update stash.budget_editor_state set visible_columns=${command.visibleColumns} where "user"=${user}`;
    result.revision = savedState.revision;

    return result;
};
