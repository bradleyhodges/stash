import type { CashFlow } from "@repo/database/transactions/cash-flow";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";

type SpentOnViewAllProps = {
    categories: CashFlow["categories"];
    currency: string;
};

export const SpentOnViewAll = ({
    categories,
    currency,
}: SpentOnViewAllProps): JSX.Element => {
    return (
        <Collapsible className="mt-4 text-sm">
            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left text-kumo-subtle focus-visible:outline-2 focus-visible:outline-primary">
                View all {categories.length} categories
            </CollapsibleTrigger>

            <CollapsibleContent keepMounted>
                <div className="pt-4">
                    <FlowList
                        title="Spending by category"
                        rows={categories}
                        currency={currency}
                    />
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
};

const FlowList = ({
    title,
    rows,
    currency,
}: {
    title: string;
    currency: string;
    rows: { name: string; amount: number }[];
}): JSX.Element => (
    <div>
        <h3 className="mb-3 text-sm font-medium">{title}</h3>

        <dl className="space-y-3">
            {rows.map((row) => (
                <div
                    key={row.name}
                    className="flex items-start justify-between gap-4 text-sm"
                >
                    <dt className="min-w-0 text-kumo-subtle">{row.name}</dt>

                    <dd className="shrink-0 font-flex font-medium">
                        {money(row.amount, currency)}
                    </dd>
                </div>
            ))}
        </dl>
    </div>
);
