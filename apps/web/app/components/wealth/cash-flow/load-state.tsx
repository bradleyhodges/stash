import { LoadState } from "../shared/load-state";

export function FlowLoadState({
    error,
    retry,
}: {
    error: Error | null;
    retry: () => void;
}) {
    if (error) return <LoadState error={error} retry={retry} />;
    return (
        <div
            role="status"
            aria-label="Loading cash flow"
            className="min-h-[440px] space-y-6"
        >
            <div
                aria-hidden="true"
                className="grid grid-cols-3 gap-6 border-kumo-line border-b pb-6"
            >
                {[1, 2, 3].map((key) => (
                    <div key={key} className="space-y-3">
                        <div className="h-3 w-16 rounded bg-kumo-tint" />
                        <div className="h-7 w-24 max-w-full rounded bg-kumo-tint" />
                    </div>
                ))}
            </div>
            <div className="flex h-64 items-center justify-center rounded-xl bg-kumo-tint/30 text-kumo-subtle text-sm">
                Loading cash flow…
            </div>
        </div>
    );
}
