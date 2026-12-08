"use client";

import { cn } from "@repo/design-system/lib/utils";
import { useEffect, useState } from "react";

export const BudgetOverviewHeroProgressBar = ({ value }: { value: number }) => {
    const [progressValue, setProgressValue] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            setProgressValue(value);
        }, 100);

        return () => clearInterval(interval);
    }, [value]);

    return (
        <div
            aria-hidden="true"
            className="bar mx-0 mt-2 mb-1.5 h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-100"
        >
            <i
                style={{ width: `${progressValue}%` }}
                className={cn(
                    "block h-full rounded-full bg-primary transition-all duration-300 ease-emphasized",
                    progressValue > 100
                        ? "bg-red-700"
                        : progressValue === 100
                          ? "bg-amber-600"
                          : "bg-primary",
                )}
            />
        </div>
    );
};
