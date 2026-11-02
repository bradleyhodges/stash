import type { CashFlow } from "@repo/database/transactions/cash-flow";

import { money } from "@/lib/wealth/format";

export function FlowTotals({ flow }: { flow: CashFlow }) {
    return (
        <dl className="grid grid-cols-1 gap-4 border-b border-kumo-line pb-5 sm:grid-cols-3 sm:gap-6">
            {[
                {
                    label: "Money in",
                    value: flow.inflow,
                    colour: "text-emerald-700 dark:text-emerald-400",
                    detail: "Matched income + other credits",
                },
                {
                    label: "Money out",
                    value: flow.outflow,
                    colour: "text-foreground",
                    detail: "Spending · transfers excluded",
                },
                {
                    label:
                        flow.net < 0
                            ? "Cash-flow shortfall"
                            : "Cash-flow surplus",
                    value: Math.abs(flow.net),
                    colour:
                        flow.net < 0
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-primary dark:text-blue-300",
                    detail:
                        flow.net < 0
                            ? "Outgoings exceeded incoming funds"
                            : "Incoming funds less outgoings",
                },
            ].map((item) => (
                <div key={item.label}>
                    <dt className="text-sm text-kumo-subtle">{item.label}</dt>
                    <dd
                        className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${item.colour}`}
                    >
                        {money(item.value, flow.currency)}
                    </dd>
                    <dd className="mt-1 text-sm text-kumo-subtle">
                        {item.detail}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
