"use client";

import {
    SidebarContent,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuSub,
    SidebarResizeHandle,
} from "@repo/design-system/components/kumo/components/sidebar";
import { IconCreditCardHand, IconPasswordUser } from "@tabler/icons-react";
import {
    CogIcon,
    HouseIcon,
    type LucideIcon,
    MailsIcon,
    ToolCaseIcon,
    UsersIcon,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useWebHaptics } from "web-haptics/react";
import { WEB_HAPTICS_OPTIONS } from "@/app/components/haptics/options";
import { routes } from "@/app/conf/routes";
import { useUser } from "@/app/context/user/useUser";
import { getActiveNavigationHref } from "./navigation-state";

const standaloneLinks: StandaloneNavigationItem[] = [
    {
        title: "Home",
        href: routes.dashboard.path,
        icon: HouseIcon,
    },
    {
        title: "Preferences",
        href: routes.settings.path,
        icon: CogIcon,
        position: "bottom",
    },
    {
        title: "Transactions",
        href: routes.transactions.path,
        icon: IconCreditCardHand,
    },
];

const navigation: NavigationSection[] = [
    // {
    //     title: "Identity & Access Management",
    //     icon: UsersIcon,
    //     items: [
    //         {
    //             title: "Overview",
    //             href: routes.iam.children?.index?.path ?? routes.iam.path,
    //         },
    //         {
    //             title: "Workforce User Provisioning",
    //             href:
    //                 routes.iam.children?.provisioning?.path ?? routes.iam.path,
    //         },
    //         {
    //             title: "Workforce User Termination",
    //             href: routes.iam.children?.termination?.path ?? routes.iam.path,
    //         },
    //     ],
    // },
    // {
    //     title: "Email Distribution Groups",
    //     icon: MailsIcon,
    //     items: [
    //         {
    //             title: "All Groups",
    //             href:
    //                 routes.distributionGroups.children?.index?.path ??
    //                 routes.distributionGroups.path,
    //         },
    //     ],
    // },
    // {
    //     title: "Toolbox",
    //     icon: ToolCaseIcon,
    //     items: [
    //         {
    //             title: "Bob UPN Reservation Tool",
    //             href:
    //                 routes.toolbox.children?.registration?.path ??
    //                 routes.toolbox.path,
    //         },
    //     ],
    // },
];

type StandaloneNavigationItem = Omit<NavigationItem, "children"> & {
    position?: "top" | "bottom";
};

type NavigationItem = {
    title: string;
    href: string;
    icon?: LucideIcon;
    children?: NavigationItem[];
};

type NavigationSection = {
    title: string;
    icon: LucideIcon;
    items: NavigationItem[];
};

// const employeeChildren = routes.employee.children;

// const linkedEmployeeNavigation = [
//     {
//         title: "Dashboard",
//         href: employeeChildren?.index?.path ?? "/employee/dashboard",
//         icon: IdCardLanyardIcon,
//     },
//     {
//         title: "Leave",
//         href: employeeChildren?.leave?.path ?? "/employee/leave",
//         icon: CalendarIcon,
//     },
//     {
//         title: "Requests",
//         href: employeeChildren?.requests?.path ?? "/employee/requests",
//         icon: ClipboardListIcon,
//     },
//     {
//         title: "Roster",
//         href: employeeChildren?.roster?.path ?? "/employee/roster",
//         icon: ShieldCheckIcon,
//     },
//     {
//         title: "Payslips",
//         href: employeeChildren?.payslips?.path ?? "/employee/payslips",
//         icon: BanknoteIcon,
//     },
//     {
//         title: "Timesheets",
//         href: employeeChildren?.timesheets?.path ?? "/employee/timesheets",
//         icon: ClockIcon,
//     },
//     {
//         title: "Benefits",
//         href: employeeChildren?.benefits?.path ?? "/employee/benefits",
//         icon: HeartHandshakeIcon,
//     },
// ];

export const SidebarNavigation = () => {
    const pathname = usePathname();
    const haptic = useWebHaptics(WEB_HAPTICS_OPTIONS);
    const standaloneActiveHref = getActiveNavigationHref(
        pathname,
        standaloneLinks,
    );
    const _user = useUser();
    const sidebarSections = navigation;

    return (
        <SidebarContent className="gap-1">
            <SidebarGroup>
                <SidebarMenu>
                    {standaloneLinks.flatMap((item) =>
                        item.position === "bottom"
                            ? []
                            : [
                                  <SidebarMenuButton
                                      key={item.title}
                                      active={
                                          standaloneActiveHref === item.href
                                      }
                                      icon={item.icon}
                                      href={item.href as string}
                                      onClick={() => {
                                          void haptic.trigger("selection");
                                      }}
                                      className="[&[data-active=true]>svg]:text-primary!"
                                  >
                                      {item.title}
                                  </SidebarMenuButton>,
                              ],
                    )}
                </SidebarMenu>
            </SidebarGroup>

            {sidebarSections.map((section) => {
                const sectionActiveHref = getActiveNavigationHref(
                    pathname,
                    section.items,
                );
                const isSectionActive = Boolean(sectionActiveHref);

                return (
                    <SidebarGroup
                        key={section.title}
                        collapsible
                        defaultOpen={isSectionActive}
                    >
                        <SidebarGroupLabel
                            icon={section.icon}
                            active={isSectionActive}
                        >
                            {section.title}
                        </SidebarGroupLabel>

                        <SidebarGroupContent>
                            <SidebarMenuSub>
                                {section.items.map((item) => {
                                    const href = item.href as string;
                                    const isActive = sectionActiveHref === href;

                                    return (
                                        <SidebarMenuButton
                                            key={item.title}
                                            active={isActive}
                                            href={href}
                                            // icon={item.icon}
                                            tooltip={item.title}
                                            onClick={() => {
                                                void haptic.trigger(
                                                    "selection",
                                                );
                                            }}
                                            className="[&[data-active=true]>svg]:text-primary!"
                                        >
                                            {item.title}
                                        </SidebarMenuButton>
                                    );
                                })}
                            </SidebarMenuSub>
                        </SidebarGroupContent>
                    </SidebarGroup>
                );
            })}

            <SidebarGroup className="mt-auto">
                <SidebarMenu>
                    {standaloneLinks.flatMap((item) =>
                        item.position === "bottom"
                            ? [
                                  <SidebarMenuButton
                                      key={item.title}
                                      active={
                                          standaloneActiveHref === item.href
                                      }
                                      icon={item.icon}
                                      href={item.href as string}
                                      onClick={() => {
                                          void haptic.trigger("selection");
                                      }}
                                      className="[&[data-active=true]>svg]:text-primary!"
                                  >
                                      {item.title}
                                  </SidebarMenuButton>,
                              ]
                            : [],
                    )}
                </SidebarMenu>
            </SidebarGroup>

            <SidebarResizeHandle />
        </SidebarContent>
    );
};
