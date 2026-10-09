/** Match the summary strip and record panel while announcing one loading state. */
export function WorkspaceSkeleton() {
    return (
        <div
            role="status"
            aria-label="Loading financial information"
            className="space-y-6"
        >
            <div
                aria-hidden="true"
                className="grid grid-cols-2 overflow-hidden rounded-lg border border-kumo-line bg-background lg:grid-cols-3"
            >
                {[0, 1, 2].map((item) => (
                    <div
                        key={item}
                        className="space-y-3 border-kumo-line p-4 last:col-span-2 last:border-t even:border-l lg:p-5 lg:last:col-span-1 lg:last:border-t-0 lg:last:border-l"
                    >
                        <div className="h-3 w-24 rounded bg-kumo-tint motion-safe:animate-pulse" />
                        <div className="h-7 w-32 max-w-full rounded bg-kumo-tint motion-safe:animate-pulse" />
                        <div className="h-3 w-36 max-w-full rounded bg-kumo-tint motion-safe:animate-pulse" />
                    </div>
                ))}
            </div>
            <div
                aria-hidden="true"
                className="overflow-hidden rounded-lg border border-kumo-line"
            >
                <div className="border-kumo-line border-b bg-kumo-tint/40 px-4 py-4 sm:px-5">
                    <div className="h-4 w-40 rounded bg-kumo-tint motion-safe:animate-pulse" />
                </div>
                <div className="divide-y divide-kumo-line px-4 sm:px-5">
                    {[0, 1, 2, 3].map((item) => (
                        <div
                            key={item}
                            className="flex items-center justify-between gap-6 py-5"
                        >
                            <div className="min-w-0 flex-1 space-y-2">
                                <div className="h-4 w-40 max-w-full rounded bg-kumo-tint motion-safe:animate-pulse" />
                                <div className="h-3 w-24 rounded bg-kumo-tint motion-safe:animate-pulse" />
                            </div>
                            <div className="h-4 w-20 rounded bg-kumo-tint motion-safe:animate-pulse" />
                        </div>
                    ))}
                </div>
            </div>
            <span className="sr-only">Loading your financial information…</span>
        </div>
    );
}
