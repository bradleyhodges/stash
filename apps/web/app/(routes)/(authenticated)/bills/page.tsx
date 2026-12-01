import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { BillsController } from "@/app/components/wealth/bills/controller";
import { BudgetDialog } from "@/app/components/wealth/budget/dialog";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "@/app/components/wealth/shared/help-callout";
import { SectionTitle } from "@/app/components/wealth/shared/section";
import { Workspace } from "@/app/components/wealth/shared/workspace";

export const metadata: Metadata = createPrivateMetadata({
    title: "Bills",
});

export default function Page() {
    return (
        <Workspace refined title="Bills calendar" actions={<BudgetDialog />}>
            <BillsController
                suggestionsHeading={
                    <div className="flex items-center gap-1.5">
                        <SectionTitle>Suggested regular payments</SectionTitle>
                        <HelpCallout>
                            <HelpCalloutTrigger aria-label="About Suggested regular payments" />
                            <HelpCalloutContent>
                                <HelpCalloutHeader>
                                    <HelpCalloutTitle>
                                        Suggested regular payments
                                    </HelpCalloutTitle>
                                    <HelpCalloutClose />
                                </HelpCalloutHeader>
                                <HelpCalloutDescription>
                                    Review the pattern before adding it. No
                                    money is moved and no bill is paid
                                    automatically.
                                </HelpCalloutDescription>
                            </HelpCalloutContent>
                        </HelpCallout>
                    </div>
                }
            />
        </Workspace>
    );
}
