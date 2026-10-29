"use client";

import { recordHref } from "@repo/database/records/links";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPencil } from "@tabler/icons-react";
import { type ReactElement, useId, useState } from "react";

import { useWealthCommand } from "@/lib/wealth/client";
import type {
    Asset,
    AssetKind,
    FinanceInput,
    Liability,
} from "@/lib/wealth/types";

import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import motionStyles from "../forms/form-motion.module.css";
import { readLoan } from "../forms/loan-values";
import { MoneyField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { AssetLoanFields } from "./asset-loan-fields";
import { AssetLoanLinks } from "./asset-loan-links";
import { readAssetDetails } from "./detail-values";
import { ASSET_LABELS } from "./labels";
import { OtherAssetFields } from "./other-asset-fields";
import {
    PropertyAdditionalFields,
    PropertyAddressFields,
} from "./property-fields";
import { VehicleCostFields } from "./vehicle-cost-fields";
import {
    VehicleAdditionalFields,
    VehicleIdentityFields,
} from "./vehicle-fields";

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
    trigger?: ReactElement;
} & EntryDialogControl) {
    const checkboxId = useId();
    const save = useWealthCommand();
    const label = ASSET_LABELS[kind];
    const [financeMode, setFinanceMode] = useState<FinanceInput["mode"]>(
        asset?.liabilityIds.length ? "existing" : "outright",
    );

    return (
        <EntryDialog
            url={recordHref(
                kind === "other" ? "asset" : kind,
                asset?.id ?? "new",
            )}
            returnUrl={
                kind === "other"
                    ? "/assets"
                    : kind === "vehicle"
                      ? "/vehicles"
                      : "/property"
            }
            {...dialogControl}
            title={asset ? `Edit ${label.singular}` : `Add ${label.singular}`}
            onOpen={() =>
                setFinanceMode(
                    asset?.liabilityIds.length ? "existing" : "outright",
                )
            }
            trigger={
                trigger ??
                (asset ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${asset.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined)
            }
            onSubmit={async (form, requestId) => {
                const currency = fieldText(form, "currency");
                const input = {
                    kind,
                    name: fieldText(form, "name"),
                    currency,
                    purchaseValue: fieldNumber(form, "purchaseValue"),
                    currentValue:
                        kind === "other"
                            ? fieldNumber(form, "currentValue")
                            : (asset?.currentValue ??
                              fieldNumber(form, "currentValue")),
                    valuationDate:
                        kind === "other"
                            ? fieldText(form, "valuationDate")
                            : asset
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
                        ? {
                              mode: "new",
                              liability: readLoan(
                                  form,
                                  currency,
                                  fieldText(form, "linkedAccountId") || null,
                              ),
                          }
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
            <AssetIdentityFields kind={kind} asset={asset} />
            {kind === "other" ? (
                <OtherAssetFields asset={asset} />
            ) : (
                <AssetValueFields
                    kind={kind}
                    asset={asset}
                    checkboxId={checkboxId}
                />
            )}
            <AssetFinanceFields
                asset={asset}
                kind={kind}
                liabilities={liabilities}
                financeMode={financeMode}
                onModeChange={setFinanceMode}
            />
            {kind === "vehicle" && <VehicleCostFields value={asset?.vehicle} />}
        </EntryDialog>
    );
}

function AssetValueFields({
    kind,
    asset,
    checkboxId,
}: {
    kind: AssetKind;
    asset?: Asset;
    checkboxId: string;
}) {
    return (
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
    );
}

function AssetFinanceFields({
    asset,
    kind,
    liabilities,
    financeMode,
    onModeChange,
}: {
    asset?: Asset;
    kind: AssetKind;
    liabilities: Liability[];
    financeMode: FinanceInput["mode"];
    onModeChange: (mode: FinanceInput["mode"]) => void;
}) {
    return (
        <FormSection title="Finance">
            <SelectField
                label="How is it financed?"
                help="A linked loan is counted once in your liabilities. Creating one here saves the asset and loan together. For split mortgages, you can link up to four existing loans."
                value={financeMode}
                onValueChange={(value) =>
                    onModeChange(value as FinanceInput["mode"])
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
                    <AssetLoanFields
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
    );
}

function AssetIdentityFields({
    kind,
    asset,
}: {
    kind: AssetKind;
    asset?: Asset;
}) {
    return (
        <>
            {" "}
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
        </>
    );
}
