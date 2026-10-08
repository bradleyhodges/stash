"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
} from "@repo/design-system/components/ui/avatar";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { CogIcon, LogOutIcon } from "lucide-react";
import Link from "next/link";
import { useUser } from "@/app/context/user/useUser";

export const HeaderUser = () => {
    const user = useUser();

    if (!user) return null;

    const initials = `${user.employee.FirstName?.charAt(0) ?? ""}${
        user.employee.LastName?.charAt(0) ?? ""
    }`;

    return (
        <div className="flex flex-row items-center gap-2">
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        aria-label="Open account menu"
                        shape="square"
                        size="base"
                        variant="ghost"
                        className="relative rounded-full bg-white p-0 shadow-md hover:bg-kumo-tint"
                    >
                        <Avatar className="relative z-10 size-8 rounded-full">
                            <AvatarImage
                                src={user?.employee?.Avatar ?? undefined}
                                alt={`${user?.employee?.FirstName} ${user?.employee?.LastName}`}
                            />

                            <AvatarFallback className="rounded-lg">
                                {initials}
                            </AvatarFallback>
                        </Avatar>
                    </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent
                    align="end"
                    className="mr-1 w-72 max-w-[calc(100vw-1rem)]"
                >
                    <DropdownMenuLabel className="flex min-w-0 flex-col gap-1 px-3 py-2">
                        <span className="truncate font-medium text-kumo-default text-sm">
                            {user?.employee?.FirstName}{" "}
                            {user?.employee?.LastName}
                        </span>

                        <span className="truncate font-normal text-kumo-subtle text-xs">
                            {user?.employee?.WorkEmail}
                        </span>
                    </DropdownMenuLabel>

                    <DropdownMenuSeparator />

                    <DropdownMenuGroup>
                        <Link href="/settings/account">
                            <DropdownMenuItem>
                                <CogIcon size={16} aria-hidden="true" />
                                <span>Account Settings</span>
                            </DropdownMenuItem>
                        </Link>
                    </DropdownMenuGroup>

                    <DropdownMenuSeparator />

                    <Link href="/signout">
                        <DropdownMenuItem>
                            <LogOutIcon size={16} aria-hidden="true" />
                            <span>Logout</span>
                        </DropdownMenuItem>
                    </Link>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
};
