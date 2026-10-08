"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { IconArmchair2, IconBell } from "@tabler/icons-react";

export const HeaderNotifications = () => {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    aria-label="Open notifications menu"
                    variant="ghost"
                    shape="circle"
                    className="relative transition-colors hover:text-blue-600"
                >
                    <IconBell
                        stroke={2}
                        className="size-5"
                        aria-hidden="true"
                    />
                </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-full">
                <div className="flex min-h-[200px] w-full flex-col items-center justify-center gap-2 bg-white p-6 xl:w-sm">
                    <div className="flex flex-col items-center text-center">
                        <IconArmchair2 stroke={1.5} className="mb-2 size-8" />
                        <h2 className="font-semibold text-md">
                            You&apos;re all caught up!
                        </h2>
                        <p className="text-gray-500 text-xs">
                            You have no notifications
                        </p>
                    </div>
                </div>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};
