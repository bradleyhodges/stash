import "server-only";
import { defaultBudgetCategory } from "../budget/categories";
import { decimalUnits } from "../decimal";
import { DomainError } from "../query";
import { requireRow, type SqlRow, type Transaction } from "../transaction";
import type { LiabilityInput, WealthCommand } from "./types";

/** Asset references include archived assets when changing their historical currency. */
async function hasAssetLinks(
    sql: Transaction,
    user: string,
    id: string,
    activeOnly: boolean,
) {
    const [row] = await sql<{ linked: boolean }[]>`select
        exists(select 1 from public.property where "user"=${user} and ${id}=any(array[loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability]) and (not ${activeOnly} or deleted_at is null))
        or exists(select 1 from public.vehicle where "user"=${user} and loan_linked_liability=${id} and (not ${activeOnly} or deleted_at is null))
        or exists(select 1 from public.other_asset where "user"=${user} and linked_liability=${id} and (not ${activeOnly} or deleted_at is null)) as linked`;
    return row?.linked === true;
}

/** Shared by standalone liabilities and asset creation; the caller owns the transaction. */
export async function saveLiability(
    sql: Transaction,
    user: string,
    data: LiabilityInput,
    id?: string,
) {
    if (data.balanceSource === "bank" && !data.linkedAccountId)
        throw new DomainError("Choose a bank account for automatic balances");
    let lender: string | null = null;
    if (data.linkedAccountId) {
        // Match the normalized currency exposed by readBankAccounts; Redbark may use lowercase.
        const account = await sql<
            { currency: string; institution_name: string | null }[]
        >`select upper(coalesce(b.currency,a.currency,'UNKNOWN')) as currency,a.institution_name
            from public.redbark_account a join public.user_redbark u on u.id=a.user_redbark_id and u."user"=${user}
            left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
            where a.id=${data.linkedAccountId} and a."user"=${user} and a.deleted_at is null`;
        if (!account[0] || account[0].currency !== data.currency)
            throw new DomainError(
                "Linked account is unavailable or uses another currency",
            );
        lender = account[0].institution_name?.trim() || null;
        const duplicate =
            await sql`select id from public.liability where "user"=${user} and deleted_at is null and linked_account=${data.linkedAccountId} and id is distinct from ${id ?? null} limit 1`;
        if (duplicate.length)
            throw new DomainError(
                "This bank account is already linked to a liability",
            );
    }
    if (id) {
        const old = requireRow(
            await sql<
                SqlRow<"liability">[]
            >`select * from public.liability where id=${id} and "user"=${user} and deleted_at is null for update`,
        );
        const payments =
            await sql`select id from public.liability_payment where "user"=${user} and liability_id=${id} limit 1`;
        if (
            payments.length &&
            (data.currency !== old.currency ||
                decimalUnits(data.currentBalance) !==
                    decimalUnits(old.current_balance ?? old.start_balance) ||
                decimalUnits(data.startBalance) !==
                    decimalUnits(old.wealth_start_balance ?? old.start_balance))
        )
            throw new DomainError(
                "Balances and currency cannot change after payments; record a payment instead",
            );
        if (
            data.currency !== old.currency &&
            (await hasAssetLinks(sql, user, id, false))
        )
            throw new DomainError(
                "Currency cannot change while linked to an asset",
            );
    }
    const values = {
        ...(data.nextPaymentDate !== undefined
            ? { next_payment_date: data.nextPaymentDate }
            : {}),
        name: data.name,
        wealth_type: data.type,
        currency: data.currency,
        wealth_start_balance: data.startBalance,
        current_balance: data.currentBalance,
        wealth_interest_rate: data.interestRate,
        wealth_minimum_payment: data.minimumPayment,
        wealth_frequency: data.frequency,
        linked_account: data.linkedAccountId,
        balance_source: data.balanceSource,
    };
    const type = {
        vehicle: "car",
        credit: "credit_card",
        mortgage: "loan",
        personal: "loan",
        other: "other",
    }[data.type];
    const savedId = id
        ? requireRow(
              await sql<
                  { id: string }[]
              >`update public.liability set ${sql(values)},modified_at=now() where id=${id} and "user"=${user} returning id`,
          ).id
        : requireRow(
              await sql<
                  { id: string }[]
              >`insert into public.liability ${sql({ ...values, user, start_balance: data.startBalance, type })} returning id`,
          ).id;
    if (lender)
        await sql`insert into public.budget_assignment("user",source_key,category,merchant)
            values(${user},${`liability:${savedId}`},${defaultBudgetCategory("liability")},${lender})
            on conflict("user",source_key) do update set merchant=excluded.merchant,updated_at=now()
            where btrim(budget_assignment.merchant)=''`;
    return savedId;
}

export async function archiveLiability(
    sql: Transaction,
    user: string,
    id: string,
) {
    if (await hasAssetLinks(sql, user, id, true))
        throw new DomainError(
            "Unlink this liability from its assets before archiving",
        );
    return requireRow(
        await sql<
            { id: string }[]
        >`update public.liability set deleted_at=now() where id=${id} and "user"=${user} and deleted_at is null returning id`,
    ).id;
}

export async function recordLiabilityPayment(
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "liability.payment" }>,
) {
    const debt = requireRow(
        await sql<
            SqlRow<"liability">[]
        >`select * from public.liability where id=${command.id} and "user"=${user} and deleted_at is null for update`,
    );
    if (debt.balance_source === "bank")
        throw new DomainError(
            "Bank balances already include payments; view the linked account activity",
        );
    if (
        decimalUnits(command.principal) >
        decimalUnits(debt.current_balance ?? debt.start_balance)
    )
        throw new DomainError("Principal exceeds the remaining balance");
    const [latest] = await sql<
        { date: string | null }[]
    >`select max(date) as date from public.liability_payment where "user"=${user} and liability_id=${command.id}`;
    if (latest?.date && command.date < latest.date)
        throw new DomainError("Payment date precedes a recorded payment");
    const row = requireRow(
        await sql<
            { id: string }[]
        >`insert into public.liability_payment ${sql({ user, liability_id: command.id, principal: command.principal, interest: command.interest, fees: command.fees, date: command.date })} returning id`,
    );
    await sql`update public.liability set current_balance=coalesce(current_balance,start_balance::numeric)-${command.principal}::numeric,modified_at=now() where id=${command.id} and "user"=${user}`;
    return row.id;
}
