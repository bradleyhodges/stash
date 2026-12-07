"use client";

import { useState } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import type { OverviewPeriods } from "@/lib/wealth/overview";
import { type DateRange, overviewPeriods } from "@/lib/wealth/overview";

/**
 * Loads this month, last month and the typical-month baseline in parallel.
 *
 * The periods are resolved once per mount, so query keys stay stable while the
 * page is open. Each query fails independently, letting the dashboard show
 * whatever is available.
 *
 * @returns The periods and their three cash-flow queries.
 */
export const useOverviewFlows = (): OverviewFlows => {
    const [periods] = useState(() => overviewPeriods());
    const current = useCashFlow(filters(periods.current));
    const previous = useCashFlow(filters(periods.previous));
    const baseline = useCashFlow(filters(periods.baseline));

    return { periods, current, previous, baseline };
};

/**
 * Builds unfiltered cash-flow filters for a date range.
 *
 * The cash-flow schema is strict, so only the recognised keys are passed; an
 * extra key such as a month count would disable the request.
 *
 * @param range - The inclusive date range.
 * @returns Filters covering every account and description.
 */
const filters = (range: DateRange) => ({
    from: range.from,
    to: range.to,
    account: "",
    search: "",
});

type OverviewFlows = {
    periods: OverviewPeriods;
    current: ReturnType<typeof useCashFlow>;
    previous: ReturnType<typeof useCashFlow>;
    baseline: ReturnType<typeof useCashFlow>;
};
