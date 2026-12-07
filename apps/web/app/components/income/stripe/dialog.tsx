"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import { useIncomeCommand } from "@/lib/income/client";
import { EntryDialog } from "../../wealth/forms/entry-dialog";
import { Field } from "../../wealth/forms/field";
import { fieldText } from "../../wealth/forms/values";

/** Collects a replacement restricted key or reuses the saved key when the connection is ready. */
export const StripeConnectionDialog = ({
    hasKey,
}: {
    hasKey: boolean;
}): ReactElement => {
    const save = useIncomeCommand();

    return (
        <EntryDialog
            url="/income/stripe/new"
            returnUrl="/income#stripe"
            title={hasKey ? "Update Stripe connection" : "Connect Stripe"}
            description="Use a restricted key with Accounts and Balance Transaction Sources read access. Stash stores the key encrypted and never makes payments."
            trigger={
                <Button variant="secondary">
                    {hasKey ? "Manage key" : "Connect Stripe"}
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
                required={!hasKey}
                maxLength={320}
                placeholder={
                    hasKey ? "Leave blank to use the saved key" : "rk_live_…"
                }
                hint="Keys are never shown again. Give this key read permissions only."
            />

            <a
                href="https://dashboard.stripe.com/apikeys"
                target="_blank"
                rel="noreferrer"
                className="text-sm text-kumo-link underline"
            >
                Open Stripe API keys
            </a>
        </EntryDialog>
    );
};
