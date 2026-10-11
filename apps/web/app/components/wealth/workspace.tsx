import type { ReactNode } from "react";
import { InfoPopover } from "./info-popover";
import {
    Section as ComposedSection,
    SectionContent,
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "./shared/section";

export { EmptyState } from "./shared/empty-state";
export { LoadState } from "./shared/load-state";
export { Metrics } from "./shared/metrics";
export { Notice } from "./shared/notice";
export { Status } from "./shared/status";
export { TextLink } from "./shared/text-link";
export { Workspace } from "./shared/workspace";

/** Compatibility for views awaiting migration to shared/section composition. */
export function Section({
    title,
    description,
    actions,
    children,
    className,
    help,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    help?: string;
}) {
    return (
        <ComposedSection>
            <SectionHeader>
                <div>
                    <div className="flex items-center gap-0.5">
                        <SectionTitle>{title}</SectionTitle>
                        {help && (
                            <InfoPopover title={title}>{help}</InfoPopover>
                        )}
                    </div>
                    {description && (
                        <SectionDescription>{description}</SectionDescription>
                    )}
                </div>
                {actions}
            </SectionHeader>
            <SectionContent className={className}>{children}</SectionContent>
        </ComposedSection>
    );
}
