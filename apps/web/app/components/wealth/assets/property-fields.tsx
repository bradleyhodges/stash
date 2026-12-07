"use client";

import { holidayLocations } from "@repo/database/instance-config/location";
import type { PropertySearchResponse } from "@repo/shared/wealth/property-valuations";
import type { PropertyDetails } from "@repo/shared/wealth/types";
import type { JSX } from "react";
import {
    type InputHTMLAttributes,
    type KeyboardEvent,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import { useInstanceEntitlements } from "@/lib/instance-services/entitlements";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { OptionalFields } from "../forms/optional-fields";
import { SelectField } from "../forms/select-field";
import { PropertyAutomationControl } from "./property-automation-control";
import { usePropertySearch } from "./use-property-search";

const COUNTRIES = holidayLocations
    .map(({ code, name }) => ({ value: code, label: name }))
    .sort((a, b) => a.label.localeCompare(b.label));

type Suggestion = PropertySearchResponse["suggestions"][number];

const PROPERTY_CONTROL_CLASS = "h-11! min-h-11 text-kumo-default!";
const PROPERTY_FIELD_CONTAINER_CLASS = "[&_[data-slot=badge]]:text-gray-600!";

/** Keep each saved property's draft independent when opening a different record. */
export const PropertyAddressFields = ({
    value,
}: {
    value?: PropertyDetails;
}): JSX.Element => (
    <PropertyAddressEditor
        key={`${value?.countryCode}:${value?.realestatePropertyId}:${value?.addressLine1}`}
        value={value}
    />
);

/** Apply the listbox relationship as a unit only while paid address matching is available. */
const propertyComboboxAttributes = (
    enabled: boolean,
    expanded: boolean,
    listId: string,
    activeIndex: number,
): InputHTMLAttributes<HTMLInputElement> => {
    if (!enabled) return { autoComplete: "address-line1" };

    return {
        autoComplete: "off",
        role: "combobox",
        "aria-autocomplete": "list",
        "aria-expanded": expanded,
        "aria-controls": expanded ? listId : undefined,
        "aria-activedescendant":
            expanded && activeIndex >= 0
                ? `${listId}-${activeIndex}`
                : undefined,
    };
};

/** Normalize older property DTOs without guessing a country or enabling paid work. */
const propertyAddressDraft = (value?: PropertyDetails) => ({
    country: value?.countryCode ?? "",
    reference: value?.realestatePropertyId ?? "",
    automatic: value?.automaticValuation ?? false,
    address: {
        addressLine1: value?.addressLine1 ?? "",
        addressLine2: value?.addressLine2 ?? "",
        addressCity: value?.addressCity ?? "",
        addressState: value?.addressState ?? "",
        addressPostcode: value?.addressPostcode ?? "",
    },
});

/** Keep search guidance specific to the confirmed access and latest response state. */
const searchMessage = (
    country: string,
    pro: boolean,
    pending: boolean,
    reference: string,
    search: ReturnType<typeof usePropertySearch>,
): string | null => {
    if (country !== "AU") return null;
    if (!pro)
        return pending
            ? "Checking Pro subscription…"
            : "Address search and monthly estimates require a Pro subscription. Manual entry is available.";
    if (reference) return null;
    if (search.query.length > 160)
        return "Address search supports up to 160 characters. Shorten the street address to search, or keep entering it manually.";
    if (search.status === "loading") return "Searching Australian addresses…";
    if (search.status === "error")
        return "Address search is unavailable. You can enter the address manually.";
    if (search.status === "ready")
        return search.suggestions.length
            ? `${search.suggestions.length} matching ${search.suggestions.length === 1 ? "address" : "addresses"}. Use the arrow keys to choose.`
            : "No matching addresses. You can enter the address manually.";

    return "Type at least 3 characters to search, or enter the address manually.";
};

/** Interpret listbox keystrokes without moving focus away from its controlling input. */
const navigatePropertySuggestions = (
    event: KeyboardEvent<HTMLInputElement>,
    suggestions: Suggestion[],
    expanded: boolean,
    activeIndex: number,
    setActiveIndex: (index: number) => void,
    show: () => void,
    dismiss: () => void,
    select: (suggestion: Suggestion) => void,
): void => {
    if (event.key === "Tab") dismiss();
    if (!suggestions.length) return;
    if (event.key === "Escape" && expanded) {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
        return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        show();
        const previous = expanded ? activeIndex : -1;
        setActiveIndex(
            event.key === "ArrowDown"
                ? (previous + 1) % suggestions.length
                : previous <= 0
                  ? suggestions.length - 1
                  : previous - 1,
        );
    }
    if (event.key === "Enter" && expanded && activeIndex >= 0) {
        event.preventDefault();
        const selected = suggestions[activeIndex];
        if (selected) select(selected);
    }
};

/** Explicit country and provider selection own the monthly setting; manual edits always unlink it. */
const PropertyAddressEditor = ({ value }: { value?: PropertyDetails }) => {
    const listId = useId();
    const entitlement = useInstanceEntitlements();
    const pro =
        entitlement.data?.confirmed === true &&
        entitlement.data.features.includes("market_data");
    const [draft, setDraft] = useState(() => propertyAddressDraft(value));
    const { country, address, reference, automatic } = draft;
    const explicitOptOut = useRef(
        Boolean(
            value?.realestatePropertyId && value.automaticValuation === false,
        ),
    );
    const [activeIndex, setActiveIndex] = useState(-1);
    const [dismissed, setDismissed] = useState(false);
    const activeOption = useRef<HTMLButtonElement | null>(null);
    const searchEnabled = pro && country === "AU" && !reference;
    const search = usePropertySearch(address.addressLine1, searchEnabled);
    const suggestions = dismissed ? [] : search.suggestions;
    const expanded = suggestions.length > 0;

    // Keep the keyboard's active choice visible when seven results exceed the list's viewport.
    useEffect(() => {
        activeOption.current?.scrollIntoView?.({ block: "nearest" });
    }, [activeIndex, expanded]);

    /** Editing any address component makes the selected provider reference untrustworthy. */
    const editAddress = (field: keyof typeof address, next: string): void => {
        setDraft((previous) => ({
            ...previous,
            address: { ...previous.address, [field]: next },
            reference: "",
            automatic: false,
        }));
        setActiveIndex(-1);
        setDismissed(field !== "addressLine1");
    };

    /** Populate provider fields together while retaining a deliberate saved or draft opt-out. */
    const selectAddress = (suggestion: Suggestion): void => {
        setDraft({
            country: "AU",
            reference: suggestion.id,
            automatic: !explicitOptOut.current,
            address: {
                addressLine1: suggestion.addressLine1,
                addressLine2: "",
                addressCity: suggestion.addressCity,
                addressState: suggestion.addressState,
                addressPostcode: suggestion.addressPostcode,
            },
        });
        setActiveIndex(-1);
        setDismissed(true);
    };

    return (
        <>
            <SelectField
                name="countryCode"
                label="Country"
                className={PROPERTY_CONTROL_CLASS}
                containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                triggerContainerClassName="h-11!"
                value={country}
                onValueChange={(next) => {
                    setDraft((previous) => ({
                        ...previous,
                        country: next,
                        reference: "",
                        automatic: false,
                    }));
                    setDismissed(false);
                }}
                hint="Choose the property's country. Monthly estimates are available for Australian addresses."
            >
                <option value="">Not specified</option>

                {country &&
                    !COUNTRIES.some((item) => item.value === country) && (
                        <option value={country}>{country}</option>
                    )}

                {COUNTRIES.map(({ value: code, label }) => (
                    <option key={code} value={code}>
                        {label}
                    </option>
                ))}
            </SelectField>

            <Field
                name="addressLine1"
                label="Street address"
                className={PROPERTY_CONTROL_CLASS}
                containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                maxLength={240}
                value={address.addressLine1}
                onValueChange={(next) => editAddress("addressLine1", next)}
                {...propertyComboboxAttributes(
                    searchEnabled,
                    expanded,
                    listId,
                    activeIndex,
                )}
                onKeyDown={(event) =>
                    navigatePropertySuggestions(
                        event,
                        search.suggestions,
                        expanded,
                        activeIndex,
                        setActiveIndex,
                        () => setDismissed(false),
                        () => setDismissed(true),
                        selectAddress,
                    )
                }
                onBlur={() => setDismissed(true)}
                onFocus={() => setDismissed(false)}
                controlFooter={
                    <>
                        {expanded && (
                            <div
                                id={listId}
                                role="listbox"
                                aria-label="Matching Australian addresses"
                                className="mt-2 max-h-64 overflow-y-auto rounded-md border border-kumo-line bg-kumo-base"
                            >
                                {suggestions.map((suggestion, index) => (
                                    <button
                                        key={suggestion.id}
                                        id={`${listId}-${index}`}
                                        type="button"
                                        role="option"
                                        aria-selected={activeIndex === index}
                                        ref={
                                            activeIndex === index
                                                ? activeOption
                                                : undefined
                                        }
                                        tabIndex={-1}
                                        className="block min-h-11 w-full px-3 py-2 text-left text-sm wrap-break-word text-kumo-default hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-kumo-focus aria-selected:bg-kumo-tint"
                                        onMouseDown={(event) =>
                                            event.preventDefault()
                                        }
                                        onClick={() =>
                                            selectAddress(suggestion)
                                        }
                                    >
                                        {suggestion.address}
                                    </button>
                                ))}
                            </div>
                        )}

                        <p
                            role="status"
                            className="mt-1 min-h-5 text-sm text-kumo-subtle"
                        >
                            {searchMessage(
                                country,
                                pro,
                                entitlement.isPending,
                                reference,
                                search,
                            )}
                        </p>
                    </>
                }
            />

            <Field
                name="addressLine2"
                label="Address line 2"
                className={PROPERTY_CONTROL_CLASS}
                containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                maxLength={240}
                value={address.addressLine2}
                onValueChange={(next) => editAddress("addressLine2", next)}
                autoComplete="address-line2"
            />

            <Field
                name="addressCity"
                label="Suburb / city"
                className={PROPERTY_CONTROL_CLASS}
                containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                maxLength={120}
                value={address.addressCity}
                onValueChange={(next) => editAddress("addressCity", next)}
                autoComplete="address-level2"
            />

            <FormGrid>
                <Field
                    name="addressState"
                    label="State / region"
                    className={PROPERTY_CONTROL_CLASS}
                    containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                    maxLength={80}
                    value={address.addressState}
                    onValueChange={(next) => editAddress("addressState", next)}
                    autoComplete="address-level1"
                />

                <Field
                    name="addressPostcode"
                    label="Postcode"
                    className={PROPERTY_CONTROL_CLASS}
                    containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                    maxLength={20}
                    value={address.addressPostcode}
                    onValueChange={(next) =>
                        editAddress("addressPostcode", next)
                    }
                    autoComplete="postal-code"
                />
            </FormGrid>

            <PropertyAutomationControl
                country={country}
                pro={pro}
                reference={reference}
                automatic={automatic}
                onAutomaticChange={(checked) => {
                    setDraft((previous) => ({
                        ...previous,
                        automatic: checked,
                    }));
                    explicitOptOut.current = !checked;
                }}
            />
        </>
    );
};

/** Occupancy remains independent of address matching and automated valuation settings. */
export const PropertyAdditionalFields = ({
    value,
}: {
    value?: PropertyDetails;
}): JSX.Element => (
    <OptionalFields title="Occupancy">
        <FormGrid>
            <Field
                name="moveInDate"
                label="Move-in date"
                className={PROPERTY_CONTROL_CLASS}
                containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                type="date"
                defaultValue={value?.moveInDate ?? ""}
            />

            <Field
                name="moveOutDate"
                label="Move-out date"
                className={PROPERTY_CONTROL_CLASS}
                containerClassName={PROPERTY_FIELD_CONTAINER_CLASS}
                type="date"
                defaultValue={value?.moveOutDate ?? ""}
            />
        </FormGrid>

        <p className="text-sm text-kumo-subtle">
            These dates record your own occupancy. Configure tenants and rental
            income in Income.
        </p>
    </OptionalFields>
);
