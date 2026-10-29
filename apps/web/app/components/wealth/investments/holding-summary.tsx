import type { Holding } from "@/lib/wealth/types";

export function HoldingSummary({ holding }: { holding: Holding }) {
    return (
        <div className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-4 py-3">
            <p className="text-sm font-semibold">
                {holding.symbol}{" "}
                <span className="ml-1 font-normal text-kumo-subtle">
                    {holding.currency}
                </span>
            </p>
            <p className="mt-1 text-sm wrap-break-word text-kumo-subtle">
                {holding.name}
            </p>
            <p className="mt-2 text-xs text-kumo-subtle tabular-nums">
                {holding.units.toLocaleString("en-AU", {
                    maximumFractionDigits: 8,
                })}{" "}
                units held
            </p>
        </div>
    );
}
