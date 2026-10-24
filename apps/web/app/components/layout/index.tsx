import { getInstanceConfig } from "@repo/database/instance-config";
import IconBlack from "@repo/design-system/branding/stash/icon@black.svg";
import IconColour from "@repo/design-system/branding/stash/icon@colour.svg";
import IconWhite from "@repo/design-system/branding/stash/icon@colour.svg";
import ProBadgeColour from "@repo/design-system/branding/stash/pro-badge@colour.svg";
import WordmarkColour from "@repo/design-system/branding/stash/wordmark@black.svg";
import WordmarkWhite from "@repo/design-system/branding/stash/wordmark@white.svg";
import {
    Sidebar,
    SidebarHeader,
    SidebarProvider,
    SidebarTrigger,
} from "@repo/design-system/components/kumo/components/sidebar";
import { IconMenu2 } from "@tabler/icons-react";
import Image from "next/image";
import NextTopLoader from "nextjs-toploader";
import type { ReactNode } from "react";
import { BreadcrumbProvider } from "@/app/context/breadcrumbs/provider";
import { InstanceConfigProvider } from "@/app/context/instance-config";
import { MaintenanceProvider } from "@/app/hooks/useMaintenanceMode";
import { WhatsNewAutoOpen } from "../settings/application/whats-new";
import { HeaderBreadcrumbs } from "./header/breadcrumbs";
import { HeaderNotifications } from "./header/notifications";
import { HeaderUser } from "./header/user";
import { SidebarFooter } from "./sidebar/footer";
import { SidebarNavigation } from "./sidebar/navigation";
import { SidebarState } from "./sidebar/sidebar-state";
import { SkipLink } from "./skip-link";

export const AuthenticatedLayout = async ({
    children,
}: {
    children: ReactNode;
}) => {
    const config = await getInstanceConfig();
    const isPro = Boolean(config.stash_pro_product_key);
    return (
        <InstanceConfigProvider
            value={{
                brandfetchClientId: config.is_brandfetch_api_enabled
                    ? config.brandfetch_client_id
                    : "",
                instanceName: config.instance_name,
                dateFormat: config.date_format,
                timeFormat: config.time_format,
            }}
        >
            <MaintenanceProvider>
                <SkipLink />
                <NextTopLoader
                    color="var(--color-primary)"
                    height={3}
                    showSpinner={false}
                />

                <BreadcrumbProvider>
                    <SidebarProvider
                        defaultOpen
                        className="relative h-full min-h-screen min-w-70! content-start md:grid md:grid-cols-1 md:grid-rows-1"
                        style={{
                            gridTemplateColumns: "310px 1fr",
                        }}
                        defaultWidth={310}
                        minWidth={280}
                        maxWidth={600}
                        resizable={false}
                    >
                        <Sidebar className="group/sidebar peer/sidebar-rail relative! z-50 hidden h-dvh w-full data-[mobile=true]:flex data-[resizing=true]:animate-none data-[resizing=true]:transition-none data-[resizing=true]:duration-0 data-[resizing=true]:**:animate-none! data-[resizing=true]:**:transition-none! data-[resizing=true]:**:duration-0! md:top-(--preview-banner-height,0px) md:flex md:h-[calc(100vh-var(--preview-banner-height,0))] md:w-77.5! print:hidden">
                            <div className="absolute inset-0 flex h-full w-full flex-col justify-between overflow-hidden border-kumo-line border-r bg-kumo-elevated md:fixed md:w-77.5!">
                                <div className="flex size-full flex-col">
                                    <SidebarHeader className="flex h-14.5 shrink-0 items-center justify-between border-kumo-line border-b px-6">
                                        <div className="flex items-center gap-1">
                                            <Image
                                                src={
                                                    isPro
                                                        ? IconBlack
                                                        : IconColour
                                                }
                                                className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none dark:hidden"
                                                aria-hidden={true}
                                                alt=""
                                            />
                                            <Image
                                                src={IconWhite}
                                                className="pointer-events-none hidden h-5 w-auto shrink-0 grow-0 select-none dark:block"
                                                aria-hidden={true}
                                                alt=""
                                            />
                                            <Image
                                                src={WordmarkColour}
                                                className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none dark:hidden"
                                                alt="Stash"
                                                aria-hidden={true}
                                            />
                                            <Image
                                                src={WordmarkWhite}
                                                className="pointer-events-none hidden h-5 w-auto shrink-0 grow-0 select-none dark:block"
                                                alt="Stash"
                                                aria-hidden={true}
                                            />

                                            {isPro && (
                                                <Image
                                                    src={ProBadgeColour}
                                                    className="pointer-events-none mt-0.5 ml-0.5 h-5.5 w-auto shrink-0 grow-0 select-none drop-shadow-md drop-shadow-primary/20"
                                                    alt="Pro"
                                                    aria-hidden={true}
                                                />
                                            )}
                                        </div>
                                    </SidebarHeader>

                                    <SidebarNavigation />

                                    <SidebarFooter />
                                </div>
                            </div>
                        </Sidebar>

                        <div className="flex min-h-[calc(100vh-56px)] min-w-0 flex-col">
                            <header className="sticky top-(--preview-banner-height,0px) z-20 flex shrink-0 flex-col items-center border-kumo-line border-b bg-kumo-elevated/95 backdrop-blur-sm md:h-14.5">
                                <div className="flex w-full items-center justify-between gap-3 px-4 py-1 sm:gap-8 sm:px-6">
                                    <div className="flex shrink-0 flex-row items-center gap-2 md:hidden">
                                        <SidebarTrigger
                                            data-haptic="light"
                                            className="-ml-2 size-10 shrink-0 justify-center"
                                        >
                                            <IconMenu2 className="size-5 shrink-0" />
                                        </SidebarTrigger>

                                        <Image
                                            src={WordmarkColour}
                                            className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none dark:invert"
                                            height={24}
                                            aria-hidden={true}
                                            alt="Stash"
                                        />
                                    </div>

                                    <div className="hidden min-w-0 grow items-center gap-8 md:flex">
                                        <div className="hidden shrink-0 md:block">
                                            <HeaderBreadcrumbs />
                                        </div>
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
                                id="main-content"
                                tabIndex={-1}
                                className="h-full w-full grow scroll-mt-24 bg-kumo-base text-kumo-default md:scroll-mt-16"
                                style={{
                                    minHeight: "calc(-58px + 100vh)",
                                }}
                            >
                                {children}
                            </main>
                        </div>

                        <WhatsNewAutoOpen />
                        <SidebarState />
                    </SidebarProvider>
                </BreadcrumbProvider>
            </MaintenanceProvider>
        </InstanceConfigProvider>
    );
};
