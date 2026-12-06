import type { ReactElement, ReactNode } from "react";
import { InfoPopover } from "../../wealth/shared/info-popover";
import { SectionTitle } from "../../wealth/shared/section";

/** A server-rendered heading slot leaves section actions free to use client state. */
export const SectionHeading = ({
    children,
    explanation,
    label,
}: {
    children: ReactNode;
    explanation: ReactNode;
    label: string;
}): ReactElement => {
    return (
        <div>
            <div className="flex items-center gap-0.5">
                <SectionTitle>{children}</SectionTitle>

                <InfoPopover title={label}>{explanation}</InfoPopover>
            </div>
        </div>
    );
};
