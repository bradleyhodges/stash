import type { CashFlow } from "@repo/database/transactions/cash-flow";
import { IconInfoCircle } from "@tabler/icons-react";
import type { ReactElement } from "react";
import { money } from "@/lib/wealth/format";
import { TextLink } from "../../shared/text-link";

/** Explain exclusions even when there are no included transactions to summarise. */
export const FlowCoverage = ({
    flow,
}: {
    flow: CashFlow;
}): ReactElement | null => {
    const exclusions = flow.count ? "" : flowExclusions(flow.coverage);
    const other = flow.sources.find(
        (source) => source.name === "Other credits",
    );

    if (!other && !exclusions) return null;

    return (
        <div className="rounded-xl border border-blue-500/30 px-4 py-3 font-medium text-gray-700 shadow-md shadow-blue-950/4 dark:text-gray-300">
            {exclusions && <p className="text-sm">{exclusions}</p>}

            {other && (
                <p className="text-sm">
                    <IconInfoCircle
                        aria-hidden="true"
                        className="me-3 -mt-0.5 inline-flex text-blue-600"
                        size={16}
                    />
                    {other.count} other credits (
                    {money(other.amount, flow.currency)}) are not attributed to
                    employment or rent.{" "}
                    <TextLink
                        href="/income"
                        className="font-medium text-primary dark:text-primary-300"
                    >
                        Review income matching
                    </TextLink>
                </p>
            )}
        </div>
    );
};

/** Use the same counts, currency codes and wording for empty and populated reports. */
export const flowExclusions = (coverage: CashFlow["coverage"]): string => {
    const {
        transfers,
        ignored,
        unavailable,
        excludedCurrencyCount,
        excludedCurrencies,
    } = coverage;
    const details = [
        transfers &&
            `${transfers} ${transfers === 1 ? "transfer" : "transfers"}`,
        ignored &&
            `${ignored} ignored ${ignored === 1 ? "receipt" : "receipts"}`,
        unavailable &&
            `${unavailable} unavailable ${unavailable === 1 ? "amount" : "amounts"}`,
        excludedCurrencyCount &&
            `${excludedCurrencyCount} ${excludedCurrencyCount === 1 ? "transaction" : "transactions"} in ${excludedCurrencies.join(", ")}`,
    ].filter((entry): entry is string => typeof entry === "string");

    if (!details.length) return "";

    return `Does not include ${new Intl.ListFormat("en-AU").format(details)}.`;
};
