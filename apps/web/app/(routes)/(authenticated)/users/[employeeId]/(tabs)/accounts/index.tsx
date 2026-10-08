import type { Employee } from "@/app/utils/getEmployeeFromId";
import { ActivateTextTruncateScroll } from "@/lib/activateTextTruncateScroll";
import { SlideTarget } from "../../(components)/slide-target";
import { TabPanel } from "../../(components)/tab-panel";
import { AccountsTable } from "./(components)/table";

export const AccountsTab = ({ employee }: { employee: Employee }) => {
    return (
        <TabPanel value="accounts">
            <div className="grid w-full grid-cols-1 items-stretch gap-6">
                {/* Column 1 */}
                <div className="flex flex-col gap-6">
                    {/* Basic Information */}
                    <SlideTarget candidate={0}>
                        <AccountsTable />
                    </SlideTarget>

                    <SlideTarget candidate={1}>
                        <div></div>
                        {/* <LastUpdated
                            lastUpdated={new Date().toISOString()}
                            isUpdating={false}
                            className="text-justify tabular-nums"
                        /> */}
                    </SlideTarget>
                </div>
            </div>

            <ActivateTextTruncateScroll />
        </TabPanel>
    );
};
