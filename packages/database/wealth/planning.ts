import "server-only";

import type { WealthCommand } from "@repo/shared/wealth/types";
import { saveCalendarPreferences } from "../budget/calendar-preferences";
import { requireRow, type Transaction } from "../transaction";

/** Creates, updates or archives an owned budget item with its calendar preferences. */
export const writeBudget = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: `budget.${string}` }>,
): Promise<string> => {
    if (command.action === "budget.archive")
        return requireRow(
            await sql<
                { id: string }[]
            >`update stash.budget set deleted_at=now() where id=${command.id} and "user"=${user} and deleted_at is null returning id`,
        ).id;
    const b = command.budget,
        values = {
            name: b.name,
            direction: b.direction,
            amount: b.amount,
            currency: b.currency,
            frequency: b.frequency,
            next_due: b.nextDue,
            ...(b.additionalDates !== undefined
                ? { additional_dates: b.additionalDates }
                : {}),
            ...(b.excludedDates !== undefined
                ? { excluded_dates: b.excludedDates }
                : {}),
        };
    const id = requireRow(
        command.action === "budget.create"
            ? await sql<
                  { id: string }[]
              >`insert into stash.budget ${sql({ ...values, user })} returning id`
            : await sql<
                  { id: string }[]
              >`update stash.budget set ${sql(values)} where id=${command.id} and "user"=${user} and deleted_at is null returning id`,
    ).id;
    if (
        b.showInBillsCalendar !== undefined ||
        b.notifyUpcomingPayments !== undefined
    )
        await saveCalendarPreferences(sql, user, `budget:${id}`, "budget", b);

    return id;
};

/** Creates, updates or archives an owned savings goal. */
export const writeGoal = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: `goal.${string}` }>,
): Promise<string> => {
    if (command.action === "goal.archive")
        return requireRow(
            await sql<
                { id: string }[]
            >`update stash.wealth_goal set deleted_at=now() where id=${command.id} and "user"=${user} and deleted_at is null returning id`,
        ).id;
    const g = command.goal,
        values = {
            name: g.name,
            currency: g.currency,
            target_amount: g.targetAmount,
            saved_amount: g.savedAmount,
            target_date: g.targetDate,
        };

    return requireRow(
        command.action === "goal.create"
            ? await sql<
                  { id: string }[]
              >`insert into stash.wealth_goal ${sql({ ...values, user })} returning id`
            : await sql<
                  { id: string }[]
              >`update stash.wealth_goal set ${sql(values)} where id=${command.id} and "user"=${user} and deleted_at is null returning id`,
    ).id;
};

/** Saves the owner's plan assumptions for the effective reporting currency. */
export const savePlanning = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "planning.save" }>,
): Promise<string> => {
    const p = command.settings,
        values = {
            annual_income: p.annualIncome,
            annual_expenses: p.annualExpenses,
            retirement_age: p.retirementAge,
            current_age: p.currentAge,
            expected_return: p.expectedReturn,
            inflation: p.inflation,
            withdrawal_rate: p.withdrawalRate,
            include_super: p.includeSuper,
        };
    // Legacy requests retain AUD; changing the installation default cannot relabel an open form.
    const currency = p.currency ?? "AUD";
    await sql`insert into stash.wealth_planning ${sql({ ...values, user, currency })} on conflict("user",currency) do update set ${sql(values)},updated_at=now()`;

    return user;
};
