import "server-only";

import { inTransaction, type Transaction } from "../transaction";
import { createBillMatcher } from "./matcher";
import { readBillRulesInTransaction, streamBillCharges } from "./read";

const MATCH_WRITE_BATCH_SIZE = 500;

type Payment = {
    transaction_id: string;
    rule_id: string;
    paid_on: string;
    amount: number;
};

type MatchCounts = { processed: number; matched: number };

/** Replaces one owner's automatic results atomically while keeping unchanged rows intact. */
export const refreshBillMatchesInTransaction = async (
    sql: Transaction,
    user: string,
    signal: AbortSignal,
): Promise<MatchCounts> => {
    signal.throwIfAborted();
    const counts: MatchCounts = { processed: 0, matched: 0 };
    const rules = (await readBillRulesInTransaction(sql, user)).flatMap(
        ({ rule, issue }) => (issue === null ? [rule] : []),
    );
    const active = rules.filter((rule) => rule.enabled);

    if (!active.length) {
        await sql`delete from stash.bill_payment_match where "user"=${user}`;

        return counts;
    }

    // Use one chronological scan so cadence anchors and overlapping rules agree in every view.
    const matcher = createBillMatcher(rules);
    const previous = await sql<Payment[]>`
        select transaction_id, rule_id, paid_on, amount::float8 as amount
        from stash.bill_payment_match where "user"=${user}
    `;
    const stale = new Map(
        previous.map((payment) => [payment.transaction_id, payment]),
    );

    await streamBillCharges(sql, user, active, signal, async (charges) => {
        const changed: (Payment & { user: string })[] = [];
        counts.processed += charges.length;

        for (const charge of charges) {
            const rule = matcher.match(charge);
            if (!rule || !charge.date || charge.amount === null) continue;

            counts.matched++;
            const old = stale.get(charge.id);
            stale.delete(charge.id);

            const amount = Math.abs(charge.amount);
            if (
                old?.rule_id === rule.id &&
                old.paid_on === charge.date &&
                old.amount === amount
            )
                continue;

            changed.push({
                user,
                transaction_id: charge.id,
                rule_id: rule.id,
                paid_on: charge.date,
                amount,
            });
        }

        // Write only new or changed assignments. Manual links are applied when reading results.
        for (
            let offset = 0;
            offset < changed.length;
            offset += MATCH_WRITE_BATCH_SIZE
        ) {
            signal.throwIfAborted();
            const batch = changed.slice(
                offset,
                offset + MATCH_WRITE_BATCH_SIZE,
            );
            await sql`insert into stash.bill_payment_match ${sql(batch)}
                on conflict ("user", transaction_id) do update set
                    rule_id=excluded.rule_id, paid_on=excluded.paid_on, amount=excluded.amount`;
        }
    });

    // Remove assignments that no longer match after bank data or rules changed.
    const expired = [...stale.keys()];
    for (
        let offset = 0;
        offset < expired.length;
        offset += MATCH_WRITE_BATCH_SIZE
    ) {
        signal.throwIfAborted();
        const batch = expired.slice(offset, offset + MATCH_WRITE_BATCH_SIZE);
        await sql`delete from stash.bill_payment_match where "user"=${user} and transaction_id=any(${batch}::text[])`;
    }

    signal.throwIfAborted();

    return counts;
};

/** Runs bill matching for owners with active rules or results that may need clearing. */
export const runBillMatching = async (
    signal: AbortSignal,
): Promise<MatchCounts> => {
    signal.throwIfAborted();
    const owners = await inTransaction(
        (sql) => sql<{ user: string }[]>`
        select "user" from stash.budget_matching_rule where enabled
        union select "user" from stash.bill_payment_match order by "user"
    `,
    );

    const totals: MatchCounts = { processed: 0, matched: 0 };
    for (const { user } of owners) {
        signal.throwIfAborted();

        // Keep bank data and rules consistent throughout each owner's scan and commit their results together.
        const counts = await inTransaction(
            (sql) => refreshBillMatchesInTransaction(sql, user, signal),
            "repeatable read",
        );
        totals.processed += counts.processed;
        totals.matched += counts.matched;
    }

    return totals;
};
