import "server-only";

import { billMatchingRuleSchema } from "@repo/shared/budget-matching/schemas";
import { billTransactionKey } from "@repo/shared/budget-matching/types";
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
import {
    MAX_RECURRING_PAYMENT_SEEDS,
    type RecurringSuggestionWithEvidence,
} from "./types";

/** The caller holds the owner lock; the budget, rule and decision share its transaction. */
export const createRecurringBudget = async (
    sql: Transaction,
    user: string,
    suggestion: RecurringSuggestionWithEvidence,
): Promise<string> => {
    if (suggestion.direction === "income")
        await requireCurrentIncomeEvidence(sql, user, suggestion);

    const id = fromPublicId("budget", createPublicId("budget"));
    const name = suggestion.name.trim().slice(0, 120);
    const sourceKey = `budget:${id}`;

    // Recheck expense examples in the owned cache before converting a suggestion into a rule
    const rows =
        suggestion.direction === "expense"
            ? await readBillCharges(sql, user, {
                  identities: suggestion.seedTransactions,
              })
            : [];
    if (
        suggestion.direction === "expense" &&
        (rows.length < 3 ||
            rows.length > MAX_RECURRING_PAYMENT_SEEDS ||
            rows.length !== suggestion.seedTransactions.length ||
            rows.some((row) => !isEligibleBillSeed(suggestion, row)))
    )
        throw new DomainError(
            "These payments have changed. Refresh to review the latest suggestion",
            409,
        );

    // Only expense suggestions create automatic bill matching rules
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

        // A foreign-currency charge may come from an account that cannot fund the budget currency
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
};

/** Bind a fresh income suggestion to the owned cached rows from which it was calculated. */
const requireCurrentIncomeEvidence = async (
    sql: Transaction,
    user: string,
    suggestion: RecurringSuggestionWithEvidence,
): Promise<void> => {
    const identities = suggestion.seedTransactions;
    const versions = suggestion.incomeSeedVersions;
    const changed =
        "These payments have changed. Refresh to review the latest suggestion";
    if (
        identities.length < 3 ||
        identities.length > MAX_RECURRING_PAYMENT_SEEDS ||
        new Set(identities.map(billTransactionKey)).size !==
            identities.length ||
        !versions ||
        versions.length !== identities.length ||
        versions.some((version) => !/^\d{1,10}$/.test(version))
    )
        throw new DomainError(changed, 409);

    // Hold the verified cache rows until the budget and its decision commit
    const evidence = identities.map((identity, index) => ({
        connection_id: identity.connectionId,
        account_id: identity.accountId,
        transaction_id: identity.transactionId,
        version: versions[index],
    }));
    const current = await sql`
        select t.id
        from jsonb_to_recordset(${sql.json(evidence)}::jsonb)
            as e(connection_id text, account_id text, transaction_id text, version text)
        join stash.redbark_transaction t on t.user_redbark_id=e.connection_id
            and t.account_id=e.account_id and t.id=e.transaction_id
        join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id
            and a.id=t.account_id and a."user"=${user} and a.deleted_at is null
        join stash.user_redbark u on u.id=t.user_redbark_id and u."user"=${user}
        where t.xmin::text=e.version and t.deleted_at is null and t.status='posted'
            and t.amount>0 and upper(t.currency)=${suggestion.currency}
            and not exists (
                select 1 from stash.transaction_annotation n
                where n."user"=${user} and n.user_redbark_id=t.user_redbark_id
                    and n.account_id=t.account_id and n.transaction_id=t.id and n.is_transfer
            )
        for share of t,a,u`;

    if (current.length !== identities.length)
        throw new DomainError(changed, 409);
};
