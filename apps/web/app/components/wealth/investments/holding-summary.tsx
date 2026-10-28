import type { Holding } from "@/lib/wealth/types";

export function HoldingSummary({ holding }: { holding: Holding }) {
    return (
        <div className="border-kumo-line/50 bg-kumo-tint/30 rounded-lg border px-4 py-3">
            <p className="text-sm font-semibold">
                {holding.symbol}{" "}
                <span className="text-kumo-subtle ml-1 font-normal">
                    {holding.currency}
                </span>
            </p>
            <p className="text-kumo-subtle mt-1 text-sm wrap-break-word">
                {holding.name}
            </p>
            <p className="text-kumo-subtle mt-2 text-xs tabular-nums">
                {holding.units.toLocaleString("en-AU", {
                    maximumFractionDigits: 8,
                })}{" "}
                units held
            </p>
        </div>
    );
}
