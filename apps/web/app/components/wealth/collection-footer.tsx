"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";

export function CollectionFooter({
    page,
    total,
    hasMore,
    onPage,
}: {
    page: number;
    total: number;
    hasMore: boolean;
    onPage: (page: number) => void;
}) {
    if (page === 1 && !hasMore)
        return (
            <p className="text-kumo-subtle text-xs tabular-nums">
                {total} {total === 1 ? "record" : "records"}
            </p>
        );
    return (
        <nav
            aria-label="Pagination"
            className="flex flex-wrap items-center justify-between gap-3 text-sm"
        >
            <p
                aria-live="polite"
                aria-atomic="true"
                className="text-kumo-subtle tabular-nums"
            >
                Page {page} · {total} records
            </p>
            <div className="flex gap-2">
                <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-10 min-w-20 justify-center motion-safe:transition-transform motion-safe:enabled:active:scale-[0.96]"
                    disabled={page <= 1}
                    onClick={() => onPage(page - 1)}
                >
                    Previous
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-10 min-w-20 justify-center motion-safe:transition-transform motion-safe:enabled:active:scale-[0.96]"
                    disabled={!hasMore}
                    onClick={() => onPage(page + 1)}
                >
                    Next
                </Button>
            </div>
        </nav>
    );
}
