import "server-only";

import type { PlanSource } from "@repo/shared/budget/types";
import type { Transaction } from "../transaction";
import { SOURCE_PRESETS } from "./categories";

/** Caller verifies the active source belongs to the locked owner. Omitted values preserve existing choices. */
export const saveCalendarPreferences = async (
    sql: Transaction,
    user: string,
    sourceKey: string,
    source: PlanSource,
    preferences: {
        showInBillsCalendar?: boolean;
        notifyUpcomingPayments?: boolean;
    },
): Promise<void> => {
    // Resolve the same preset as the budget reader, including renamed and removed defaults
    const preset = SOURCE_PRESETS[source];
    const [choice] = preset
        ? await sql<
              { name: string }[]
          >`select name from stash.category where "user"=${user} and preset=${preset}`
        : [];

    await sql`insert into stash.budget_assignment ${sql({ user, source_key: sourceKey, category: choice?.name ?? "Uncategorised", show_in_bills_calendar: preferences.showInBillsCalendar ?? true, notify_upcoming_payments: preferences.notifyUpcomingPayments ?? false })}
        on conflict("user",source_key) do update set
        show_in_bills_calendar=coalesce(${preferences.showInBillsCalendar ?? null},budget_assignment.show_in_bills_calendar),
        notify_upcoming_payments=coalesce(${preferences.notifyUpcomingPayments ?? null},budget_assignment.notify_upcoming_payments),updated_at=now()`;
};
