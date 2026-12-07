import type { ReactElement } from "react";
import type { IncomeReceipts } from "@/lib/income/types";
import { money } from "@/lib/wealth/format";
import { Metrics } from "../../wealth/shared/metrics";

/** Displays receipt totals using the currency and counts returned by the selected provider. */
export const ReceiptTotals = ({
    totals,
}: {
    totals: IncomeReceipts["totals"];
}): ReactElement => {
    return (
        <>
            {totals.map((total) => (
                <div key={total.currency} className="space-y-3">
                    <Metrics
                        items={[
                            {
                                label: `Receipts · ${total.currency}`,
                                value: total.unavailable
                                    ? "Incomplete"
                                    : money(total.received, total.currency),
                            },
                            {
                                label: "Refunds & reversals",
                                value: total.unavailable
                                    ? "Incomplete"
                                    : money(total.refunds, total.currency),
                            },
                            {
                                label: "Fees",
                                value: total.unavailable
                                    ? "Incomplete"
                                    : money(total.fees, total.currency),
                            },
                            {
                                label: "Net receipts",
                                value: total.unavailable
                                    ? "Incomplete"
                                    : money(total.net, total.currency),
                                help: "The provider's net amount after fees, refunds and reversals. Transfers and ignored payments are excluded. This is a receipt total, not taxable income or profit.",
                            },
                        ]}
                    />

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-kumo-subtle">
                        <span>
                            {total.count} payments included in these totals
                        </span>

                        <span>{total.unassigned} unassigned</span>

                        <span>{total.ambiguous} need review</span>

                        {total.unavailable > 0 && (
                            <span>{total.unavailable} unavailable amounts</span>
                        )}
                    </div>
                </div>
            ))}
        </>
    );
};
