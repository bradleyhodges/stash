import type { JSX } from "react";
import type { AssetKind } from "@/lib/wealth/types";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import { SectionHeader, SectionTitle } from "../shared/section";
import { Workspace } from "../shared/workspace";
import { AddAsset } from "./add-asset";
import { AssetsContent } from "./assets-content";
import { AssetsProvider } from "./assets-provider";
import { ASSET_LABELS } from "./labels";

/** Render static page and section headings on the server around the shared query owner. */
export const AssetsPage = ({ kind }: { kind: AssetKind }): JSX.Element => {
    const label = ASSET_LABELS[kind];

    return (
        <AssetsProvider kind={kind}>
            <Workspace refined title={label.title} actions={<AddAsset />}>
                <AssetsContent
                    sectionHeader={
                        ["property", "vehicle"].includes(kind) ? (
                            <h2 className="flex items-center gap-2.5 text-[18px]! leading-tight font-bold tracking-tight">
                                <span>{label.collection}</span>
                            </h2>
                        ) : (
                            <SectionHeader>
                                <div>
                                    <div className="flex items-center gap-0.5">
                                        <SectionTitle>
                                            {label.collection}
                                        </SectionTitle>

                                        <HelpCallout>
                                            <HelpCalloutTrigger
                                                aria-label={`About ${label.collection.toLowerCase()}`}
                                            />

                                            <HelpCalloutContent>
                                                <HelpCalloutHeader>
                                                    <HelpCalloutTitle>
                                                        {label.collection}
                                                    </HelpCalloutTitle>

                                                    <HelpCalloutClose />
                                                </HelpCalloutHeader>

                                                <HelpCalloutDescription>
                                                    Values are dated estimates,
                                                    not live prices. Value
                                                    change compares your
                                                    estimate with the purchase
                                                    price; it excludes running
                                                    costs, loans and income.
                                                </HelpCalloutDescription>
                                            </HelpCalloutContent>
                                        </HelpCallout>
                                    </div>
                                </div>
                            </SectionHeader>
                        )
                    }
                />
            </Workspace>
        </AssetsProvider>
    );
};
