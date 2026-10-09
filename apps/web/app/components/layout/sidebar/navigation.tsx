"use client";
import {
    SidebarContent,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarResizeHandle,
} from "@repo/design-system/components/kumo/components/sidebar";
import {
    IconArrowsExchange,
    IconBriefcase,
    IconBuildingBank,
    IconBuildingEstate,
    IconCalendarMonth,
    IconCar,
    IconChartLine,
    IconChartPie,
    IconCoins,
    IconCreditCard,
    IconFlame,
    IconHistory,
    IconHome,
    IconPigMoney,
    IconTarget,
    IconWand,
} from "@tabler/icons-react";
import { usePathname } from "next/navigation";
import { getActiveNavigationHref } from "./navigation-state";

const sections = [
    {
        title: "Your money",
        items: [
            { title: "Overview", href: "/dashboard", icon: IconHome },
            { title: "Accounts", href: "/accounts", icon: IconBuildingBank },
            {
                title: "Transactions",
                href: "/transactions",
                icon: IconArrowsExchange,
            },
            { title: "Budget", href: "/budget", icon: IconChartPie },
            { title: "Income", href: "/income", icon: IconBriefcase },
            {
                title: "Bills calendar",
                href: "/bills",
                icon: IconCalendarMonth,
            },
        ],
    },
    {
        title: "Your wealth",
        items: [
            { title: "Property", href: "/property", icon: IconBuildingEstate },
            { title: "Vehicles", href: "/vehicles", icon: IconCar },
            { title: "Other assets", href: "/assets", icon: IconCoins },
            {
                title: "Liabilities",
                href: "/liabilities",
                icon: IconCreditCard,
            },
            { title: "Investments", href: "/investments", icon: IconChartLine },
            { title: "Superannuation", href: "/super", icon: IconPigMoney },
        ],
    },
    {
        title: "Plan ahead",
        items: [
            { title: "Goals", href: "/goals", icon: IconTarget },
            { title: "Planning & tax", href: "/planning", icon: IconFlame },
            { title: "History", href: "/history", icon: IconHistory },
            { title: "Transaction rules", href: "/rules", icon: IconWand },
        ],
    },
];
export const SidebarNavigation = () => {
    const pathname = usePathname();
    const active = getActiveNavigationHref(
        pathname,
        sections.flatMap((section) => section.items),
    );
    return (
        <SidebarContent className="gap-1">
            {sections.map((section) => (
                <SidebarGroup key={section.title}>
                    <SidebarGroupLabel className="normal-case tracking-normal">
                        {section.title}
                    </SidebarGroupLabel>
                    <SidebarMenu>
                        {section.items.map((item) => (
                            <SidebarMenuButton
                                key={item.href}
                                active={active === item.href}
                                icon={item.icon}
                                href={item.href}
                                className="dark:data-[active=true]:bg-kumo-tint dark:data-[active=true]:text-blue-300 [&[data-active=true]>svg]:text-primary! dark:[&[data-active=true]>svg]:text-blue-300!"
                            >
                                {item.title}
                            </SidebarMenuButton>
                        ))}
                    </SidebarMenu>
                </SidebarGroup>
            ))}
            <SidebarResizeHandle />
        </SidebarContent>
    );
};
