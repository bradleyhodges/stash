"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { IconArchive, IconPencil, IconTrendingUp } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import type {
    Asset,
    AssetKind,
    FinanceInput,
    Liability,
} from "@/lib/wealth/types";
import {
    assetIdentity,
    PropertyAdditionalFields,
    PropertyAddressFields,
    readAssetDetails,
    VehicleAdditionalFields,
    VehicleIdentityFields,
} from "./asset-detail-fields";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField, LoanFields, readLoan } from "./common-fields";
import {
    EntryDialog,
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
    const label = LABELS[kind];
    const assets = data?.assets.filter((asset) => asset.kind === kind) ?? [];
    const local = assets.filter((asset) => asset.currency === "AUD");
    return (
        <Workspace
            title={label.title}
            description={label.description}
            actions={
                data && (
                    <AssetDialog kind={kind} liabilities={data.liabilities} />
                )
            }
        >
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
                                label: "Current value on this page",
                                value: money(
                                    local.reduce(
                                        (sum, asset) =>
                                            sum + asset.currentValue,
                                        0,
                                    ),
                                ),
                            },
                            {
                                label: "Purchase value on this page",
                                value: money(
                                    local.reduce(
                                        (sum, asset) =>
                                            sum + asset.purchaseValue,
                                        0,
                                    ),
                                ),
                            },
                            {
                                label: "Assets on this page",
                                value: assets.length,
                                detail: "AUD totals · other currencies shown per asset",
                            },
                        ]}
                    />
                    <Section
                        title={`Your ${kind === "property" ? "properties" : kind === "vehicle" ? "vehicles" : "assets"}`}
                        description="Values are recorded estimates. Update them whenever you have a new valuation."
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
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Name</TableHead>
                                        <TableHead>Purchase value</TableHead>
                                        <TableHead>Current value</TableHead>
                                        <TableHead>Finance</TableHead>
                                        <TableHead>Valued on</TableHead>
                                        <TableHead>
                                            <span className="sr-only">
                                                Actions
                                            </span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {assets.map((asset) => (
                                        <TableRow key={asset.id}>
                                            <TableCell>
                                                <div className="font-medium">
                                                    {asset.name}
                                                </div>
                                                {assetIdentity(asset) && (
                                                    <div className="mt-1 max-w-sm text-kumo-subtle text-xs">
                                                        {assetIdentity(asset)}
                                                    </div>
                                                )}
                                                <div className="mt-1 text-kumo-subtle text-xs">
                                                    {asset.isPrimaryResidence
                                                        ? "Primary residence"
                                                        : asset.currency}
                                                </div>
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {money(
                                                    asset.purchaseValue,
                                                    asset.currency,
                                                )}
                                            </TableCell>
                                            <TableCell className="font-medium tabular-nums">
                                                {money(
                                                    asset.currentValue,
                                                    asset.currency,
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                {asset.liabilityIds.length
                                                    ? `${asset.liabilityIds.length} linked ${asset.liabilityIds.length === 1 ? "loan" : "loans"}`
                                                    : "Owned outright"}
                                            </TableCell>
                                            <TableCell className="text-kumo-subtle">
                                                {dateLabel(asset.valuationDate)}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex justify-end gap-1">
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
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                        <CollectionFooter
                            {...data.pagination.assets}
                            onPage={setPage}
                        />
                    </Section>
                    <Notice>
                        Property and vehicle prices aren’t automatically
                        estimated. Recording a value keeps its date and history,
                        so an older estimate never appears to be a live market
                        price.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function AssetDialog({
    kind,
    asset,
    liabilities,
}: {
    kind: AssetKind;
    asset?: Asset;
    liabilities: Liability[];
}) {
    const save = useWealthCommand();
    const label = LABELS[kind];
    const [financeMode, setFinanceMode] = useState<FinanceInput["mode"]>(
        asset?.liabilityIds.length ? "existing" : "outright",
    );
    return (
        <EntryDialog
            title={asset ? `Edit ${label.singular}` : `Add ${label.singular}`}
            onOpen={() =>
                setFinanceMode(
                    asset?.liabilityIds.length ? "existing" : "outright",
                )
            }
            description="Keep the value and finance in one place. Creating a new loan here saves and links both records together."
            trigger={
                asset ? (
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
                const liabilityIds = [
                    ...form.getAll("liabilityIds").map(String).filter(Boolean),
                    ...(asset?.liabilityIds.filter(
                        (id) => !liabilities.some((loan) => loan.id === id),
                    ) ?? []),
                ];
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
                description="Give it a recognisable name. Add the details you know; optional fields can be completed later."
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
            <FormSection
                title="Value"
                description="Record what you paid and the date of your current estimate."
            >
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
                    <label className="flex items-center gap-2 text-sm">
                        <input
                            name="primaryResidence"
                            type="checkbox"
                            defaultChecked={asset?.isPrimaryResidence ?? true}
                            className="size-4 accent-primary"
                        />
                        This is my primary residence
                    </label>
                )}
            </FormSection>
            <FormSection
                title="Finance"
                description="Own it outright, link a loan, or create the loan as part of this setup."
            >
                <SelectField
                    label="How is it financed?"
                    help="A linked loan is counted once in your liabilities. Creating one here saves the asset and loan together. For split mortgages, you can link up to four existing loans."
                    value={financeMode}
                    onChange={(event) =>
                        setFinanceMode(
                            event.target.value as FinanceInput["mode"],
                        )
                    }
                >
                    <option value="outright">Owned outright</option>
                    <option value="existing">Link an existing loan</option>
                    {!asset && <option value="new">Create a loan now</option>}
                </SelectField>
                {financeMode === "existing" && (
                    <div className={`${motionStyles.reveal} space-y-3`}>
                        <p className="text-kumo-subtle text-sm">
                            {kind === "property"
                                ? "Select up to four loans for mortgage splits."
                                : "Select one loan."}
                        </p>
                        {liabilities.length ? (
                            liabilities.map((loan) => (
                                <label
                                    key={loan.id}
                                    className="flex items-center justify-between gap-3 text-sm"
                                >
                                    <span className="flex items-center gap-2">
                                        <input
                                            type={
                                                kind === "property"
                                                    ? "checkbox"
                                                    : "radio"
                                            }
                                            name="liabilityIds"
                                            value={loan.id}
                                            defaultChecked={asset?.liabilityIds.includes(
                                                loan.id,
                                            )}
                                            className="size-4 accent-primary"
                                        />
                                        {loan.name}
                                    </span>
                                    <span className="text-kumo-subtle">
                                        {money(
                                            loan.effectiveBalance,
                                            loan.currency,
                                        )}
                                    </span>
                                </label>
                            ))
                        ) : (
                            <p className="text-kumo-subtle text-sm">
                                No loans yet. Choose “Create a loan now” when
                                adding an asset, or add one under Liabilities.
                            </p>
                        )}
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

function ValueDialog({ asset }: { asset: Asset }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record a valuation"
            description={`Update ${asset.name} in ${asset.currency}. Previous valuations remain in the history.`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Update value for ${asset.name}`}
                    icon={<IconTrendingUp className="size-4" />}
                />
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

function ArchiveAsset({ asset }: { asset: Asset }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={`Archive ${asset.name}`}
            description="Remove this asset from your current net worth. Recorded history and any linked loan are retained."
            submitLabel="Archive asset"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Archive ${asset.name}`}
                    icon={<IconArchive className="size-4" />}
                />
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
