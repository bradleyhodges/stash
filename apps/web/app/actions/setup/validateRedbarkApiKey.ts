"use server";

import dayjs from "@repo/dayjs";
import {
    REDBARK_API_KEY_REQUIRED_SCOPES,
    REDBARK_API_VERSION,
} from "@repo/shared/constants";
import { ErrorCodes } from "@repo/shared/errors";
import { REDBARK_API_KEY_SCHEMA } from "@repo/shared/schemas";

export const validateRedbarkApiKey = async (value: string) => {
    // First, check that the key at least passes schema validation
    const isValid = REDBARK_API_KEY_SCHEMA.safeParse(
        `rbk_live_${value}`,
    ).success;

    if (!isValid)
        return { success: false, error: ErrorCodes.REDBARK_INVALID_API_KEY };

    // Then, check that the key is valid for Redbark
    const response = await fetch(`https://api.redbark.com/v2/me`, {
        method: "GET",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${value}`,
            "Redbark-Version": REDBARK_API_VERSION,
        },
    });

    // Parse the response as JSON
    const data = await response?.json();

    // If the response was not successful, or there was an error, return the error
    if (!response.ok || data?.error)
        return {
            success: false,
            error:
                data.error?.code === "api_key_invalid"
                    ? ErrorCodes.REDBARK_INVALID_API_KEY
                    : ErrorCodes.REDBARK_UNKNOWN_ERROR,
        };

    // If the response was successful, we need to check that the API key is actually usable. First,
    // the user must have the API access entitlement.
    if (data.entitlements?.api_access !== true)
        return { success: false, error: ErrorCodes.REDBARK_NO_API_ENTITLEMENT };

    // The user must also have an active account
    if (data.status !== "active")
        return { success: false, error: ErrorCodes.REDBARK_ACCOUNT_NOT_ACTIVE };

    // The user must have a valid billing plan
    if (
        !data?.plan ||
        !data?.billing?.period_end ||
        (data.billing?.period_end &&
            dayjs(data.billing?.period_end).isBefore(dayjs()))
    )
        return {
            success: false,
            error: ErrorCodes.REDBARK_BILLING_ISSUE,
        };

    // The user must have all required scopes enabled on the current key
    if (
        data.scopes?.some(
            (scope: string) => !REDBARK_API_KEY_REQUIRED_SCOPES.includes(scope),
        )
    )
        return {
            success: false,
            error: ErrorCodes.REDBARK_API_KEY_MISSING_SCOPE,
        };

    // If all checks pass, return success
    return { success: true, error: null };
};
