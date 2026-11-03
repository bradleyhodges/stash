import "server-only";

import { billMatchingRuleSchema } from "@repo/shared/budget-matching/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { defaultBudgetCategory } from "../budget/categories";
import { availableBudgetCategories } from "../budget/category-validation";
import {
    isEligibleBillSeed,
    suggestBillConditions,
} from "../budget-matching/matcher";
import { readBillCharges } from "../budget-matching/read";
import { saveBillRuleInTransaction } from "../budget-matching/write";
import { resolvePayeesInTransaction } from "../payees/resolve";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import type { RecurringSuggestionWithEvidence } from "./types";

/** The caller holds the owner lock; the budget, rule and decision share its transaction. */
export async function createRecurringBudget(
    sql: Transaction,
    user: string,
    suggestion: RecurringSuggestionWithEvidence,
) {
    const id = fromPublicId("budget", createPublicId("budget"));
    const name = suggestion.name.trim().slice(0, 120);
    const sourceKey = `budget:${id}`;
    const rows =
        suggestion.direction === "expense"
            ? await readBillCharges(sql, user, {
                  identities: suggestion.seedTransactions,
              })
            : [];
    if (
        suggestion.direction === "expense" &&
        (rows.length < 3 ||
            rows.length > 50 ||
            rows.length !== suggestion.seedTransactions.length ||
            rows.some((row) => !isEligibleBillSeed(suggestion, row)))
    )
        throw new DomainError(
            "These payments have changed. Refresh to review the latest suggestion",
            409,
        );

    const parsed =
        suggestion.direction === "expense"
            ? billMatchingRuleSchema.safeParse({
                  ...suggestBillConditions(rows),
                  id: fromPublicId(
                      "matching_rule",
                      createPublicId("matching_rule"),
                  ),
                  sourceKey,
                  name,
                  enabled: true,
                  seedTransactions: suggestion.seedTransactions,
              })
            : null;
    if (parsed && !parsed.success)
        throw new DomainError(
            "These payments could not form a matching rule. Add this bill in Budget to choose its conditions",
            422,
        );

    await sql`insert into stash.budget ${sql({ id, user, name, direction: suggestion.direction, amount: suggestion.amount, currency: suggestion.currency, frequency: suggestion.frequency, next_due: suggestion.nextDue })}`;
    if (parsed?.success) {
        await saveBillRuleInTransaction(sql, user, parsed.data);
        const last = rows[rows.length - 1];
        const categories = await availableBudgetCategories(sql, user, [
            last.category,
        ]);
        const category = categories.has(last.category)
            ? last.category
            : defaultBudgetCategory("budget");
        // A foreign-currency charge may come from an account that cannot fund this budget currency.
        const [account] = await sql<
            { id: string }[]
        >`select a.id from stash.redbark_account a
            join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=${user}
            left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
            where a.id=${last.accountId} and a.user_redbark_id=${last.connectionId} and a."user"=${user} and a.deleted_at is null
            and upper(coalesce(b.currency,a.currency,'UNKNOWN'))=${suggestion.currency}`;
        const payees = await resolvePayeesInTransaction(sql, user, [
            {
                sourceKey,
                merchant: (
                    last.merchant.trim() || suggestion.name.trim()
                ).slice(0, 160),
            },
        ]);
        const payee = requireRow(
            [...payees.values()],
            "Choose an available payee",
        );
        await sql`insert into stash.budget_assignment ${sql({ user, source_key: sourceKey, category, merchant: payee.merchant, payee_id: payee.payeeId, account_id: account?.id ?? null, funding_source_key: null })}`;
    }

    return id;
}
