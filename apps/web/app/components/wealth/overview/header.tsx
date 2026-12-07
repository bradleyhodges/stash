"use client";

import dayjs from "@repo/dayjs";
import { cn } from "@repo/design-system/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import type { JSX } from "react";
import { useUser } from "@/app/context/user/use-user";
import { OverviewActions } from "./actions";

/** Shows the signed-in greeting and derives the recent-update label from the wealth query. */
export const OverviewHeader = (): JSX.Element => {
    const { user } = useUser();
    const queryClient = useQueryClient();
    const queryState = queryClient.getQueryState(["wealth"]);

    const recentlyUpdated = !dayjs(queryState?.dataUpdatedAt).isBefore(
        dayjs().subtract(1, "day"),
    );

    return (
        <div className="flex items-center justify-between">
            <div className="flex flex-col gap-1">
                <h1 className="text-[1.67rem] font-semibold">
                    {dayjs().greet()}, {user?.name ?? "friend"}
                </h1>

                <p className="flex flex-row items-center gap-2 text-xs text-gray-500">
                    <span className="relative flex size-1.75">
                        <span
                            className={cn(
                                "absolute inline-flex size-full animate-ping rounded-full opacity-75",
                                recentlyUpdated ? "bg-green-500" : "bg-red-500",
                            )}
                        />

                        <span
                            className={cn(
                                "relative inline-flex size-full rounded-full",
                                recentlyUpdated ? "bg-green-600" : "bg-red-500",
                            )}
                        />
                    </span>

                    <span>
                        Dashboard refreshed{" "}
                        {dayjs(queryState?.dataUpdatedAt).fromNow()}
                    </span>
                </p>
            </div>

            <OverviewActions />
        </div>
    );
};
