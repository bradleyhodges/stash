import "server-only";

import type { WealthCommand } from "@repo/shared/wealth/types";
import { decimalUnits } from "../decimal";
import { DomainError } from "../query";
import { requireRow, type SqlRow, type Transaction } from "../transaction";

/** Records a trade and updates the owned holding in the same transaction. */
export const recordTrade = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "investment.trade" }>,
): Promise<string> => {
    decimalUnits(command.units);
    decimalUnits(command.price);
    let holding: SqlRow<"holding"> | undefined;
    if (command.holdingId)
        holding = requireRow(
            await sql<
                SqlRow<"holding">[]
            >`select * from stash.holding where id=${command.holdingId} and "user"=${user} for update`,
        );
    else {
        [holding] = await sql<
            SqlRow<"holding">[]
        >`select * from stash.holding where "user"=${user} and symbol=${command.symbol} and type=${command.type} and currency=${command.currency} for update`;
        if (!holding) {
            if (command.side !== "buy")
                throw new DomainError("Buy units before recording a sale");
            holding = requireRow(
                await sql<
                    SqlRow<"holding">[]
                >`insert into stash.holding ${sql({ user, symbol: command.symbol, name: command.name, type: command.type, currency: command.currency, current_price: command.price, price_date: command.date })} returning *`,
            );
        }
    }
    if (
        holding.currency !== command.currency ||
        holding.type !== command.type ||
        holding.symbol !== command.symbol
    )
        throw new DomainError("Trade details must match the holding");
    const [latest] = await sql<
        { date: string | null }[]
    >`select max(date) as date from stash.trade where "user"=${user} and holding_id=${holding.id}`;
    if (latest?.date && command.date < latest.date)
        throw new DomainError("Trade date precedes a recorded trade");
    if (
        command.side === "sell" &&
        decimalUnits(command.units) > decimalUnits(holding.units)
    )
        throw new DomainError("Sale exceeds the units held");
    const row = requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.trade ${sql({ user, holding_id: holding.id, side: command.side, units: command.units, price: command.price, fees: command.fees, date: command.date })} returning id`,
    );
    await sql`update stash.holding set units=units+${command.side === "buy" ? command.units : -command.units}::numeric where id=${holding.id} and "user"=${user}`;

    return row.id;
};

/** Saves a manual price for an owned holding. */
export const updatePrice = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "investment.price" }>,
): Promise<string> => {
    decimalUnits(command.price);

    return requireRow(
        await sql<
            { id: string }[]
        >`update stash.holding set current_price=${command.price},price_date=${command.date},price_source='manual',price_observed_at=null,price_fx_date=null where id=${command.id} and "user"=${user} and (price_date is null or price_date<=${command.date}::date) returning id`,
        "Record is unavailable or date precedes the current record",
    ).id;
};

/** Records a dividend against an owned holding. */
export const recordDividend = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "investment.dividend" }>,
): Promise<string> => {
    requireRow(
        await sql`select id from stash.holding where id=${command.holdingId} and "user"=${user}`,
    );

    return requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.dividend ${sql({ user, holding_id: command.holdingId, amount: command.amount, franking: command.franking, withheld: command.withheld, date: command.date })} returning id`,
    ).id;
};

/** Creates or updates a super account and its balance history. */
export const saveSuperAccount = async (
    sql: Transaction,
    user: string,
    command: Extract<
        WealthCommand,
        { action: "super.create" | "super.update" }
    >,
): Promise<string> => {
    const data = command.account;
    if (command.action === "super.update") {
        const old = requireRow(
            await sql<
                SqlRow<"super_account">[]
            >`select * from stash.super_account where id=${command.id} and "user"=${user} for update`,
        );
        const history =
            await sql`select id from stash.super_contribution where "user"=${user} and account_id=${command.id} limit 1`;
        if (history.length && data.currency !== old.currency)
            throw new DomainError("Currency cannot change after contributions");
        if (data.balanceDate < old.balance_date)
            throw new DomainError("Balance date precedes the current balance");
    }
    const values = {
        name: data.name,
        currency: data.currency,
        balance: data.balance,
        balance_date: data.balanceDate,
    };

    return requireRow(
        command.action === "super.create"
            ? await sql<
                  { id: string }[]
              >`insert into stash.super_account ${sql({ ...values, user })} returning id`
            : await sql<
                  { id: string }[]
              >`update stash.super_account set ${sql(values)} where id=${command.id} and "user"=${user} returning id`,
    ).id;
};

/** Records a contribution for an owned super account. */
export const recordSuperContribution = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "super.contribution" }>,
): Promise<string> => {
    requireRow(
        await sql`select id from stash.super_account where id=${command.accountId} and "user"=${user} for update`,
    );

    // Contributions are historical cash flows; they do not rewrite a statement balance.
    return requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.super_contribution ${sql({ user, account_id: command.accountId, type: command.type, amount: command.amount, tax: command.tax, date: command.date })} returning id`,
    ).id;
};
