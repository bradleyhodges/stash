"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeState } from "@/lib/income/types";
import { EntryDialog, Field, fieldText } from "../wealth/form";
import { Notice, Section, Status } from "../wealth/workspace";

export function StripeSection({ state }: { state: IncomeState }) {
    const save = useIncomeCommand();
    return (
        <Section
            title="Stripe"
            description="Read-only transaction history for rental payments and other income. Rules can match a customer, description or metadata."
            actions={
                <EntryDialog
                    title={
                        state.preferences.stripeHasKey
                            ? "Update Stripe connection"
                            : "Connect Stripe"
                    }
                    description="Use a restricted key with Accounts and Balance Transaction Sources read access. Stash stores the key encrypted and never makes payments."
                    trigger={
                        <Button variant="secondary">
                            {state.preferences.stripeHasKey
                                ? "Manage key"
                                : "Connect Stripe"}
                        </Button>
                    }
                    submitLabel="Verify and connect"
                    onSubmit={(form) =>
                        save({
                            action: "connect",
                            ...(fieldText(form, "key")
                                ? { key: fieldText(form, "key") }
                                : {}),
                        })
                    }
                >
                    <Field
                        name="key"
                        label="Restricted API key"
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        required={!state.preferences.stripeHasKey}
                        maxLength={320}
                        placeholder={
                            state.preferences.stripeHasKey
                                ? "Leave blank to use the saved key"
                                : "rk_live_…"
                        }
                        hint="Keys are never shown again. Give this key read permissions only."
                    />
                    <a
                        href="https://dashboard.stripe.com/apikeys"
                        target="_blank"
                        rel="noreferrer"
                        className="text-kumo-link text-sm underline"
                    >
                        Open Stripe API keys
                    </a>
                </EntryDialog>
            }
        >
            {!state.stripeConnections.length ? (
                <Notice>
                    {state.preferences.stripeHasKey
                        ? "Your saved key is ready to verify. Use Manage key to connect and begin importing."
                        : "Connect a Stripe account to bring its payment history into Stash."}
                </Notice>
            ) : (
                <div className="divide-y divide-kumo-line">
                    {state.stripeConnections.map((row) => (
                        <div
                            key={row.id}
                            className="flex flex-wrap items-center justify-between gap-4 py-4"
                        >
                            <div>
                                <div className="font-medium text-sm">
                                    {row.name}
                                    {!row.livemode && (
                                        <span className="ml-2 text-amber-600">
                                            Test mode
                                        </span>
                                    )}
                                </div>
                                <div className="mt-1 text-kumo-subtle text-xs">
                                    {row.lastSuccessAt
                                        ? `Last completed sync ${new Date(row.lastSuccessAt).toLocaleString("en-AU")}`
                                        : "First import has not completed"}
                                </div>
                                <div className="mt-2">
                                    <Status
                                        tone={
                                            row.lastErrorCode
                                                ? "warning"
                                                : row.disabledAt
                                                  ? "neutral"
                                                  : "good"
                                        }
                                    >
                                        {row.disabledAt ||
                                        !state.preferences.stripeEnabled
                                            ? "Disconnected"
                                            : row.lastErrorCode
                                              ? "Needs attention — retry or check the key permissions"
                                              : row.syncing
                                                ? "Import in progress"
                                                : "Connected"}
                                    </Status>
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
                                                !!row.disabledAt ||
                                                !state.preferences
                                                    .stripeEnabled ||
                                                row.syncing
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
                                    <p className="text-kumo-subtle text-sm">
                                        Large histories import in batches. The
                                        last completed sync appears here when
                                        the import finishes.
                                    </p>
                                </EntryDialog>
                                <EntryDialog
                                    title="Disconnect Stripe"
                                    description="Remove the saved key and stop imports. Your cached receipts and tagging remain available."
                                    trigger={
                                        <Button
                                            variant="ghost"
                                            disabled={!!row.disabledAt}
                                        >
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
                                        You can reconnect with a restricted key
                                        later.
                                    </p>
                                </EntryDialog>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            <p className="mt-4 text-kumo-subtle text-xs leading-5">
                Stripe payouts are transfers, not additional income. Keep bank
                payout deposits marked as transfers in your bank rules. Stripe
                fees, refunds and gross receipts remain separate.
            </p>
        </Section>
    );
}
