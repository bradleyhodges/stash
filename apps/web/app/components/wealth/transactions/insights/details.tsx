import type { JSX } from "react";
import { money } from "@/lib/wealth/format";

export const FlowList = ({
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

                    <dd className="shrink-0 font-medium tabular-nums">
                        {money(row.amount, currency)}
                    </dd>
                </div>
            ))}
        </dl>
    </div>
);
