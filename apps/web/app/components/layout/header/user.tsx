"use client";

import {
    Avatar,
    AvatarFallback,
    AvatarImage,
} from "@repo/design-system/components/avatar";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconBell,
    IconLogout,
    IconSettings,
    IconShield,
} from "@tabler/icons-react";
import Link from "next/link";
import { useId } from "react";

import { useCsrf } from "@/app/context/csrf-provider";
import { useUser } from "@/app/context/user/use-user";

export const HeaderUser = () => {
    const user = useUser();
    const { csrfToken } = useCsrf();
    const signoutFormId = useId();

    if (!user) return null;

    const initials = user?.user?.name?.charAt(0) ?? "";

    return (
        <div className="flex flex-row items-center gap-2">
            <form
                id={signoutFormId}
                action="/signout"
                method={csrfToken ? "post" : "get"}
                data-document-navigation=""
                hidden
            >
                {csrfToken && (
                    <input type="hidden" name="csrfToken" value={csrfToken} />
                )}
            </form>

            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button
                            aria-label="Open account menu"
                            shape="square"
                            size="base"
                            variant="ghost"
                            className="border-primary/30 hover:bg-kumo-tint relative rounded-full bg-white p-0 shadow-md transition-colors"
                        >
                            <Avatar className="relative z-10 size-9 rounded-full">
                                <AvatarImage
                                    src={user?.user?.image ?? undefined}
                                    alt={`${user?.user?.name}`}
                                />

                                <AvatarFallback
                                    className={cn(
                                        "bg-primary/10 text-primary rounded-full text-base font-bold",
                                        font.figtree.className,
                                    )}
                                >
                                    {initials}
                                </AvatarFallback>
                            </Avatar>
                        </Button>
                    }
                />

                <DropdownMenuContent
                    align="end"
                    className="mr-1 w-72 max-w-[calc(100vw-1rem)]"
                >
                    <DropdownMenuGroup>
                        <DropdownMenuLabel className="flex min-w-0 flex-col gap-1 px-3 py-2">
                            <span className="text-kumo-default truncate text-sm font-medium">
                                {user?.user?.name}{" "}
                            </span>

                            <span className="text-kumo-subtle truncate text-xs font-normal">
                                {user?.user?.email}
                            </span>
                        </DropdownMenuLabel>

                        <DropdownMenuSeparator />

                        <DropdownMenuItem
                            render={<Link href="/settings/preferences" />}
                        >
                            <IconSettings size={16} aria-hidden="true" />
                            <span>Preferences</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                            render={<Link href="/settings/notifications" />}
                        >
                            <IconBell size={16} aria-hidden="true" />
                            <span>Notifications</span>
                        </DropdownMenuItem>
                        {user.user?.role === "admin" && (
                            <DropdownMenuItem
                                render={<Link href="/settings/application" />}
                            >
                                <IconShield size={16} aria-hidden="true" />
                                <span>Application settings</span>
                            </DropdownMenuItem>
                        )}
                    </DropdownMenuGroup>

                    <DropdownMenuSeparator />

                    <DropdownMenuGroup>
                        <DropdownMenuItem
                            nativeButton
                            render={
                                <button type="submit" form={signoutFormId} />
                            }
                            className="h-8! w-full font-medium hover:bg-red-600/5 hover:text-red-700"
                            variant="destructive"
                        >
                            <IconLogout size={16} aria-hidden="true" />
                            <span>Logout</span>
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
};
