import type { Holding } from "@/lib/wealth/types";

export function HoldingSummary({ holding }: { holding: Holding }) {
    return (
        <div className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-4 py-3">
            <p className="font-semibold text-sm">
                {holding.symbol}{" "}
                <span className="ml-1 font-normal text-kumo-subtle">
                    {holding.currency}
                </span>
            </p>
            <p className="wrap-break-word mt-1 text-kumo-subtle text-sm">
                {holding.name}
            </p>
            <p className="mt-2 text-kumo-subtle text-xs tabular-nums">
                {holding.units.toLocaleString("en-AU", {
                    maximumFractionDigits: 8,
                })}{" "}
                units held
            </p>
        </div>
    );
}
