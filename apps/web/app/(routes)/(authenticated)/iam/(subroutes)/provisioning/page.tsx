import { getSession } from "@repo/auth";
import { UserCogIcon } from "lucide-react";
import type { Metadata } from "next";
import { PageHeading } from "@/app/components/page-heading";
import { ThirtyDayTrend } from "./(components)/30d-trend";
import { ProvisioningHistoryTable } from "./(components)/provisioning-history";
import { ProvisioningQueueTable } from "./(components)/provisioning-queue";

export const metadata: Metadata = {
    title: "Workforce User Provisioning",
    description: "",
};

const Page = async () => {
    const _session = await getSession();

    return (
        <div className="content px-6 py-8 lg:px-8">
            <div className="pt-10 pb-8">
                <PageHeading
                    title="Workforce User Provisioning"
                    icon={UserCogIcon}
                />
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
                <ProvisioningQueueTable />
                <ProvisioningHistoryTable />
            </div>
        </div>
    );
};

export default Page;
