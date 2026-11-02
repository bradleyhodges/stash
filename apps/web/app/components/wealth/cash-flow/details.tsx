import type { CashFlow } from "@repo/database/transactions/cash-flow";

import { money } from "@/lib/wealth/format";

export function FlowList({
    title,
    rows,
    currency,
}: {
    title: string;
    currency: string;
    rows: { name: string; amount: number }[];
}) {
    return (
        <div>
            <h3 className="mb-3 text-sm font-medium">{title}</h3>
            <dl className="space-y-3">
                {rows.map((row) => (
                    <div
                        key={row.name}
                        className="flex items-start justify-between gap-4 text-sm"
                    >
                        <dt className="min-w-0 text-kumo-subtle">{row.name}</dt>
                        <dd className="shrink-0 font-medium tabular-nums">
                            {money(row.amount, currency)}
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

export function FlowDetails({ flow }: { flow: CashFlow }) {
    return (
        <div className="grid gap-6 sm:grid-cols-2">
            <FlowList
                title="Where it came from"
                currency={flow.currency}
                rows={[
                    ...flow.sources,
                    ...(flow.net < 0
                        ? [{ name: "Cash-flow shortfall", amount: -flow.net }]
                        : []),
                ]}
            />
            <FlowList
                title="Where it went"
                currency={flow.currency}
                rows={[
                    ...flow.categories,
                    ...(flow.net > 0
                        ? [{ name: "Cash-flow surplus", amount: flow.net }]
                        : []),
                ]}
            />
        </div>
    );
}
