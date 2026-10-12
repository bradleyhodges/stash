export interface MonthlySpendingAssessment {
    expectedToDate: number;
    projectedTotal: number;
    onTrack: boolean;
}

/**
 * Compare month-to-date spending with the same proportion of the monthly budget.
 * The projection uses the current average daily spend, so it describes pace rather
 * than the timing of individual bills.
 */
export function assessMonthlySpending(
    monthlyBudget: number,
    spentToDate: number,
    asOf: string,
): MonthlySpendingAssessment | null {
    if (
        !Number.isFinite(monthlyBudget) ||
        monthlyBudget <= 0 ||
        !Number.isFinite(spentToDate) ||
        spentToDate < 0
    )
        return null;

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(asOf);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    )
        return null;

    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const expectedToDate = (monthlyBudget * day) / daysInMonth;
    const projectedTotal = (spentToDate * daysInMonth) / day;

    return {
        expectedToDate,
        projectedTotal,
        onTrack: spentToDate <= expectedToDate,
    };
}
