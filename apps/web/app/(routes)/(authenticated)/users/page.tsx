import { getSession } from "@repo/auth";
import { IconPasswordUser } from "@tabler/icons-react";
import type { Metadata } from "next";
import { PageHeading } from "@/app/components/page-heading";

export const metadata: Metadata = {
    title: "Users",
    description: "",
};

const Page = async () => {
    const session = await getSession();

    return (
        <div className="content space-y-6 px-6 py-8 lg:px-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                    <PageHeading title="Users" icon={IconPasswordUser} />
                    <h1>Hello, {session?.user?.name ?? "Guest"}</h1>
                    <p className="mt-2 max-w-2xl text-kumo-subtle text-sm leading-6">
                        test
                    </p>
                </div>
            </div>
        </div>
    );
};

export default Page;
