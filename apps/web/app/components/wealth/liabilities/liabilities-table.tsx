import type { ReactNode } from "react";

import type { WealthState } from "@/lib/wealth/types";

import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import { LiabilitiesRow } from "./liabilities-row";
import { LoanDialog } from "./loan-dialog";

export function LiabilitiesTable({
    rows,
    pagination,
    onPage,
    header,
    accounts,
    currency,
}: {
    rows: WealthState["liabilities"];
    pagination: WealthState["pagination"]["liabilities"];
    onPage: (page: number) => void;
    header: ReactNode;
    accounts: WealthState["accounts"];
    currency: WealthState["reportingCurrency"];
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
                                    "minmax(220px,1.4fr) minmax(120px,180px) minmax(100px,150px) minmax(120px,180px) minmax(140px,240px) 140px",
                                "--row-h": "3rem",
                                "--cols-narrow": "minmax(0,1fr) auto",
                            } as React.CSSProperties
                        }
                    >
                        <div className="m-px grid w-full grid-cols-(--cols) items-center gap-2 px-4 py-2.5 text-base font-semibold text-kumo-subtle xl:gap-6">
                            <span>Liability</span>
                            <span>Balance owing</span>
                            <span className="hidden xl:block">
                                Interest rate
                            </span>
                            <span className="hidden xl:block">
                                Minimum payment
                            </span>
                            <span className="hidden xl:block">
                                Linked account
                            </span>
                            <span className="sr-only pr-5 text-right">
                                Actions
                            </span>
                        </div>

                        <div className="w-full rounded-lg border border-kumo-line bg-kumo-base">
                            {rows.map((liability) => (
                                <LiabilitiesRow
                                    key={liability.id}
                                    loan={liability}
                                    accounts={accounts}
                                    currency={currency}
                                />
                            ))}
                        </div>
                    </div>
                ) : (
                    <EmptyState
                        title="Bring your debts into focus"
                        description="Add a mortgage, vehicle loan, personal loan or credit card. You can also create finance while adding a property or vehicle."
                        action={
                            <LoanDialog
                                accounts={accounts}
                                currency={currency}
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
