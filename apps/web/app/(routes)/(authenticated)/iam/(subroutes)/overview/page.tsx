import { getSession } from "@repo/auth";
import { UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import { PageHeading } from "@/app/components/page-heading";

export const metadata: Metadata = {
    title: "IAM Overview",
    description: "",
};

const Page = async () => {
    const _session = await getSession();

    return (
        <div className="content px-6 py-8 lg:px-8">
            <PageHeading title="IAM Overview" icon={UsersIcon} />
        </div>
    );
};

export default Page;
