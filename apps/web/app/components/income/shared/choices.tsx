"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import type { useIncomeChoices } from "@/lib/income/client";

/** Keeps long reference lists reachable without changing the table being edited. */
export const MoreIncomeChoices = ({
    choices,
}: {
    choices: ReturnType<typeof useIncomeChoices>;
}): ReactElement | null => {
    if (!choices.hasMore && !choices.error) return null;

    return (
        <div className="space-y-2 text-sm text-kumo-subtle">
            <p>Need another employer, income source, property or account?</p>

            <Button
                type="button"
                variant="secondary"
                loading={choices.pending}
                onClick={choices.load}
            >
                Load more choices
            </Button>

            {choices.error && (
                <p role="alert">Unable to load more choices. Try again.</p>
            )}
        </div>
    );
};
