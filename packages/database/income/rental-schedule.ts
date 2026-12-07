import type { RentalInput } from "@repo/shared/income/types";
import { DomainError } from "../query";
import { rentalDueDates } from "./rental-payments";

/**
 * Protects tracked instalments that were already due under the old agreement.
 *
 * @param current - The agreement before editing.
 * @param next - The proposed agreement terms.
 * @param today - The last day considered accrued, inclusive.
 *
 * @throws {DomainError} If the edit rewrites accrued terms or removes a past due date.
 */
export const assertRentalScheduleUpdate = (
    current: RentalInput,
    next: RentalInput,
    today: string,
): void => {
    if (!current.paymentProvider || current.nextDue > today) return;

    const scheduleChanged =
        current.amount !== next.amount ||
        current.currency !== next.currency ||
        current.frequency !== next.frequency ||
        current.nextDue !== next.nextDue ||
        current.startDate !== next.startDate;

    // The agreement can end once it includes every already accrued instalment
    const latestDue = rentalDueDates(current, today).at(-1);
    if (
        scheduleChanged ||
        (next.endDate && latestDue && next.endDate < latestDue)
    )
        throw new DomainError(
            "Tracked rent terms cannot change past due cycles. End this agreement after its last accrued due date and create a new agreement for changed terms. Existing arrears remain tracked.",
        );
};
