import "server-only";
import { decimalUnits } from "../decimal";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import { saveLiability } from "./liabilities";
import type { WealthCommand } from "./types";

type AssetCommand = Extract<WealthCommand, { action: `asset.${string}` }>;
/** Asset and inline loan changes are one atomic operation, including the opening valuation. */
export async function writeAsset(
    sql: Transaction,
    user: string,
    command: AssetCommand,
) {
    const kind = "asset" in command ? command.asset.kind : command.kind;
    const table = {
        property: "public.property",
        vehicle: "public.vehicle",
        other: "public.other_asset",
    }[kind];
    let old:
        | { currency: string; value: string; valuation_date: string | null }
        | undefined;
    if (command.action !== "asset.create")
        old = requireRow(
            await sql<
                {
                    currency: string;
                    value: string;
                    valuation_date: string | null;
                }[]
            >`select currency,${kind === "other" ? sql`current_value` : sql`coalesce(wealth_current_value,current_value::numeric)`} as value,valuation_date from ${sql(table)} where id=${command.id} and "user"=${user} and deleted_at is null for update`,
        );
    if (command.action === "asset.archive")
        return requireRow(
            await sql<
                { id: string }[]
            >`update ${sql(table)} set deleted_at=now() where id=${command.id} and "user"=${user} returning id`,
        ).id;
    if (command.action === "asset.value") {
        if (old?.valuation_date && command.date < old.valuation_date)
            throw new DomainError(
                "Valuation date precedes the current valuation",
            );
        const row = requireRow(
            await sql<
                { id: string }[]
            >`insert into public.asset_valuation ${sql({ user, asset_id: command.id, kind, value: command.value, date: command.date })} returning id`,
        );
        await sql`update ${sql(table)} set ${sql(kind === "other" ? "current_value" : "wealth_current_value")}=${command.value},valuation_date=${command.date} where id=${command.id} and "user"=${user}`;
        return row.id;
    }
    const data = command.asset;
    let links: string[] = [];
    if (command.action === "asset.update") {
        const history =
            await sql`select id from public.asset_valuation where "user"=${user} and kind=${kind} and asset_id=${command.id} limit 1`;
        if (
            old &&
            history.length &&
            (old.currency !== data.currency ||
                decimalUnits(old.value) !== decimalUnits(data.currentValue) ||
                old.valuation_date !== data.valuationDate)
        )
            throw new DomainError(
                "Recorded values and currency cannot change; add a valuation instead",
            );
        links = command.liabilityIds;
    } else if (command.finance.mode === "existing")
        links = command.finance.liabilityIds;
    else if (command.finance.mode === "new")
        links = [await saveLiability(sql, user, command.finance.liability)];
    if (
        links.length > (kind === "property" ? 4 : 1) ||
        new Set(links).size !== links.length
    )
        throw new DomainError("Too many linked liabilities");
    if (links.length) {
        const valid = await sql<
            { id: string }[]
        >`select id from public.liability where "user"=${user} and id in ${sql(links)} and deleted_at is null and currency=${data.currency}`;
        if (valid.length !== links.length)
            throw new DomainError(
                "Linked record is unavailable or uses another currency",
            );
    }
    const common = {
        name: data.name,
        currency: data.currency,
        valuation_date: data.valuationDate,
    };
    const values =
        kind === "other"
            ? {
                  ...common,
                  purchase_value: data.purchaseValue,
                  current_value: data.currentValue,
                  linked_liability: links[0] ?? null,
              }
            : {
                  ...common,
                  wealth_purchase_value: data.purchaseValue,
                  wealth_current_value: data.currentValue,
                  ...(kind === "property"
                      ? {
                            is_primary_residence: data.isPrimaryResidence,
                            loan1_linked_liability: links[0] ?? null,
                            loan2_linked_liability: links[1] ?? null,
                            loan3_linked_liability: links[2] ?? null,
                            loan4_linked_liability: links[3] ?? null,
                        }
                      : { loan_linked_liability: links[0] ?? null }),
              };
    if (command.action === "asset.update")
        return requireRow(
            await sql<
                { id: string }[]
            >`update ${sql(table)} set ${sql(values)} where id=${command.id} and "user"=${user} returning id`,
        ).id;
    const row = requireRow(
        await sql<
            { id: string }[]
        >`insert into ${sql(table)} ${sql({ ...values, user, purchase_value: data.purchaseValue, current_value: data.currentValue })} returning id`,
    );
    if (data.valuationDate)
        await sql`insert into public.asset_valuation ${sql({ user, asset_id: row.id, kind, value: data.currentValue, date: data.valuationDate })}`;
    return row.id;
}
