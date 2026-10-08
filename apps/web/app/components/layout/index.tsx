import IconColour from "@repo/design-system/branding/stash/icon@colour.svg";
import WordmarkColour from "@repo/design-system/branding/stash/wordmark@black.svg";
import {
    Sidebar,
    SidebarHeader,
    SidebarProvider,
    SidebarTrigger,
} from "@repo/design-system/components/kumo/components/sidebar";
import { MenuIcon } from "lucide-react";
import Image from "next/image";
import NextTopLoader from "nextjs-toploader";
import type { ReactNode } from "react";
import { BreadcrumbProvider } from "@/app/context/breadcrumbs/provider";
import { HeaderBreadcrumbs } from "./header/breadcrumbs";
import { HeaderNotifications } from "./header/notifications";
import { HeaderUser } from "./header/user";
import { AppSwitcher } from "./sidebar/app-switcher";
import { SidebarNavigation } from "./sidebar/navigation";
import { SidebarState } from "./sidebar/sidebar-state";

export const AuthenticatedLayout = ({ children }: { children: ReactNode }) => {
    return (
        <>
            <NextTopLoader
                color="var(--color-primary)"
                height={3}
                showSpinner={false}
            />

            <BreadcrumbProvider>
                <SidebarProvider
                    defaultOpen
                    className="relative h-full min-h-screen min-w-70! content-start transition-[grid-template-columns] duration-250 ease-[cubic-bezier(0.77,0,0.175,1)] will-change-[grid-template-columns] md:grid md:grid-cols-1 md:grid-rows-1"
                    style={{
                        gridTemplateColumns: "310px 1fr",
                    }}
                    defaultWidth={310}
                    minWidth={280}
                    maxWidth={600}
                    resizable={false}
                >
                    <Sidebar className="group/sidebar peer/sidebar-rail relative! top-(--preview-banner-height,0px) z-50 mt-20 flex h-[calc(100vh-var(--preview-banner-height,0))] w-[310px]! data-[resizing=true]:animate-none data-[resizing=true]:transition-none data-[resizing=true]:duration-0 data-[resizing=true]:**:animate-none! data-[resizing=true]:**:transition-none! data-[resizing=true]:**:duration-0! md:mt-0 print:hidden">
                        <div className="fixed top-0 left-0 h-full w-[310px]! flex-col overflow-visible border-color border-r bg-surface-secondary">
                            <SidebarHeader className="hidden h-14.5 items-center justify-between border-color border-b px-6 md:flex">
                                <div className="flex items-center gap-1">
                                    <Image
                                        src={IconColour}
                                        className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none"
                                        alt="Automation Catalyst Logo"
                                        aria-hidden={true}
                                    />
                                    <Image
                                        src={WordmarkColour}
                                        className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none"
                                        alt="Automation Catalyst Logo"
                                        aria-hidden={true}
                                    />
                                </div>
                            </SidebarHeader>

                            <SidebarNavigation />

                            {/* <SidebarFooter>
                            <SidebarTrigger data-haptic="light" />
                        </SidebarFooter> */}
                        </div>
                    </Sidebar>

                    <div className="flex min-h-[calc(100vh-56px)] min-w-0 flex-col transition-[margin-right] duration-300">
                        <header className="sticky top-(--preview-banner-height,0px) z-20 flex shrink-0 flex-col items-center border-color border-b bg-surface-secondary/60 backdrop-blur-sm md:h-14.5">
                            <div className="flex w-full items-center justify-between gap-8 px-4 py-1 sm:px-6">
                                <div className="mr-5 flex flex-row items-center gap-2 md:hidden">
                                    <SidebarTrigger
                                        data-haptic="light"
                                        className="-ml-2"
                                    >
                                        <MenuIcon className="size-5" />
                                    </SidebarTrigger>

                                    <Image
                                        src={WordmarkColour}
                                        className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none"
                                        height={24}
                                        aria-hidden={true}
                                        alt="Automation Catalyst Logo"
                                    />
                                </div>

                                <div className="flex w-full grow items-center gap-8">
                                    <div className="hidden shrink-0 md:block">
                                        <HeaderBreadcrumbs />
                                    </div>

                                    {/* <div className="mx-auto hidden w-full md:flex">
                                        <SmartSearch />
                                    </div> */}
                                </div>

                                <div className="ml-auto flex shrink-0 grow-0 items-center gap-3">
                                    <HeaderNotifications />
                                    <HeaderUser />
                                </div>
                            </div>

                            <div className="block w-full border-kumo-hairline border-t px-4 sm:px-6 md:hidden">
                                <HeaderBreadcrumbs className="h-8" />
                            </div>
                        </header>

                        <main
                            className="h-full w-full grow bg-bg-secondary shadow-[0_100px_var(--color-bg-secondary)]"
                            style={{
                                minHeight: "calc(-58px + 100vh)",
                            }}
                        >
                            {children}
                        </main>
                    </div>

                    <SidebarState />
                </SidebarProvider>
            </BreadcrumbProvider>
        </>
    );
};
