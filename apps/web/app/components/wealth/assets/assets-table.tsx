import type { ReactNode } from "react";
import type { Liability, OtherAsset, WealthState } from "@/lib/wealth/types";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import { AssetDialog } from "./asset-dialog";
import { AssetsRow } from "./assets-row";

export function AssetsTable({
    rows,
    pagination,
    onPage,
    header,
    accounts,
    currency,
    liabilities,
}: {
    rows: WealthState["assets"];
    pagination: WealthState["pagination"]["assets"];
    onPage: (page: number) => void;
    header: ReactNode;
    accounts: WealthState["accounts"];
    currency: WealthState["reportingCurrency"];
    liabilities: WealthState["liabilities"];
}) {
    return (
        <Section>
            {header}

            <SectionContent className="p-0!">
                {rows.length ? (
                    <div
                        data-slot="table"
                        className="m-0! w-full rounded-lg bg-kumo-tint/50 [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
                        style={
                            {
                                "--cols-wide":
                                    "minmax(220px,1.8fr) minmax(120px,180px) minmax(140px,1.4fr) minmax(100px,150px) minmax(120px,250px) 45px",
                                "--row-h": "3rem",
                                "--cols-narrow": "minmax(0,1fr) auto",
                            } as React.CSSProperties
                        }
                    >
                        <div className="m-px grid w-full grid-cols-(--cols) items-center gap-2 px-4 py-2.5 font-semibold text-base text-kumo-subtle xl:gap-6">
                            <span>Name</span>
                            <span>Type</span>
                            <span className="hidden xl:block">
                                Linked finance
                            </span>
                            <span className="hidden xl:block">
                                Purchase value
                            </span>
                            <span>Current value</span>
                            <span className="sr-only pr-5 text-right">
                                Actions
                            </span>
                        </div>

                        <div className="w-full rounded-lg border border-kumo-line bg-kumo-base">
                            {rows.map((asset) => (
                                <AssetsRow
                                    key={asset.id}
                                    asset={asset as OtherAsset}
                                    liabilities={liabilities}
                                />
                            ))}
                        </div>
                    </div>
                ) : (
                    <EmptyState
                        title="Add your first asset"
                        description="Record a current value and, if it’s financed, create or link the loan in the same step."
                        action={
                            <AssetDialog
                                kind="other"
                                liabilities={liabilities}
                            />
                        }
                    />
                )}
            </SectionContent>

            <CollectionFooter
                {...pagination}
                onPage={onPage}
                hideOnSinglePage
            />
        </Section>
    );
}
