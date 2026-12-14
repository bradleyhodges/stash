import "server-only";

import {
    type BankLoanTerms,
    type LiabilityInput,
    LOAN_SYNCED_FIELDS,
    type LoanSyncedField,
    type WealthCommand,
} from "@repo/shared/wealth/types";
import { readDefaultBudgetCategory } from "../budget/calendar-preferences";
import { decimalUnits } from "../decimal";
import { DomainError } from "../query";
import { requireRow, type SqlRow, type Transaction } from "../transaction";
import {
    creditCardMinimum,
    DEFAULT_CREDIT_MINIMUM_FLOOR,
    DEFAULT_CREDIT_MINIMUM_PERCENTAGE,
} from "./credit-card-minimum";
import {
    availableLoanFields,
    parseBankLoanTerms,
    resolveLoanTerms,
} from "./loan-terms";

/** Asset references include archived assets when changing their historical currency. */
const hasAssetLinks = async (
    sql: Transaction,
    user: string,
    id: string,
    activeOnly: boolean,
): Promise<boolean> => {
    const [row] = await sql<{ linked: boolean }[]>`select
        exists(select 1 from stash.property where "user"=${user} and ${id}=any(array[loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability]) and (not ${activeOnly} or deleted_at is null))
        or exists(select 1 from stash.vehicle where "user"=${user} and loan_linked_liability=${id} and (not ${activeOnly} or deleted_at is null))
        or exists(select 1 from stash.other_asset where "user"=${user} and linked_liability=${id} and (not ${activeOnly} or deleted_at is null)) as linked`;

    return row?.linked === true;
};

/** Shared by standalone liabilities and asset creation; the caller owns the transaction. */
export const saveLiability = async (
    sql: Transaction,
    user: string,
    data: LiabilityInput,
    id?: string,
): Promise<string> => {
    const old = id
        ? requireRow(
              await sql<
                  SqlRow<"liability">[]
              >`select * from stash.liability where id=${id} and "user"=${user} and deleted_at is null for update`,
          )
        : undefined;
    if (data.balanceSource === "bank" && !data.linkedAccountId)
        throw new DomainError("Choose a bank account for automatic balances");

    let lender: string | null = null;
    let bankTerms: BankLoanTerms | null = null;
    if (data.linkedAccountId) {
        // Compare using the effective currency shown by the bank account selector
        const account = await sql<
            {
                currency: string;
                institution_name: string | null;
                payload: unknown;
                observed_at: string | null;
            }[]
        >`select upper(coalesce(b.currency,a.currency,'UNKNOWN')) as currency,a.institution_name,d.payload,d.observed_at
            from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=${user}
            left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
            left join stash.redbark_account_details d on d.account_id=a.id and d.user_redbark_id=u.id and d.deleted_at is null
            where a.id=${data.linkedAccountId} and a."user"=${user} and a.deleted_at is null`;
        if (!account[0] || account[0].currency !== data.currency)
            throw new DomainError(
                "Linked account is unavailable or uses another currency",
            );
        lender = account[0].institution_name?.trim() || null;
        bankTerms = parseBankLoanTerms(
            account[0].payload,
            account[0].observed_at,
        );
        const duplicate =
            await sql`select id from stash.liability where "user"=${user} and deleted_at is null and linked_account=${data.linkedAccountId} and id is distinct from ${id ?? null} limit 1`;
        if (duplicate.length)
            throw new DomainError(
                "This bank account is already linked to a liability",
            );
    }

    // Retain existing sync choices when an older client omits them
    const selectedFields: LoanSyncedField[] = !data.linkedAccountId
        ? []
        : (data.syncedFields ??
          (old
              ? old.synced_fields.filter((field): field is LoanSyncedField =>
                    LOAN_SYNCED_FIELDS.some((known) => known === field),
                )
              : availableLoanFields(bankTerms)));
    const syncedFields = selectedFields.filter(
        (field) => data.type !== "credit" || field !== "minimumPayment",
    );

    // Retain saved values for selected fields while provider observations are unavailable
    const preserved: LiabilityInput = { ...data };
    if (old) {
        const prior = {
            interestRate: Number(
                old.wealth_interest_rate ?? old.interest_rate_annum ?? 0,
            ),
            startBalance: Number(old.wealth_start_balance ?? old.start_balance),
            startDate: old.start_date,
            endDate: old.end_date,
            minimumPayment: Number(
                old.wealth_minimum_payment ?? old.min_payment_amount ?? 0,
            ),
            frequency: (old.wealth_frequency ??
                data.frequency) as LiabilityInput["frequency"],
            repaymentType:
                old.repayment_type as LiabilityInput["repaymentType"],
            rateType: old.rate_type as LiabilityInput["rateType"],
        };
        for (const field of syncedFields) {
            Object.assign(preserved, { [field]: prior[field] });
            if (field === "minimumPayment")
                preserved.frequency = prior.frequency;
        }
    }

    data = resolveLoanTerms(preserved, syncedFields, bankTerms);
    const creditPercentage =
        data.type === "credit"
            ? (data.creditMinimumPercentage ??
              (old?.credit_minimum_percentage == null
                  ? DEFAULT_CREDIT_MINIMUM_PERCENTAGE
                  : Number(old.credit_minimum_percentage)))
            : null;
    const creditFloor =
        data.type !== "credit"
            ? null
            : data.creditMinimumFloor !== undefined
              ? data.creditMinimumFloor
              : old?.credit_minimum_percentage != null
                ? old.credit_minimum_floor == null
                    ? null
                    : Number(old.credit_minimum_floor)
                : DEFAULT_CREDIT_MINIMUM_FLOOR;
    if (creditPercentage !== null) {
        data = {
            ...data,
            frequency: "month",
            minimumPayment: creditCardMinimum(
                data.currentBalance,
                creditPercentage,
                creditFloor,
            ),
        };
    }

    if (data.startDate !== undefined && !data.startDate)
        throw new DomainError("Enter the loan start date");
    const startDate = data.startDate ?? old?.start_date;
    const endDate = data.endDate === undefined ? old?.end_date : data.endDate;
    if (startDate && endDate && endDate < startDate)
        throw new DomainError("Loan end date cannot precede its start date");

    if (id && old) {
        // Keep recorded repayments and linked assets in the same currency as the liability
        const payments =
            await sql`select id from stash.liability_payment where "user"=${user} and liability_id=${id} limit 1`;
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
        ...(data.startDate !== undefined ? { start_date: data.startDate } : {}),
        ...(data.endDate !== undefined ? { end_date: data.endDate } : {}),
        ...(data.repaymentType !== undefined
            ? { repayment_type: data.repaymentType }
            : {}),
        ...(data.rateType !== undefined ? { rate_type: data.rateType } : {}),
        synced_fields: syncedFields,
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
        credit_minimum_percentage: creditPercentage,
        credit_minimum_floor: creditFloor,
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
              >`update stash.liability set ${sql(values)},modified_at=now() where id=${id} and "user"=${user} returning id`,
          ).id
        : requireRow(
              await sql<
                  { id: string }[]
              >`insert into stash.liability ${sql({ ...values, user, start_balance: data.startBalance, type })} returning id`,
          ).id;
    if (
        !old ||
        data.currency !== old.currency ||
        data.currentBalance !==
            Number(old.current_balance ?? old.start_balance) ||
        data.interestRate !==
            Number(old.wealth_interest_rate ?? old.interest_rate_annum ?? 0) ||
        data.balanceSource !== old.balance_source
    ) {
        const manualBalance =
            data.balanceSource === "manual" ? data.currentBalance : null;
        const manualRate = syncedFields.includes("interestRate")
            ? null
            : data.interestRate;
        if (manualBalance !== null || manualRate !== null)
            await sql`insert into stash.liability_observation("user",liability_id,currency,date,observed_at,balance,interest_rate,source) values(${user},${savedId},${data.currency},(now() at time zone 'Australia/Perth')::date,now(),${manualBalance},${manualRate},'manual') on conflict (liability_id,source,currency,date) do update set balance=excluded.balance,interest_rate=excluded.interest_rate,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at`;
    }
    if (
        data.linkedAccountId &&
        (!old ||
            old.linked_account !== data.linkedAccountId ||
            old.balance_source !== data.balanceSource ||
            JSON.stringify(old.synced_fields) !== JSON.stringify(syncedFields))
    )
        await sql`select stash.capture_liability_bank_observations(${savedId})`;
    if (lender) {
        const category = await readDefaultBudgetCategory(
            sql,
            user,
            "liability",
        );

        await sql`insert into stash.budget_assignment("user",source_key,category,merchant)
            values(${user},${`liability:${savedId}`},${category},${lender})
            on conflict("user",source_key) do update set merchant=excluded.merchant,updated_at=now()
            where btrim(budget_assignment.merchant)=''`;
    }

    return savedId;
};

/** Archives an owned liability after checking for active asset links. */
export const archiveLiability = async (
    sql: Transaction,
    user: string,
    id: string,
): Promise<string> => {
    if (await hasAssetLinks(sql, user, id, true))
        throw new DomainError(
            "Unlink this liability from its assets before archiving",
        );

    return requireRow(
        await sql<
            { id: string }[]
        >`update stash.liability set deleted_at=now() where id=${id} and "user"=${user} and deleted_at is null returning id`,
    ).id;
};

/** Records an owned loan payment and applies its balance effect where appropriate. */
export const recordLiabilityPayment = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "liability.payment" }>,
): Promise<string> => {
    const debt = requireRow(
        await sql<
            SqlRow<"liability">[]
        >`select * from stash.liability where id=${command.id} and "user"=${user} and deleted_at is null for update`,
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
    >`select max(date) as date from stash.liability_payment where "user"=${user} and liability_id=${command.id}`;
    if (latest?.date && command.date < latest.date)
        throw new DomainError("Payment date precedes a recorded payment");
    const row = requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.liability_payment ${sql({ user, liability_id: command.id, principal: command.principal, interest: command.interest, fees: command.fees, date: command.date })} returning id`,
    );
    await sql`update stash.liability set current_balance=coalesce(current_balance,start_balance::numeric)-${command.principal}::numeric,modified_at=now() where id=${command.id} and "user"=${user}`;
    // The recorded payment confirms its resulting balance, not the rate that applied on a past date.
    await sql`insert into stash.liability_observation("user",liability_id,currency,date,observed_at,balance,interest_rate,source) select "user",id,currency,${command.date}::date,now(),current_balance,null,'payment' from stash.liability where id=${command.id} and "user"=${user} on conflict(liability_id,source,currency,date) do update set balance=excluded.balance,interest_rate=excluded.interest_rate,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at`;
    // Recording a backdated payment also changes the balance known now.
    await sql`insert into stash.liability_observation("user",liability_id,currency,date,observed_at,balance,interest_rate,source) select "user",id,currency,(now() at time zone 'Australia/Perth')::date,now(),current_balance,coalesce(wealth_interest_rate,interest_rate_annum),'manual' from stash.liability where id=${command.id} and "user"=${user} on conflict(liability_id,source,currency,date) do update set balance=excluded.balance,interest_rate=excluded.interest_rate,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at`;

    return row.id;
};
