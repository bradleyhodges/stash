import "server-only";

import type { WealthCommand } from "@repo/shared/wealth/types";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import type { WealthWriteOptions } from "./write";

type PropertyCommand = Extract<
    WealthCommand,
    { action: "asset.create" | "asset.update" }
>;

/** A protected core route may refresh entitlement and retry this rolled-back command. */
export class PropertyAutomationAuthorizationError extends DomainError {
    readonly code = "property_pro_required";

    constructor() {
        super(
            "A verified Pro subscription is required to enable or change automatic valuation",
            403,
        );
    }
}

interface PropertySettings {
    country_code: string | null;
    automatic_valuation: boolean;
    au_realestate_property_id: string | null;
    currency: string;
    address_line_1: string | null;
    address_line_2: string | null;
    address_city: string | null;
    address_state: string | null;
    address_postcode: string | null;
    valuation_revision: number;
}

/** Resolve partial edits and reject paid setting changes at the database writer boundary. */
export const propertyAutomationColumns = async (
    sql: Transaction,
    user: string,
    command: PropertyCommand,
    options: WealthWriteOptions,
): Promise<Record<string, string | number | boolean | null>> => {
    const input = command.asset.property;
    const previous =
        command.action === "asset.update"
            ? requireRow(
                  await sql<
                      PropertySettings[]
                  >`select * from stash.property where id=${command.id} and "user"=${user} and deleted_at is null for update`,
              )
            : undefined;
    const country =
        input?.countryCode === undefined
            ? (previous?.country_code ?? null)
            : input.countryCode;
    let reference =
        input?.realestatePropertyId === undefined
            ? (previous?.au_realestate_property_id ?? null)
            : input.realestatePropertyId;
    let automatic =
        input?.automaticValuation ?? previous?.automatic_valuation ?? false;

    // A manual address edit cannot retain an earlier provider match, even when an old client echoes its ID.
    const addressChanged =
        previous &&
        (
            [
                [input?.addressLine1, previous.address_line_1],
                [input?.addressLine2, previous.address_line_2],
                [input?.addressCity, previous.address_city],
                [input?.addressState, previous.address_state],
                [input?.addressPostcode, previous.address_postcode],
            ] as const
        ).some(
            ([supplied, stored]) =>
                supplied !== undefined && supplied !== stored,
        );
    if (
        previous &&
        (addressChanged || country !== previous.country_code) &&
        reference === previous.au_realestate_property_id
    ) {
        const confirming =
            input?.automaticValuation === true &&
            input.realestatePropertyId !== undefined &&
            country === "AU";
        if (confirming && !options.allowPropertyAutomation)
            throw new PropertyAutomationAuthorizationError();
        if (!confirming) {
            reference = null;
            automatic = false;
        }
    }
    if (
        automatic &&
        (country !== "AU" ||
            !reference ||
            !/^[a-z0-9][a-z0-9._:/-]{0,255}$/i.test(reference))
    )
        throw new DomainError(
            "Automatic valuation requires an Australian address linked to the provider",
        );
    if (
        automatic &&
        (!previous?.automatic_valuation ||
            reference !== previous.au_realestate_property_id) &&
        !options.allowPropertyAutomation
    )
        throw new PropertyAutomationAuthorizationError();

    const changed =
        !previous ||
        Boolean(addressChanged) ||
        country !== previous.country_code ||
        reference !== previous.au_realestate_property_id ||
        automatic !== previous.automatic_valuation ||
        command.asset.currency !== previous.currency;
    const columns: Record<string, string | number | boolean | null> = {
        country_code: country,
        automatic_valuation: automatic,
        au_realestate_property_id: reference,
    };
    if (changed) {
        columns.valuation_revision = (previous?.valuation_revision ?? 0) + 1;
        columns.valuation_lease_token = null;
        columns.valuation_lease_expires_at = null;
        columns.valuation_next_check_at = null;
        columns.valuation_last_error_code = null;
        if (!previous || reference !== previous.au_realestate_property_id) {
            columns.valuation_estimate = null;
            columns.valuation_last_checked_at = null;
        }
    }

    return columns;
};

/** Invalidate in-flight work before recording a manual value or archiving the asset. */
export const invalidatePropertyValuation = async (
    sql: Transaction,
    user: string,
    id: string,
    manualDate?: string,
): Promise<void> => {
    await sql`update stash.property set valuation_revision=valuation_revision+1,
        valuation_lease_token=null,valuation_lease_expires_at=null,
        valuation_manual_date=case when ${manualDate ?? null}::date is null then valuation_manual_date else ${manualDate ?? null}::date end
        where id=${id} and "user"=${user}`;
};
