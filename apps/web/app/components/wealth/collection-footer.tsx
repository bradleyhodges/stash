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
            <p className="text-kumo-subtle text-xs">
                {total} {total === 1 ? "record" : "records"}
            </p>
        );
    return (
        <div className="flex items-center justify-between gap-4 text-sm">
            <p className="text-kumo-subtle">
                Page {page} · {total} records
            </p>
            <div className="flex gap-2">
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => onPage(page - 1)}
                >
                    Previous
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={!hasMore}
                    onClick={() => onPage(page + 1)}
                >
                    Next
                </Button>
            </div>
        </div>
    );
}
