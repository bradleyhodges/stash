import type { ReactNode } from "react";
import type { IncomeState } from "@/lib/income/types";
import { Notice } from "../../wealth/shared/notice";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { StripeConnectionDialog } from "./connection-dialog";
import { StripeConnectionRow } from "./connection-row";
export function StripeSection({
    state,
    heading,
}: {
    state: IncomeState;
    heading: ReactNode;
}) {
    return (
        <Section>
            <SectionHeader>
                {heading}
                <StripeConnectionDialog
                    hasKey={state.preferences.stripeHasKey}
                />
            </SectionHeader>
            <SectionContent>
                {!state.stripeConnections.length ? (
                    <Notice>
                        {state.preferences.stripeHasKey
                            ? "Your saved key is ready to verify. Use Manage key to connect and begin importing."
                            : "Connect a Stripe account to bring its payment history into Stash."}
                    </Notice>
                ) : (
                    <div className="divide-y divide-kumo-line">
                        {state.stripeConnections.map((row) => (
                            <StripeConnectionRow
                                key={row.id}
                                row={row}
                                enabled={state.preferences.stripeEnabled}
                            />
                        ))}
                    </div>
                )}
                <p className="mt-4 text-kumo-subtle text-sm leading-5">
                    Stripe payouts are transfers, not additional income. Keep
                    bank payout deposits marked as transfers in your bank rules.
                    Stripe fees, refunds and gross receipts remain separate.
                </p>
            </SectionContent>
        </Section>
    );
}
