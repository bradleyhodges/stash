import { Separator } from "@repo/design-system/components/separator";
import type { ReactElement, ReactNode } from "react";

/** Keep both the pending and populated dashboard on the same responsive grid. */
export const OverviewColumns = ({
    children,
    aside,
}: {
    children: ReactNode;
    aside: ReactNode;
}): ReactElement => (
    <div className="flex w-full flex-col gap-5 2xl:flex-row 2xl:gap-10">
        <div className="@container min-w-0 space-y-10 2xl:w-9/12 2xl:py-12 2xl:pb-32 2xl:pl-7">
            {children}
        </div>

        <Separator orientation="vertical" />

        <div className="min-w-0 space-y-6 2xl:w-3/12 2xl:py-12 2xl:pr-7 2xl:pb-32">
            {aside}
        </div>
    </div>
);
