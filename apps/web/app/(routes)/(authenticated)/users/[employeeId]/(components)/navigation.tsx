import { Badge } from "@repo/design-system/components/ui/badge";
import { TabsList, TabsTrigger } from "@repo/design-system/components/ui/tabs";
import {
    IconAutomation,
    IconDeviceDesktop,
    IconIdBadge,
    IconKey,
} from "@tabler/icons-react";
import { TAB_ORDER, type TabValue } from "./tabs";

type NavigationItem = {
    label: string;
    icon: typeof IconIdBadge;
    badge?: string;
};

const items: Record<TabValue, NavigationItem> = {
    overview: {
        label: "Employee Details",
        icon: IconIdBadge,
    },
    accounts: {
        label: "User Accounts",
        icon: IconKey,
        badge: "0",
    },
    assets: {
        label: "Assets",
        icon: IconDeviceDesktop,
        badge: "0",
    },
    provisioning: {
        label: "Provisioning",
        icon: IconAutomation,
    },
};

export const Navigation = () => {
    return (
        <div className="h-12 w-full overflow-visible bg-white shadow-lg">
            <div className="content w-full px-6 lg:px-8">
                <TabsList
                    variant="line"
                    className="h-12! w-full! justify-start gap-3 pl-36"
                >
                    {TAB_ORDER.map((value) => {
                        const item = items[value];

                        return (
                            <TabsTrigger
                                key={value}
                                value={value}
                                className="inline-flex! h-10 w-max! shrink-0 grow-0 basis-auto! items-center gap-2 px-2.5 after:bg-blue-600 data-[state=active]:text-blue-600"
                            >
                                <item.icon stroke={2} />
                                <span className="w-fit font-semibold">
                                    {item.label}
                                </span>

                                {item.badge && (
                                    <Badge
                                        variant="secondary"
                                        className="bg-gray-200/60 text-xs"
                                    >
                                        {item.badge}
                                    </Badge>
                                )}
                            </TabsTrigger>
                        );
                    })}
                </TabsList>
            </div>
        </div>
    );
};
