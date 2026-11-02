import type { ReactNode } from "react";

import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import {
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../shared/section";

export function CashFlowHeader({
    title,
    description,
    actions,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
}) {
    return (
        <SectionHeader>
            <div>
                <div className="flex items-center gap-0.5">
                    <SectionTitle>{title}</SectionTitle>
                    <HelpCallout>
                        <HelpCalloutTrigger
                            aria-label={`About ${title.toLowerCase()}`}
                        />
                        <HelpCalloutContent>
                            <HelpCalloutHeader>
                                <HelpCalloutTitle>{title}</HelpCalloutTitle>
                                <HelpCalloutClose />
                            </HelpCalloutHeader>
                            <HelpCalloutDescription>
                                Posted bank transactions in your reporting
                                currency and selected period, using Perth
                                calendar dates. Transfers and receipts marked
                                Ignore are excluded. Stripe receipts are shown
                                in Income separately, so they are not counted
                                again alongside bank payouts. Other credits can
                                include refunds, borrowing and unmatched income.
                                A surplus is money in less money out, not an
                                investment return or a measured change in your
                                balances.
                            </HelpCalloutDescription>
                        </HelpCalloutContent>
                    </HelpCallout>
                </div>
                {description && (
                    <SectionDescription>{description}</SectionDescription>
                )}
            </div>
            {actions}
        </SectionHeader>
    );
}
