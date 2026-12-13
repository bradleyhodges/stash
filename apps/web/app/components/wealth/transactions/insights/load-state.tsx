import type { JSX } from "react";
import { LoadState } from "../../shared/load-state";

export const FlowLoadState = ({
    error,
    retry,
}: {
    error: Error | null;
    retry: () => void;
}): JSX.Element => {
    if (error) return <LoadState error={error} retry={retry} />;

    return (
        <div
            role="status"
            aria-label="Loading cash flow"
            className="min-h-110 space-y-6"
        >
            <div
                aria-hidden="true"
                className="grid grid-cols-3 gap-6 border-b border-kumo-line pb-6"
            >
                {[1, 2, 3].map((key) => (
                    <div key={key} className="space-y-3">
                        <div className="h-3 w-16 rounded bg-kumo-tint" />

                        <div className="h-7 w-24 max-w-full rounded bg-kumo-tint" />
                    </div>
                ))}
            </div>

            <div className="flex h-64 items-center justify-center rounded-xl bg-kumo-tint/30 text-sm text-kumo-subtle">
                Loading cash flow…
            </div>
        </div>
    );
};
