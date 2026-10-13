import "server-only";
import { saveBillRuleInTransaction } from "../budget-matching/write";
import { DomainError } from "../query";
import type { Transaction } from "../transaction";
import {
    availableBudgetCategories,
    requireBudgetCategories,
} from "./category-validation";
import type { BudgetPlanCommand } from "./schemas";

type Source = {
    key: string;
    currency: string;
    direction: string;
    kind: string;
};
/** Owner locking is held by the command dispatcher; bulk validation keeps large drafts bounded. */
export async function saveEditorItems(
    sql: Transaction,
    user: string,
    command: Extract<BudgetPlanCommand, { action: "items.save" }>,
) {
    const [state] = await sql<
        { revision: string }[]
    >`select revision from public.budget_editor_state where "user"=${user}`;
    if ((state?.revision ?? "initial") !== command.expectedRevision)
        throw new DomainError(
            "Your budget changed while you were editing. Reload it before saving.",
            409,
        );
    const deletedIds = command.deletedBudgetIds ?? [];
    if (deletedIds.length) {
        const archived = await sql<{ id: string }[]>`
            update public.budget set deleted_at=now()
            where "user"=${user} and deleted_at is null and id in ${sql(deletedIds)}
            returning id`;
        if (archived.length !== deletedIds.length)
            throw new DomainError(
                "A budget selected for deletion is no longer available",
            );
        const deletedKeys = deletedIds.map((id) => `budget:${id}`);
        await sql`delete from public.budget_assignment where "user"=${user} and source_key in ${sql(deletedKeys)}`;
        await sql`update public.budget_assignment set funding_source_key=null,updated_at=now() where "user"=${user} and funding_source_key in ${sql(deletedKeys)}`;
    }
    const manuals = command.items.flatMap((item) =>
        item.budget ? [item.budget] : [],
    );
    if (manuals.length) {
        const existing = await sql<
            { id: string; user: string; deleted_at: string | null }[]
        >`select id,"user",deleted_at from public.budget where id in ${sql(manuals.map((b) => b.id))}`;
        if (existing.some((b) => b.user !== user || b.deleted_at))
            throw new DomainError("This budget is no longer available");
        const saved =
            await sql`insert into public.budget ${sql(manuals.map((b) => ({ id: b.id, user, name: b.name, direction: b.direction, amount: b.amount, currency: b.currency, frequency: b.frequency, next_due: b.nextDue })))} on conflict(id) do update set name=excluded.name,direction=excluded.direction,amount=excluded.amount,currency=excluded.currency,frequency=excluded.frequency,next_due=excluded.next_due where budget."user"=${user} and budget.deleted_at is null returning id`;
        if (saved.length !== manuals.length)
            throw new DomainError("This budget is no longer available");
    }
    const keys = [
        ...new Set([
            ...command.itemOrder,
            ...command.items.flatMap((i) => [
                i.sourceKey,
                ...(i.fundingSourceKey ? [i.fundingSourceKey] : []),
            ]),
        ]),
    ];
    const sources = keys.length
        ? await sql<Source[]>`
        select 'budget:'||id as key,upper(currency) as currency,direction,'budget' as kind from public.budget where "user"=${user} and deleted_at is null and 'budget:'||id in ${sql(keys)}
        union all select 'employment:'||id,upper(pay_currency),'income','employment' from public.employment where "user"=${user} and deleted_at is null and 'employment:'||id in ${sql(keys)}
        union all select 'rental:'||r.id,upper(r.currency),'income','rental' from public.rental_income r join public.property p on p.id=r.property_id and p."user"=${user} and p.deleted_at is null where r."user"=${user} and r.deleted_at is null and 'rental:'||r.id in ${sql(keys)}
        union all select 'liability:'||id,upper(currency),'expense','liability' from public.liability where "user"=${user} and deleted_at is null and 'liability:'||id in ${sql(keys)}`
        : [];
    const byKey = new Map(sources.map((s) => [s.key, s]));
    if (keys.some((key) => !byKey.has(key)))
        throw new DomainError(
            "A source is no longer available. Reload your budget.",
        );
    await requireBudgetCategories(sql, user, [
        ...command.items.map((item) => item.category),
    ]);
    const accountIds = [
        ...new Set(
            command.items.flatMap((i) => (i.accountId ? [i.accountId] : [])),
        ),
    ];
    const accounts = accountIds.length
        ? await sql<
              { id: string; currency: string }[]
          >`select a.id,upper(coalesce(b.currency,a.currency,'UNKNOWN')) as currency from public.redbark_account a join public.user_redbark u on u.id=a.user_redbark_id and u."user"=${user} left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null where a."user"=${user} and a.deleted_at is null and a.id in ${sql(accountIds)}`
        : [];
    const byAccount = new Map(accounts.map((a) => [a.id, a.currency]));
    for (const item of command.items) {
        const original = byKey.get(item.sourceKey);
        if (!original)
            throw new DomainError("This source is no longer available");
        if (
            (original.kind === "employment" || original.kind === "rental") &&
            item.accountId
        )
            throw new DomainError("Set the receiving account in Income");
        if (
            item.accountId &&
            byAccount.get(item.accountId) !== original.currency
        )
            throw new DomainError(
                "Choose an available account in the same currency",
            );
        if (item.fundingSourceKey) {
            const funding = byKey.get(item.fundingSourceKey);
            if (
                original.direction !== "expense" ||
                funding?.direction !== "income" ||
                funding.currency !== original.currency
            )
                throw new DomainError(
                    "Choose income in the same currency to fund this expense",
                );
        }
    }
    if (command.items.length) {
        const saved = await sql<
            { source_key: string; extra_monthly_payment: number }[]
        >`
            select source_key,extra_monthly_payment from public.budget_assignment
            where "user"=${user} and source_key in ${sql(command.items.map((item) => item.sourceKey))}`;
        const extras = new Map(
            saved.map((row) => [row.source_key, row.extra_monthly_payment]),
        );
        // Older clients do not send a top-up; preserve it when they edit routing or priority.
        await sql`insert into public.budget_assignment ${sql(command.items.map((i) => ({ user, source_key: i.sourceKey, category: i.category, merchant: i.merchant, account_id: i.accountId, funding_source_key: i.fundingSourceKey, priority: i.priority, extra_monthly_payment: i.extraMonthlyPayment ?? extras.get(i.sourceKey) ?? 0 })))} on conflict("user",source_key) do update set category=excluded.category,merchant=excluded.merchant,account_id=excluded.account_id,funding_source_key=excluded.funding_source_key,priority=excluded.priority,extra_monthly_payment=excluded.extra_monthly_payment,updated_at=now()`;
    }
    for (const rule of command.matchingRules ?? [])
        await saveBillRuleInTransaction(sql, user, rule);
    const available = await availableBudgetCategories(
        sql,
        user,
        command.categoryOrder,
    );
    const categoryOrder = command.categoryOrder.filter((name) =>
        available.has(name),
    );
    await sql`insert into public.budget_editor_state("user",category_order,item_order,revision) values(${user},${categoryOrder},${command.itemOrder},gen_random_uuid()::text) on conflict("user") do update set category_order=excluded.category_order,item_order=excluded.item_order,revision=excluded.revision,updated_at=now()`;
    if (command.visibleColumns)
        await sql`update public.budget_editor_state set visible_columns=${command.visibleColumns} where "user"=${user}`;
    return user;
}
