import "server-only";

import { payeeNameSchema } from "@repo/shared/payees/schemas";
import { DomainError } from "../query";
import type { Transaction } from "../transaction";

interface PayeeAssignment {
    sourceKey: string;
    payeeId?: string | null;
    merchant: string;
}

interface ResolvedPayee {
    payeeId: string | null;
    merchant: string;
}

/**
 * Resolves selected and legacy free-text payees inside the owner's budget transaction.
 *
 * @param sql - The transaction that also saves the budget changes.
 * @param user - The owner of the payees and budget items.
 * @param items - Source keys with selected payee IDs or legacy merchant names.
 *
 * @returns The resolved payee and display name for each source key.
 *
 * @throws {DomainError} If the request names an invalid, unavailable or newly linked archived payee.
 */
export const resolvePayeesInTransaction = async (
    sql: Transaction,
    user: string,
    items: PayeeAssignment[],
): Promise<Map<string, ResolvedPayee>> => {
    const resolved = new Map<string, ResolvedPayee>();

    // Validate only the legacy text that needs a payee created in this transaction
    const named = items
        .filter((item) => !item.payeeId && item.merchant.trim())
        .map((item) => {
            const name = payeeNameSchema.safeParse(item.merchant);
            if (!name.success)
                throw new DomainError(
                    "Keep payee names between 1 and 160 characters",
                    400,
                );

            return { source_key: item.sourceKey, name: name.data };
        });

    if (named.length)
        await sql`insert into stash.payee("user",name)
            select distinct on (lower(btrim(regexp_replace(i.name, '[[:space:]]+', ' ', 'g')))) ${user},i.name
            from jsonb_to_recordset(${sql.json(named)}) as i(source_key text,name text)
            order by lower(btrim(regexp_replace(i.name, '[[:space:]]+', ' ', 'g'))),i.name
            on conflict("user",normalized_name) do nothing`;

    // Match by the selected ID or normalised name and check any existing archived assignment
    const names = new Map(named.map((row) => [row.source_key, row.name]));
    const input = items.map((item) => ({
        source_key: item.sourceKey,
        payee_id: item.payeeId ?? null,
        name: names.get(item.sourceKey) ?? "",
    }));
    const matches = items.length
        ? await sql<
              {
                  source_key: string;
                  id: string;
                  name: string;
                  archived_at: string | null;
                  existing_id: string | null;
              }[]
          >`
        select i.source_key,p.id,p.name,p.archived_at,a.payee_id as existing_id
        from jsonb_to_recordset(${sql.json(input)}) as i(source_key text,payee_id text,name text)
        join stash.payee p on p."user"=${user} and
            (case when i.payee_id is not null then p.id=i.payee_id
                else p.normalized_name=lower(btrim(regexp_replace(i.name, '[[:space:]]+', ' ', 'g'))) end)
        left join stash.budget_assignment a on a."user"=${user} and a.source_key=i.source_key`
        : [];

    for (const row of matches) {
        if (row.archived_at && row.existing_id !== row.id)
            throw new DomainError(
                "This payee is archived. Restore it in Payees before adding it to another item.",
            );
        resolved.set(row.source_key, { payeeId: row.id, merchant: row.name });
    }

    for (const item of items) {
        if (resolved.has(item.sourceKey)) continue;
        if (item.payeeId || item.merchant.trim())
            throw new DomainError("Choose an available payee");
        resolved.set(item.sourceKey, { payeeId: null, merchant: "" });
    }

    return resolved;
};
