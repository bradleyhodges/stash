import { Accordion } from "@repo/design-system/components/ui/accordion";
import type {
    PaydayPlan,
    PlanAccount,
} from "@repo/shared/budget/allocation-types";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { TextLink } from "../../../shared/text-link";
import { PaydayDestination } from "./destination";

/** Presents the per-cycle summary, remaining setup and destination totals. */
export const PaydayAllocations = ({
    payday,
    currency,
    receiving,
}: {
    payday: PaydayPlan;
    currency: string;
    receiving?: PlanAccount;
}): JSX.Element => (
    <div className="px-2">
        {!receiving && (
            <TextLink href={payday.income.href} className="block px-3">
                Set the receiving account
            </TextLink>
        )}

        {payday.issues.length > 0 && (
            <ul className="space-y-1 rounded-md bg-amber-50 p-2.5 px-3 text-xs leading-5 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {payday.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                ))}
            </ul>
        )}

        {payday.destinations.length > 0 && (
            <Accordion multiple className="gap-y-0.5">
                {payday.destinations.map((destination) => (
                    <PaydayDestination
                        key={destination.accountId ?? "unassigned"}
                        destination={destination}
                        currency={currency}
                        receivingId={receiving?.id}
                    />
                ))}
            </Accordion>
        )}

        <dl className="flex items-baseline justify-between gap-2 border-t border-kumo-line px-3 pt-3 text-sm text-kumo-subtle">
            <dt className="font-medium">Total to set aside</dt>

            <dd className="font-medium tabular-nums">
                {money(payday.required, currency)}
            </dd>
        </dl>
    </div>
);
