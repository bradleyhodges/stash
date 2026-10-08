import { getSession } from "@repo/auth";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { routes } from "@/app/conf/routes";
import type { Employee } from "@/app/utils/getEmployeeFromId";
import { getEmployeeFromId } from "@/app/utils/getEmployeeFromId";
import { Header } from "./(components)/header";
import { Navigation } from "./(components)/navigation";
import { TabController } from "./(components)/tab-controller";
import { TabPanels } from "./(components)/tab-panel";
import { AccountsTab } from "./(tabs)/accounts";
import { OverviewTab } from "./(tabs)/overview";

type Props = {
    params: Promise<{ employeeId: string }>;
};

const retrieveEmployee = cache(async (employeeId: string) => {
    return await getEmployeeFromId(employeeId);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    // Await the employee id from the params
    const { employeeId } = await params;

    // Retrieve the employee from the database
    const employee = await retrieveEmployee(employeeId);

    // If the employee is not found, return a 404 error
    if (!employee || employee?.ID === undefined) {
        return notFound();
    }

    // Return the metadata object containing the dynamic title
    return {
        title: `${employee.DisplayName} - ${routes.users.name}`,
        description: "",
    };
}

const Page = async ({
    params,
}: {
    params: Promise<{ employeeId: string }>;
}) => {
    // Extract the employeeId from the params
    const { employeeId } = await params;

    // Get the current user's session
    const _session = await getSession();

    // Retrieve the employee from the database
    const employee = await retrieveEmployee(employeeId);

    // If the employee is not found, return a 404 error
    if (!employee || employee?.ID === undefined) {
        return notFound();
    }

    return (
        <div className="">
            <Header
                employeeName={employee.DisplayName}
                avatarBase64={employee.Avatar}
                employeeId={employeeId}
                employeeJobTitle={employee.JobTitle?.Description ?? ""}
            />

            <TabController>
                <Navigation />

                <TabPanels className="pb-12">
                    <OverviewTab employee={employee as unknown as Employee} />
                    <AccountsTab employee={employee as unknown as Employee} />
                </TabPanels>
            </TabController>
        </div>
    );
};

export default Page;
