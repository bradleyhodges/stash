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
            className="min-h-110 space-y-6"
        >
            <div
                aria-hidden="true"
                className="border-kumo-line grid grid-cols-3 gap-6 border-b pb-6"
            >
                {[1, 2, 3].map((key) => (
                    <div key={key} className="space-y-3">
                        <div className="bg-kumo-tint h-3 w-16 rounded" />
                        <div className="bg-kumo-tint h-7 w-24 max-w-full rounded" />
                    </div>
                ))}
            </div>
            <div className="bg-kumo-tint/30 text-kumo-subtle flex h-64 items-center justify-center rounded-xl text-sm">
                Loading cash flow…
            </div>
        </div>
    );
}
