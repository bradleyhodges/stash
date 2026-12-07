"use client";

import { Separator } from "@repo/design-system/components/separator";
import {
    SidebarContent,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarResizeHandle,
    useSidebar,
} from "@repo/design-system/components/sidebar";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconAddressBook,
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
import type { JSX } from "react";
import { Fragment, useEffect, useRef } from "react";
import { NavigationLinkProvider } from "@/app/providers/navigation-links";
import { getActiveNavigationHref } from "./navigation-state";

const STANDALONE_LINKS = [
    { title: "Overview", href: "/dashboard", icon: IconHome },
    { title: "Budget", href: "/budget", icon: IconChartPie },
    {
        title: "Bills calendar",
        href: "/bills",
        icon: IconCalendarMonth,
    },
];

const NAVIGATION_SECTIONS = [
    {
        title: "Your money",
        items: [
            { title: "Accounts", href: "/accounts", icon: IconBuildingBank },
            {
                title: "Transactions",
                href: "/transactions",
                icon: IconArrowsExchange,
            },
            { title: "Income", href: "/income", icon: IconBriefcase },
            { title: "Payees", href: "/payees", icon: IconAddressBook },
        ],
    },
    {
        title: "Your wealth",
        items: [
            {
                title: "Land & property",
                href: "/property",
                icon: IconBuildingEstate,
            },
            { title: "Motor vehicles", href: "/vehicles", icon: IconCar },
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
            { title: "Financial goals", href: "/goals", icon: IconTarget },
            { title: "Planning and tax", href: "/planning", icon: IconFlame },
            { title: "Transaction rules", href: "/rules", icon: IconWand },
            { title: "History", href: "/history", icon: IconHistory },
        ],
    },
];

export const SidebarNavigation = (): JSX.Element => (
    <NavigationLinkProvider>
        <SidebarNavigationContent />
    </NavigationLinkProvider>
);

/** Highlights the active destination and closes mobile navigation when the route changes. */
const SidebarNavigationContent = () => {
    const pathname = usePathname();
    const previousPathname = useRef(pathname);
    const { setOpenMobile } = useSidebar();

    // Keep the mobile sidebar open until navigation actually commits
    useEffect(() => {
        if (previousPathname.current === pathname) return;
        previousPathname.current = pathname;
        setOpenMobile(false);
    }, [pathname, setOpenMobile]);

    const active = getActiveNavigationHref(pathname, [
        ...NAVIGATION_SECTIONS.flatMap((section) => section.items),
        ...STANDALONE_LINKS,
    ]);

    return (
        <SidebarContent
            role="navigation"
            aria-label="Main navigation"
            className="gap-1 [&_>_*:last-child[data-slot='separator']]:hidden"
        >
            {STANDALONE_LINKS.map((item) => (
                <Fragment key={item.href}>
                    <SidebarMenuButton
                        key={item.href}
                        active={active?.startsWith(item.href)}
                        icon={item.icon}
                        href={item.href}
                        className="gap-3 text-kumo-default hover:bg-kumo-tint dark:data-[active=true]:bg-kumo-tint dark:data-[active=true]:text-blue-300 [&[data-active=true]>svg]:text-primary! dark:[&[data-active=true]>svg]:text-blue-300!"
                        iconClassName="text-[#898989]/80!"
                    >
                        <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-left">
                            <span className="truncate text-[13px] font-medium">
                                {item.title}
                            </span>
                        </span>
                    </SidebarMenuButton>
                </Fragment>
            ))}

            <Separator />

            {NAVIGATION_SECTIONS.map((section) => (
                <Fragment key={section.title}>
                    <SidebarGroup className="gap-0">
                        <SidebarGroupLabel
                            className={cn(
                                "pointer-events-none mt-4 mb-2 h-[unset]! min-h-0! truncate px-3 py-0 text-[13px] leading-none font-semibold text-kumo-subtle normal-case",
                                font.figtree.className,
                            )}
                        >
                            {section.title}
                        </SidebarGroupLabel>

                        <SidebarMenu className="gap-1">
                            {section.items.map((item) => (
                                <SidebarMenuButton
                                    key={item.href}
                                    active={active?.startsWith(item.href)}
                                    icon={item.icon}
                                    href={item.href}
                                    className="gap-3 text-kumo-default hover:bg-kumo-tint dark:data-[active=true]:bg-kumo-tint dark:data-[active=true]:text-blue-300 [&[data-active=true]>svg]:text-primary! dark:[&[data-active=true]>svg]:text-blue-300!"
                                    iconClassName="text-[#898989]/80!"
                                >
                                    <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-left">
                                        <span className="truncate text-[13px] font-medium">
                                            {item.title}
                                        </span>
                                    </span>
                                </SidebarMenuButton>
                            ))}
                        </SidebarMenu>
                    </SidebarGroup>

                    <Separator />
                </Fragment>
            ))}

            <SidebarResizeHandle />
        </SidebarContent>
    );
};
