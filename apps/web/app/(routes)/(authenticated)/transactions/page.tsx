import { getSession } from "@repo/auth";
import { IconCreditCardHand } from "@tabler/icons-react";
import type { Metadata } from "next";
import { PageHeading } from "@/app/components/page-heading";
import { useRedbark } from "@/lib/redbark";
import { ThirtyDayTrend } from "./(components)/30d-trend";
import { TransactionList } from "./(components)/transaction-list";

export const metadata: Metadata = {
    title: "Transactions",
    description: "",
};

const Page = async () => {
    const _session = await getSession();

    return (
        <div className="content px-6 py-8 lg:px-8">
            <div className="pt-10 pb-8">
                <PageHeading title="Transactions" icon={IconCreditCardHand} />
                <p className="mt-2 text-kumo-subtle text-lg leading-6">
                    New employees joining Credit Corp Group are automatically
                    provisioned in all of the systems and services they need to
                    access for their role.
                </p>
            </div>

            <div className="grid grid-cols-2 gap-6 lg:grid-cols-8">
                <ThirtyDayTrend className="col-span-1 lg:col-span-2" />
            </div>

            <div className="space-y-12">
                <TransactionList />
            </div>
        </div>
    );
};

export default Page;
