"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";

import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeState } from "@/lib/income/types";

import { EntryDialog } from "../../wealth/forms/entry-dialog";
import { Status } from "../../wealth/shared/status";

function connectionStatus(
    row: IncomeState["stripeConnections"][number],
    enabled: boolean,
    available: boolean,
): { label: string; tone: "neutral" | "good" | "warning" } {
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
}

export function StripeConnectionRow({
    row,
    enabled,
    available,
}: {
    row: IncomeState["stripeConnections"][number];
    enabled: boolean;
    available: boolean;
}) {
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
}
