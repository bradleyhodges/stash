"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";

export function CollectionFooter({
    page,
    total,
    hasMore,
    onPage,
    visible,
}: {
    page: number;
    total: number;
    hasMore: boolean;
    onPage: (page: number) => void;
    visible?: number;
}) {
    if (page === 1 && !hasMore)
        return (
            <p
                data-collection-footer
                className="flex items-center gap-2 p-4 pt-2! text-kumo-subtle text-xs tabular-nums sm:p-5"
            >
                {total} {total === 1 ? "record" : "records"}
                {visible !== undefined && visible !== total && (
                    <span role="status">({visible} visible)</span>
                )}
            </p>
        );

    return (
        <nav
            aria-label="Pagination"
            className="flex flex-wrap items-center justify-between gap-3 p-4 pt-0! text-sm sm:p-5"
        >
            <p
                aria-live="polite"
                aria-atomic="true"
                className="flex items-center gap-2 text-kumo-subtle tabular-nums"
            >
                Page {page} · {total} records
                {visible !== undefined && visible !== total && (
                    <span role="status">({visible} visible)</span>
                )}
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
