import type { RentalInput } from "@repo/shared/income/types";
import { DomainError } from "../query";
import { rentalDueDates } from "./rental-payments";

/** Historical terms cannot be rewritten by editing today's agreement amount. */
export function assertRentalScheduleUpdate(
    current: RentalInput,
    next: RentalInput,
    today: string,
) {
    if (!current.paymentProvider || current.nextDue > today) return;
    const scheduleChanged =
        current.amount !== next.amount ||
        current.currency !== next.currency ||
        current.frequency !== next.frequency ||
        current.nextDue !== next.nextDue ||
        current.startDate !== next.startDate;
    const latestDue = rentalDueDates(current, today).at(-1);
    if (
        scheduleChanged ||
        (next.endDate && latestDue && next.endDate < latestDue)
    )
        throw new DomainError(
            "Tracked rent terms cannot change past due cycles. End this agreement after its last accrued due date and create a new agreement for changed terms. Existing arrears remain tracked.",
        );
}
