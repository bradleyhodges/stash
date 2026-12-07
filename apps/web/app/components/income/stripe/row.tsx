"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import type { ReactElement } from "react";
import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeState } from "@/lib/income/types";
import { EntryDialog } from "../../wealth/forms/entry-dialog";
import { Status } from "../../wealth/shared/status";

/** Shows the connection’s sync state and actions available for the current integration status. */
export const StripeConnectionRow = ({
    row,
    enabled,
    available,
}: {
    row: IncomeState["stripeConnections"][number];
    enabled: boolean;
    available: boolean;
}): ReactElement => {
    const save = useIncomeCommand();
    const status = connectionStatus(row, enabled, available);

    return (
        <div
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-4 py-4"
        >
            <div>
                <div className="text-sm font-medium">
                    {row.name}

                    {!row.livemode && (
                        <span className="ml-2 text-amber-600">Test mode</span>
                    )}
                </div>

                <div className="mt-1 text-sm text-kumo-subtle">
                    {row.lastSuccessAt ? (
                        <>
                            Last completed sync{" "}
                            <Timestamp
                                value={row.lastSuccessAt}
                                preset="dateTime"
                            />
                        </>
                    ) : (
                        "First import has not completed"
                    )}
                </div>

                <div className="mt-2">
                    <Status tone={status.tone}>{status.label}</Status>
                </div>
            </div>

            <div className="flex gap-2">
                <EntryDialog
                    title="Refresh Stripe history"
                    description="Queue a refresh from Stripe. Background imports update the local cache; you can keep using Stash while they run."
                    trigger={
                        <Button
                            variant="secondary"
                            disabled={
                                !!row.disabledAt || !enabled || row.syncing
                            }
                        >
                            Refresh
                        </Button>
                    }
                    submitLabel="Queue refresh"
                    onSubmit={() =>
                        save({
                            action: "sync",
                            connectionId: row.id,
                        })
                    }
                >
                    <p className="text-sm text-kumo-subtle">
                        Large histories import in batches. The last completed
                        sync appears here when the import finishes.
                    </p>
                </EntryDialog>

                <EntryDialog
                    title="Disconnect Stripe"
                    description="Remove the saved key and stop imports. Your cached receipts and tagging remain available."
                    trigger={
                        <Button variant="ghost" disabled={!!row.disabledAt}>
                            Disconnect
                        </Button>
                    }
                    submitLabel="Disconnect"
                    onSubmit={() =>
                        save({
                            action: "disconnect",
                            connectionId: row.id,
                        })
                    }
                >
                    <p className="text-sm">
                        You can reconnect with a restricted key later.
                    </p>
                </EntryDialog>
            </div>
        </div>
    );
};

/**
 * Resolves which connection state takes precedence in the account row.
 *
 * @param row - The connection and its last sync state.
 * @param enabled - Whether the connection is enabled for this owner.
 * @param available - Whether the instance permits Stripe connections.
 *
 * @returns The status label and tone for the row.
 */
const connectionStatus = (
    row: IncomeState["stripeConnections"][number],
    enabled: boolean,
    available: boolean,
): { label: string; tone: "neutral" | "good" | "warning" } => {
    // Show disabled and disconnected states before reporting sync history
    if (!available) return { label: "Disabled", tone: "neutral" };
    if (row.disabledAt || !enabled)
        return { label: "Disconnected", tone: "neutral" };

    if (row.lastErrorCode)
        return {
            label: "Needs attention. Retry or check the key permissions.",
            tone: "warning",
        };

    return {
        label: row.syncing ? "Import in progress" : "Connected",
        tone: "good",
    };
};
