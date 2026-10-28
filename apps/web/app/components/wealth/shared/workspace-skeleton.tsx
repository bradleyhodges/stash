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
                className="border-kumo-line bg-background grid grid-cols-2 overflow-hidden rounded-lg border lg:grid-cols-3"
            >
                {[0, 1, 2].map((item) => (
                    <div
                        key={item}
                        className="border-kumo-line space-y-3 p-4 last:col-span-2 last:border-t even:border-l lg:p-5 lg:last:col-span-1 lg:last:border-t-0 lg:last:border-l"
                    >
                        <div className="bg-kumo-tint h-3 w-24 rounded motion-safe:animate-pulse" />
                        <div className="bg-kumo-tint h-7 w-32 max-w-full rounded motion-safe:animate-pulse" />
                        <div className="bg-kumo-tint h-3 w-36 max-w-full rounded motion-safe:animate-pulse" />
                    </div>
                ))}
            </div>
            <div
                aria-hidden="true"
                className="border-kumo-line overflow-hidden rounded-lg border"
            >
                <div className="border-kumo-line bg-kumo-tint/40 border-b px-4 py-4 sm:px-5">
                    <div className="bg-kumo-tint h-4 w-40 rounded motion-safe:animate-pulse" />
                </div>
                <div className="divide-kumo-line divide-y px-4 sm:px-5">
                    {[0, 1, 2, 3].map((item) => (
                        <div
                            key={item}
                            className="flex items-center justify-between gap-6 py-5"
                        >
                            <div className="min-w-0 flex-1 space-y-2">
                                <div className="bg-kumo-tint h-4 w-40 max-w-full rounded motion-safe:animate-pulse" />
                                <div className="bg-kumo-tint h-3 w-24 rounded motion-safe:animate-pulse" />
                            </div>
                            <div className="bg-kumo-tint h-4 w-20 rounded motion-safe:animate-pulse" />
                        </div>
                    ))}
                </div>
            </div>
            <span className="sr-only">Loading your financial information…</span>
        </div>
    );
}
