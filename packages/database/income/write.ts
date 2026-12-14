import "server-only";

import { incomeCommandSchema } from "@repo/shared/income/schemas";
import type { EmployerInput, IncomeCommand } from "@repo/shared/income/types";
import { DomainError } from "../query";
import type { SqlRow } from "../transaction";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";
import { resolveBankTransactionIdentities } from "../transactions/identity";
import { rentalDto } from "./dto";
import { assertRentalScheduleUpdate } from "./rental-schedule";
import {
    checkBankAccount,
    checkReceipt,
    checkRule,
    checkTarget,
} from "./validation";

const MAX_INCOME_RULES = 200;
const MAX_RECENT_INCOME_UPDATES = 60;

type IncomeWriteResult = { success: true; id: string };

/** Validate an income command and run it in a database transaction. */
export const writeIncome = (
    user: string,
    command: IncomeCommand,
): Promise<IncomeWriteResult> => {
    const parsed = incomeCommandSchema.parse(command);

    return inTransaction((sql) => writeIncomeInTransaction(sql, user, parsed));
};

/** Apply the command and persist its retry result atomically under the owner lock. */
export const writeIncomeInTransaction = async (
    sql: Transaction,
    user: string,
    command: IncomeCommand,
): Promise<IncomeWriteResult> => {
    await lockOwner(sql, user);
    await sql`select pg_advisory_xact_lock(hashtextextended(${`income:${user}`},0))`;

    // Return a previous result only when both the request key and body match
    const body = sql.json(JSON.parse(JSON.stringify(command)));
    const [prior] = await sql<
        { matches: boolean; result: { success: true; id: string } }[]
    >`select command=${body} as matches,result from stash.income_request where "user"=${user} and request_id=${command.requestId}`;
    if (prior) {
        if (!prior.matches)
            throw new DomainError(
                "Income request key already used with different data",
            );

        return prior.result;
    }
    // Check the update limit only for a new command
    const [{ count }] = await sql<
        { count: number }[]
    >`select count(*)::int as count from stash.income_request where "user"=${user} and created_at>now()-interval '1 minute'`;
    if (count >= MAX_RECENT_INCOME_UPDATES)
        throw new DomainError("Too many income updates", 429);

    const result: IncomeWriteResult = {
        success: true,
        id: await dispatch(sql, user, command),
    };
    await sql`insert into stash.income_request("user",request_id,command,result) values(${user},${command.requestId},${body},${sql.json(result)})`;

    return result;
};

/** Save an owned employer or copy a shared employer before editing it. */
const saveEmployer = async (
    sql: Transaction,
    user: string,
    input: EmployerInput,
): Promise<string> => {
    const fields = {
        legal_name: input.legalName,
        au_abn: input.abn,
        domain: input.domain,
    };

    if (input.id) {
        const old = requireRow(
            await sql<
                {
                    id: string;
                    user: string | null;
                    legal_name: string | null;
                    au_abn: string | null;
                    domain: string | null;
                }[]
            >`select id,"user",legal_name,au_abn,domain from stash.employer where id=${input.id} and ("user"=${user} or "user" is null) and deleted_at is null for update`,
            "Employer is unavailable",
        );
        // Reuse an unchanged shared employer or create a separate owned row
        if (old.user === null) {
            requireRow(
                await sql`select id from stash.employment where "user"=${user} and employer=${old.id} limit 1`,
                "Employer is unavailable",
            );
            if (
                old.legal_name === input.legalName &&
                old.au_abn === input.abn &&
                old.domain === input.domain
            )
                return old.id;
        } else
            return requireRow(
                await sql<
                    { id: string }[]
                >`update stash.employer set ${sql(fields)},modified_at=now() where id=${old.id} and "user"=${user} returning id`,
            ).id;
    }

    return requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.employer ${sql({ ...fields, user })} returning id`,
    ).id;
};

/** Apply a validated income command inside the owner-locked transaction. */
const dispatch = async (
    sql: Transaction,
    user: string,
    c: IncomeCommand,
): Promise<string> => {
    switch (c.action) {
        case "employment.create":
        case "employment.update": {
            if (c.action === "employment.update")
                requireRow(
                    await sql`select id from stash.employment where id=${c.id} and "user"=${user} and deleted_at is null for update`,
                    "Employment is unavailable",
                );
            await checkBankAccount(
                sql,
                user,
                c.employment.linkedAccountId,
                c.employment.currency,
            );
            const e = c.employment;
            const employer = await saveEmployer(sql, user, e.employer);

            // Omitted payroll fields keep their existing values on update
            const fields = {
                employer,
                type: e.type,
                status: e.status,
                start_date: e.startDate,
                resign_date: e.resignDate,
                end_date: e.endDate,
                annual_salary: e.annualSalary,
                net_pay: e.netPay,
                ...(e.nextPayDate !== undefined
                    ? { next_pay_date: e.nextPayDate }
                    : {}),
                pay_currency: e.currency,
                pay_frequency: e.payFrequency,
                pay_day_of_week: e.payDayOfWeek,
                pay_day_of_month: e.payDayOfMonth,
                pay_day_of_month_2: e.secondPayDayOfMonth,
                annual_bonus_amount: e.annualBonusAmount,
                annual_bonus_percent: e.annualBonusPercent,
                annual_bonus_pay_frequency: e.bonusFrequency,
                au_super_percent: e.superPercent,
                au_tax_no_taxfree_threshold: !e.claimTaxFreeThreshold,
                linked_pay_account: e.linkedAccountId,
                ...(e.proRataCasualHours !== undefined
                    ? { pro_rata_casual_hours: e.proRataCasualHours }
                    : {}),
                ...(e.proRataCasualUnit !== undefined
                    ? { pro_rata_casual_unit: e.proRataCasualUnit }
                    : {}),
                ...(e.proRataCasualPeriod !== undefined
                    ? { pro_rata_casual_period: e.proRataCasualPeriod }
                    : {}),
                ...(e.salarySacrificeAmount !== undefined
                    ? { au_salary_sacrifice_amount: e.salarySacrificeAmount }
                    : {}),
                ...(e.salarySacrificeFrequency !== undefined
                    ? {
                          au_salary_sacrifice_frequency:
                              e.salarySacrificeFrequency,
                      }
                    : {}),
                ...(e.voluntarySuperAmount !== undefined
                    ? { au_voluntary_super_amount: e.voluntarySuperAmount }
                    : {}),
            };

            return requireRow(
                c.action === "employment.create"
                    ? await sql<
                          { id: string }[]
                      >`insert into stash.employment ${sql({ ...fields, user })} returning id`
                    : await sql<
                          { id: string }[]
                      >`update stash.employment set ${sql(fields)},modified_at=now() where id=${c.id} and "user"=${user} and deleted_at is null returning id`,
                "Employment is unavailable",
            ).id;
        }
        case "rental.create":
        case "rental.update": {
            const r = c.rental;
            if (c.action === "rental.update") {
                const previous = requireRow(
                    await sql<(SqlRow<"rental_income"> & { today: string })[]>`
                    select r.*,(current_timestamp at time zone coalesce(
                        (select config->>'timezone' from stash.notification_preference where "user"=${user}),
                        'Australia/Perth'))::date::text as today
                    from stash.rental_income r where r.id=${c.id} and r."user"=${user} and r.deleted_at is null for update`,
                    "Income record is unavailable",
                );
                // Existing accrued instalments constrain schedule changes
                assertRentalScheduleUpdate(
                    rentalDto(
                        { ...previous, amount: Number(previous.amount) },
                        "Property",
                    ),
                    r,
                    previous.today,
                );
            }
            requireRow(
                await sql`select id from stash.property where id=${r.propertyId} and "user"=${user} and deleted_at is null and currency=${r.currency}`,
                "Property is unavailable or uses another currency",
            );
            await checkBankAccount(sql, user, r.linkedAccountId, r.currency);
            const fields = {
                name: r.name,
                property_id: r.propertyId,
                amount: r.amount,
                currency: r.currency,
                frequency: r.frequency,
                start_date: r.startDate,
                end_date: r.endDate,
                next_due: r.nextDue,
                ...(r.paymentStartDate === undefined
                    ? {}
                    : { payment_start_date: r.paymentStartDate }),
                linked_account: r.linkedAccountId,
                ...(r.paymentProvider === undefined
                    ? {}
                    : { payment_provider: r.paymentProvider }),
            };

            return requireRow(
                c.action === "rental.create"
                    ? await sql<
                          { id: string }[]
                      >`insert into stash.rental_income ${sql({ ...fields, user })} returning id`
                    : await sql<
                          { id: string }[]
                      >`update stash.rental_income set ${sql(fields)} where id=${c.id} and "user"=${user} and deleted_at is null returning id`,
                "Income record is unavailable",
            ).id;
        }
        case "rule.create":
        case "rule.update": {
            const r = c.rule;
            await checkRule(sql, user, r);
            if (c.action === "rule.create") {
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.income_rule where "user"=${user} and deleted_at is null`;
                if (count >= MAX_INCOME_RULES)
                    throw new DomainError(
                        "Archive an income rule before creating another",
                    );
            }
            const fields = {
                name: r.name,
                provider: r.provider,
                field: r.field,
                metadata_key: r.metadataKey,
                match: r.match,
                pattern: r.pattern,
                connection_id: r.connectionId,
                account_id: r.accountId,
                target_type: r.target.type,
                target_id: "id" in r.target ? r.target.id : null,
                enabled: r.enabled,
            };

            return requireRow(
                c.action === "rule.create"
                    ? await sql<
                          { id: string }[]
                      >`insert into stash.income_rule ${sql({ ...fields, user })} returning id`
                    : await sql<
                          { id: string }[]
                      >`update stash.income_rule set ${sql(fields)} where id=${c.id} and "user"=${user} and deleted_at is null returning id`,
                "Income record is unavailable",
            ).id;
        }
        case "employment.archive":
        case "rental.archive":
        case "rule.archive": {
            const table = {
                "employment.archive": "stash.employment",
                "rental.archive": "stash.rental_income",
                "rule.archive": "stash.income_rule",
            }[c.action];

            return requireRow(
                await sql<
                    { id: string }[]
                >`update ${sql(table)} set deleted_at=now() where id=${c.id} and "user"=${user} and deleted_at is null returning id`,
                "Income record is unavailable",
            ).id;
        }
        case "receipt.assign":
        case "receipt.clear": {
            // A stale receipt link follows the surviving bank transaction
            const s =
                c.source.provider === "bank"
                    ? {
                          ...c.source,
                          ...requireRow(
                              await resolveBankTransactionIdentities(
                                  sql,
                                  user,
                                  [c.source],
                              ),
                          ),
                      }
                    : c.source;
            const account = s.provider === "bank" ? s.accountId : "";
            const receipt = await checkReceipt(sql, user, s);
            if (c.action === "receipt.clear")
                await sql`delete from stash.income_assignment where "user"=${user} and provider=${s.provider} and connection_id=${s.connectionId} and account_id=${account} and transaction_id=${s.transactionId}`;
            else {
                await checkTarget(sql, user, c.target, {
                    provider: s.provider,
                    account,
                    currency: receipt.currency,
                });
                await sql`insert into stash.income_assignment ${sql({ user, provider: s.provider, connection_id: s.connectionId, account_id: account, transaction_id: s.transactionId, target_type: c.target.type, target_id: "id" in c.target ? c.target.id : null })} on conflict("user",provider,connection_id,account_id,transaction_id) do update set target_type=excluded.target_type,target_id=excluded.target_id,updated_at=now()`;
            }

            return s.transactionId;
        }
        case "preference.weekStart":
            await sql`insert into stash.user_preferences("user",start_of_week) values(${user},${c.startOfWeek}) on conflict("user") do update set start_of_week=excluded.start_of_week,modified_at=now()`;

            return user;
    }
};
