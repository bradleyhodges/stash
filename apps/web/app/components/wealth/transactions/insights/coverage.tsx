import type { CashFlow } from "@repo/database/transactions/cash-flow";
import { IconInfoCircle } from "@tabler/icons-react";
import { money } from "@/lib/wealth/format";
import { TextLink } from "../../shared/text-link";

export const FlowCoverage = ({ flow }: { flow: CashFlow }) => {
    const other = flow.sources.find(
        (source) => source.name === "Other credits",
    );

    if (!other) return null;

    return (
        <div className="rounded-xl border border-blue-500/30 px-4 py-3 font-medium text-gray-700 shadow-md shadow-blue-950/4 dark:text-gray-300">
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
        </div>
    );
};
