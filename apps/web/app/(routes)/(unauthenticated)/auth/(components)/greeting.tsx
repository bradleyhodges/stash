"use client";

import dayjs from "@repo/dayjs";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";

export const Greeting = () => {
    const greeting = dayjs().greet();

    return (
        <h1
            className={cn(
                "mb-2 text-center font-bold text-[24px]! text-gray-800 lg:text-left dark:text-white/90",
                font.figtree.className,
            )}
        >
            👋 {greeting}!
        </h1>
    );
};
