import LogoBrandStripe from "@repo/design-system/branding/stripe/logo@black.svg";
import Image from "next/image";
import type { ReactElement, ReactNode } from "react";
import type { IncomeState } from "@/lib/income/types";
import { InfoPopover } from "../../wealth/shared/info-popover";
import { Notice } from "../../wealth/shared/notice";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../wealth/shared/section";
import { StripeConnectionDialog } from "./dialog";
import { StripeConnectionRow } from "./row";

/** Shows local Stripe connections and controls according to configuration and key availability. */
export const StripeSection = ({
    state,
}: {
    state: IncomeState;
    heading: ReactNode;
}): ReactElement => {
    return (
        <Section>
            <SectionHeader>
                <SectionTitle className="flex items-center gap-0">
                    <Image
                        src={LogoBrandStripe}
                        alt="Stripe"
                        className="h-8 w-auto"
                    />

                    <InfoPopover title="Stripe">
                        Read-only transaction history for rental payments and
                        other income. Rules can match a customer, description or
                        metadata.
                    </InfoPopover>
                </SectionTitle>

                {state.preferences.stripeAvailable && (
                    <StripeConnectionDialog
                        hasKey={state.preferences.stripeHasKey}
                    />
                )}
            </SectionHeader>

            <SectionContent>
                {!state.preferences.stripeAvailable && (
                    <Notice>
                        Stripe is disabled by the administrator. Your saved
                        connection and cached payments remain available.
                    </Notice>
                )}

                {!state.stripeConnections.length ? (
                    state.preferences.stripeAvailable && (
                        <Notice>
                            {state.preferences.stripeHasKey
                                ? "Your saved key is ready to verify. Use Manage key to connect and begin importing."
                                : "Connect a Stripe account to bring its payment history into Stash."}
                        </Notice>
                    )
                ) : (
                    <div className="divide-y divide-kumo-line">
                        {state.stripeConnections.map((row) => (
                            <StripeConnectionRow
                                key={row.id}
                                row={row}
                                enabled={state.preferences.stripeEnabled}
                                available={state.preferences.stripeAvailable}
                            />
                        ))}
                    </div>
                )}

                <p className="mt-4 text-sm leading-5 text-kumo-subtle">
                    Stripe payouts are transfers, not additional income. Keep
                    bank payout deposits marked as transfers in your bank rules.
                    Stripe fees, refunds and gross receipts remain separate.
                </p>
            </SectionContent>
        </Section>
    );
};
