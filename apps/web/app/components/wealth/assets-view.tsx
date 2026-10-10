"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconArchive, IconPencil, IconTrendingUp } from "@tabler/icons-react";
import { useId, useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type {
    Asset,
    AssetKind,
    FinanceInput,
    Liability,
    WealthState,
} from "@/lib/wealth/types";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";
import { AssetCard, PropertyAssetCard } from "./asset-card";
import {
    PropertyAdditionalFields,
    PropertyAddressFields,
    readAssetDetails,
    VehicleAdditionalFields,
    VehicleIdentityFields,
} from "./asset-detail-fields";
import { AssetLoanLinks } from "./asset-loan-links";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField, LoanFields, readLoan } from "./common-fields";
import {
    EntryDialog,
    type EntryDialogControl,
    Field,
    FormGrid,
    FormSection,
    fieldNumber,
    fieldText,
    MoneyField,
    SelectField,
    today,
} from "./form";
import motionStyles from "./form-motion.module.css";
import { PropertyCoverDialog } from "./property-cover";
import { VehicleCostFields } from "./vehicle-cost-fields";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    Workspace,
} from "./workspace";

const LABELS = {
    property: {
        title: "Property",

        singular: "property",

        description: "Your properties, their value, and the loans behind them.",
    },

    vehicle: {
        title: "Vehicles",

        singular: "vehicle",

        description:
            "Keep vehicle values and finance together, from purchase to your final repayment.",
    },

    other: {
        title: "Other assets",

        singular: "asset",

        description:
            "Track the things you own, including precious metals, collectibles and other valuables.",
    },
};

export function AssetsView({ kind }: { kind: AssetKind }) {
    const [page, setPage] = useState(1);

    const query = useWealth(page);

    const data = query.data;
    const missingRecord = useLinkedRecord({
        prefix: kind,
        pagination: data?.pagination.assets,
        ready: !query.isFetching && !query.error,
        onPage: setPage,
    });

    const label = LABELS[kind];
    const assets = data?.assets.filter((asset) => asset.kind === kind) ?? [];
    const local = assets.filter((asset) => asset.currency === "AUD");

    return (
        <Workspace
            refined
            title={label.title}
            actions={
                data && (
                    <AssetDialog kind={kind} liabilities={data.liabilities} />
                )
            }
        >
            {missingRecord && (
                <Notice>
                    The linked {label.singular} is no longer available.
                </Notice>
            )}
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Recorded value",

                                detail: "Shown assets · AUD",

                                value: money(
                                    local.reduce(
                                        (sum, asset) =>
                                            sum + asset.currentValue,

                                        0,
                                    ),
                                ),
                            },

                            {
                                label: "Purchase value",

                                detail: "Shown assets · AUD",

                                value: money(
                                    local.reduce(
                                        (sum, asset) =>
                                            sum + asset.purchaseValue,

                                        0,
                                    ),
                                ),
                            },

                            {
                                label: "Assets shown",

                                value: assets.length,

                                detail: "AUD totals · other currencies shown per asset",
                            },
                        ]}
                    />

                    {kind === "property" ? (
                        <PropertyAssetsView
                            assets={assets}
                            liabilities={data.liabilities}
                            label={label}
                            data={data}
                            page={page}
                            setPage={setPage}
                        />
                    ) : (
                        <Section
                            title={`Your ${kind === "vehicle" ? "vehicles" : "assets"}`}
                            help="Values are dated estimates, not live prices. Value change compares your estimate with the purchase price; it excludes running costs, loans and income."
                        >
                            {assets.length === 0 ? (
                                <EmptyState
                                    title={`Add your first ${label.singular}`}
                                    description="Record a current value and, if it’s financed, create or link the loan in the same step."
                                    action={
                                        <AssetDialog
                                            kind={kind}
                                            liabilities={data.liabilities}
                                        />
                                    }
                                />
                            ) : (
                                <div
                                    className={`grid gap-4 ${assets.length > 1 ? "xl:grid-cols-2" : ""}`}
                                >
                                    {assets.map((asset) => (
                                        <AssetCard
                                            key={asset.id}
                                            asset={asset}
                                            loans={data.liabilities}
                                            actions={
                                                <>
                                                    <ValueDialog
                                                        asset={asset}
                                                    />
                                                    <AssetDialog
                                                        kind={kind}
                                                        asset={asset}
                                                        liabilities={
                                                            data.liabilities
                                                        }
                                                    />
                                                    <ArchiveAsset
                                                        asset={asset}
                                                    />
                                                </>
                                            }
                                        />
                                    ))}
                                </div>
                            )}
                            {data.pagination.assets.hasMore || page > 1 ? (
                                <>
                                    <p className="text-muted-foreground text-sm">
                                        {assets.length}{" "}
                                        {label.title.toLowerCase()} shown ·
                                        pages include all asset types
                                    </p>
                                    <CollectionFooter
                                        {...data.pagination.assets}
                                        onPage={setPage}
                                    />
                                </>
                            ) : null}
                        </Section>
                    )}
                </>
            )}
        </Workspace>
    );
}

const PropertyAssetsView = ({
    assets,
    liabilities,
    label,
    data,
    page,
    setPage,
}: {
    assets: Asset[];
    liabilities: Liability[];
    label: { title: string; singular: string; description: string };
    data: WealthState;
    page: number;
    setPage: (page: number) => void;
}) => {
    return (
        <section className="space-y-4">
            <h2 className="flex items-center gap-2.5 font-bold text-[18px]! leading-tight tracking-tight">
                <span>Your properties</span>
            </h2>

            {assets.length === 0 ? (
                <EmptyState
                    title={`Add your first ${label.singular}`}
                    description="Record a current value and, if it's financed, create or link the loan in the same step."
                    action={
                        <AssetDialog
                            kind="property"
                            liabilities={liabilities}
                        />
                    }
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {assets.map((asset) => (
                        <PropertyAssetCard
                            key={asset.id}
                            asset={asset}
                            loans={liabilities}
                        />
                    ))}
                </div>
            )}

            {data.pagination.assets.hasMore || page > 1 ? (
                <>
                    <p className="text-muted-foreground text-sm">
                        {assets.length} {label.title.toLowerCase()} shown ·
                        pages include all asset types
                    </p>
                    <CollectionFooter
                        {...data.pagination.assets}
                        onPage={setPage}
                    />
                </>
            ) : null}
        </section>
    );
};

export function AssetDialog({
    kind,
    asset,
    liabilities,
    trigger,
    ...dialogControl
}: {
    kind: AssetKind;
    asset?: Asset;
    liabilities: Liability[];
    trigger?: React.ReactElement;
} & EntryDialogControl) {
    const checkboxId = useId();
    const save = useWealthCommand();

    const label = LABELS[kind];

    const [financeMode, setFinanceMode] = useState<FinanceInput["mode"]>(
        asset?.liabilityIds.length ? "existing" : "outright",
    );

    return (
        <EntryDialog
            {...dialogControl}
            title={asset ? `Edit ${label.singular}` : `Add ${label.singular}`}
            onOpen={() =>
                setFinanceMode(
                    asset?.liabilityIds.length ? "existing" : "outright",
                )
            }
            trigger={
                trigger ? (
                    trigger
                ) : asset ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${asset.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={async (form, requestId) => {
                const currency = fieldText(form, "currency");

                const input = {
                    kind,

                    name: fieldText(form, "name"),

                    currency,

                    purchaseValue: fieldNumber(form, "purchaseValue"),

                    currentValue:
                        asset?.currentValue ??
                        fieldNumber(form, "currentValue"),

                    valuationDate: asset
                        ? asset.valuationDate
                        : fieldText(form, "valuationDate"),

                    isPrimaryResidence: form.get("primaryResidence") === "on",

                    ...readAssetDetails(form, kind),
                };

                const liabilityIds = form
                    .getAll("liabilityIds")
                    .map(String)
                    .filter(Boolean);

                if (asset)
                    return save({
                        action: "asset.update",

                        id: asset.id,

                        asset: input,

                        liabilityIds:
                            financeMode === "outright" ? [] : liabilityIds,

                        requestId,
                    });

                const finance: FinanceInput =
                    financeMode === "new"
                        ? { mode: "new", liability: readLoan(form, currency) }
                        : financeMode === "existing"
                          ? { mode: "existing", liabilityIds }
                          : { mode: "outright" };

                return save({
                    action: "asset.create",

                    asset: input,

                    finance,

                    requestId,
                });
            }}
        >
            <FormSection
                title={
                    kind === "vehicle"
                        ? "Vehicle details"
                        : kind === "property"
                          ? "Property details"
                          : "Asset details"
                }
            >
                <Field
                    name="name"
                    label="Name"
                    defaultValue={asset?.name}
                    placeholder={
                        kind === "property"
                            ? "e.g. Family home"
                            : kind === "vehicle"
                              ? "e.g. Kia Cerato"
                              : "e.g. Gold bullion"
                    }
                    maxLength={160}
                    required
                />
                {kind === "vehicle" && (
                    <VehicleIdentityFields value={asset?.vehicle} />
                )}
                {kind === "property" && (
                    <PropertyAddressFields value={asset?.property} />
                )}
            </FormSection>
            {kind === "vehicle" && (
                <VehicleAdditionalFields value={asset?.vehicle} />
            )}
            {kind === "property" && (
                <PropertyAdditionalFields value={asset?.property} />
            )}
            <FormSection title="Value">
                <FormGrid>
                    <MoneyField
                        name="purchaseValue"
                        label="Purchase value"
                        defaultValue={asset?.purchaseValue}
                    />
                    <MoneyField
                        name="currentValue"
                        label="Current value"
                        help="Use a realistic estimate of what the asset is worth today. Record the date of that estimate below. Stash saves valuation history instead of treating this as a live market price."
                        defaultValue={asset?.currentValue}
                        readOnly={Boolean(asset)}
                        hint={
                            asset
                                ? "Use Record value to add a dated valuation."
                                : undefined
                        }
                    />
                </FormGrid>
                <FormGrid>
                    <Field
                        name="valuationDate"
                        label="Valuation date"
                        type="date"
                        max={today()}
                        defaultValue={asset?.valuationDate ?? today()}
                        readOnly={Boolean(asset)}
                        required
                    />
                    <CurrencyField value={asset?.currency} />
                </FormGrid>
                {kind === "property" && (
                    <label
                        htmlFor={`${checkboxId}-1`}
                        className="flex items-center gap-2 text-sm"
                    >
                        <Checkbox
                            id={`${checkboxId}-1`}
                            name="primaryResidence"
                            defaultChecked={asset?.isPrimaryResidence ?? true}
                            className="size-4"
                        />
                        This is my primary residence
                    </label>
                )}
            </FormSection>
            <FormSection title="Finance">
                <SelectField
                    label="How is it financed?"
                    help="A linked loan is counted once in your liabilities. Creating one here saves the asset and loan together. For split mortgages, you can link up to four existing loans."
                    value={financeMode}
                    onValueChange={(value) =>
                        setFinanceMode(value as FinanceInput["mode"])
                    }
                >
                    <option value="outright">Owned outright</option>
                    <option value="existing">Link an existing loan</option>
                    {!asset && <option value="new">Create a loan now</option>}
                </SelectField>
                {financeMode === "existing" && (
                    <div className={`${motionStyles.reveal} space-y-3`}>
                        <AssetLoanLinks
                            loans={liabilities}
                            initialIds={asset?.liabilityIds ?? []}
                            limit={kind === "property" ? 4 : 1}
                        />
                    </div>
                )}
                {financeMode === "new" && (
                    <div className={motionStyles.reveal}>
                        <LoanFields
                            type={
                                kind === "property"
                                    ? "mortgage"
                                    : kind === "vehicle"
                                      ? "vehicle"
                                      : "other"
                            }
                        />
                    </div>
                )}
            </FormSection>
            {kind === "vehicle" && <VehicleCostFields value={asset?.vehicle} />}
        </EntryDialog>
    );
}

export function ValueDialog({
    asset,
    trigger,
    ...dialogControl
}: {
    asset: Asset;
    trigger?: React.ReactElement;
} & EntryDialogControl) {
    const save = useWealthCommand();

    return (
        <EntryDialog
            {...dialogControl}
            title="Record a valuation"
            description={asset.name}
            trigger={
                trigger ? (
                    trigger
                ) : (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Update value for ${asset.name}`}
                        icon={<IconTrendingUp className="size-4" />}
                    />
                )
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "asset.value",

                    id: asset.id,

                    kind: asset.kind,

                    value: fieldNumber(form, "value"),

                    date: fieldText(form, "date"),

                    requestId,
                })
            }
        >
            <FormGrid>
                <MoneyField
                    name="value"
                    label={`Current value (${asset.currency})`}
                    currency={asset.currency}
                    defaultValue={asset.currentValue}
                />
                <Field
                    name="date"
                    label="Valuation date"
                    type="date"
                    max={today()}
                    defaultValue={today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}

export function ArchiveAsset({
    asset,
    trigger,
    ...dialogControl
}: {
    asset: Asset;
    trigger?: React.ReactElement;
} & EntryDialogControl) {
    const save = useWealthCommand();

    return (
        <EntryDialog
            {...dialogControl}
            title={`Archive ${asset.name}`}
            description="Remove this asset from your current net worth. Recorded history and any linked loan are retained."
            submitLabel="Archive asset"
            buttonStyle="destructive"
            trigger={
                trigger ? (
                    trigger
                ) : (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Archive ${asset.name}`}
                        icon={<IconArchive className="size-4" />}
                    />
                )
            }
            onSubmit={(_, requestId) =>
                save({
                    action: "asset.archive",
                    id: asset.id,
                    kind: asset.kind,
                    requestId,
                })
            }
        >
            <p className="text-sm">
                {asset.name} · {money(asset.currentValue, asset.currency)}
            </p>
        </EntryDialog>
    );
}
