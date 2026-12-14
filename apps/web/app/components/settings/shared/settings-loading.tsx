import type { ReactElement, ReactNode } from "react";
import { Loading } from "../../loading";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../wealth/shared/section";

/** Retain the page heading and measure only the settings that need the response. */
export const SettingsLoading = ({
    label,
    tabs,
    children,
}: {
    label: string;
    tabs: readonly string[];
    children: ReactNode;
}): ReactElement => (
    <Loading label={label}>
        <div className="space-y-6">
            <div className="flex gap-6 overflow-hidden border-b border-kumo-line py-3 text-sm whitespace-nowrap">
                {tabs.map((tab) => (
                    <span key={tab}>{tab}</span>
                ))}
            </div>

            <Section>
                <SectionHeader>
                    <SectionTitle>General settings</SectionTitle>
                </SectionHeader>

                <SectionContent>{children}</SectionContent>
            </Section>
        </div>
    </Loading>
);
