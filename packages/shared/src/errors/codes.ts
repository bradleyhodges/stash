/**
 * @license
 * Copyright (c) 2026 Bradley Hodges. All rights reserved.
 *
 * Portions of this code are derived from `connorgallopo/Tracearr`:
 * Copyright (c) 2025 Connor Gallopo.
 * Licensed under the AGPL-3.0 license.
 *
 * Original source available at: https://github.com/connorgallopo/Tracearr
 *
 * Use of this source code is governed by an AGPL-3.0 license that can be
 * found in the LICENSE file in the root directory of this source tree.
 */

// Error codes for client identification
export const ErrorCodes = {
    // Authentication (1xxx)
    UNAUTHORIZED: "AUTH_001",
    INVALID_TOKEN: "AUTH_002",
    TOKEN_EXPIRED: "AUTH_003",
    INSUFFICIENT_PERMISSIONS: "AUTH_004",
    SESSION_INVALIDATED: "AUTH_005",

    // Validation (2xxx)
    VALIDATION_ERROR: "VAL_001",
    INVALID_INPUT: "VAL_002",
    MISSING_FIELD: "VAL_003",

    // Resource (3xxx)
    NOT_FOUND: "RES_001",
    ALREADY_EXISTS: "RES_002",
    CONFLICT: "RES_003",

    // Server (4xxx)
    INTERNAL_ERROR: "SRV_001",
    SERVICE_UNAVAILABLE: "SRV_002",
    DATABASE_ERROR: "SRV_003",

    // Rate limiting (5xxx)
    RATE_LIMITED: "RATE_001",

    // External services (6xxx)
    STASH_PRO_ERROR: "EXT_001",
    COINMARKETCAP_ERROR: "EXT_002",
    GOLDAPI_ERROR: "EXT_003",
    OPENAI_ERROR: "EXT_004",
    REDBARK_ERROR: "EXT_005",
    STRIPE_ERROR: "EXT_006",

    // Redbark errors (7xxx)
    REDBARK_INVALID_API_KEY: "RBK_001",
    REDBARK_NO_API_ENTITLEMENT: "RBK_002",
    REDBARK_UNKNOWN_ERROR: "RBK_003",
    REDBARK_ACCOUNT_NOT_ACTIVE: "RBK_004",
    REDBARK_BILLING_ISSUE: "RBK_005",
    REDBARK_API_KEY_MISSING_SCOPE: "RBK_006",
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export const ErrorMessages: Record<ErrorCode, string> = {
    [ErrorCodes.UNAUTHORIZED]: "Unauthorized",
    [ErrorCodes.INVALID_TOKEN]: "Invalid token",
    [ErrorCodes.TOKEN_EXPIRED]: "Token expired",
    [ErrorCodes.INSUFFICIENT_PERMISSIONS]: "Insufficient permissions",
    [ErrorCodes.SESSION_INVALIDATED]: "Session invalidated",
    [ErrorCodes.VALIDATION_ERROR]: "Validation error",
    [ErrorCodes.INVALID_INPUT]: "Invalid input",
    [ErrorCodes.MISSING_FIELD]: "Missing field",
    [ErrorCodes.NOT_FOUND]: "Not found",
    [ErrorCodes.ALREADY_EXISTS]: "Already exists",
    [ErrorCodes.CONFLICT]: "Conflict",
    [ErrorCodes.INTERNAL_ERROR]: "Internal error",
    [ErrorCodes.SERVICE_UNAVAILABLE]: "Service unavailable",
    [ErrorCodes.DATABASE_ERROR]: "Database error",
    [ErrorCodes.RATE_LIMITED]: "Rate limited",
    [ErrorCodes.STASH_PRO_ERROR]: "Stash Pro error",
    [ErrorCodes.COINMARKETCAP_ERROR]: "CoinMarketCap error",
    [ErrorCodes.GOLDAPI_ERROR]: "GoldAPI error",
    [ErrorCodes.OPENAI_ERROR]: "OpenAI error",
    [ErrorCodes.REDBARK_ERROR]: "Redbark error",
    [ErrorCodes.STRIPE_ERROR]: "Stripe error",
    [ErrorCodes.REDBARK_INVALID_API_KEY]: "Invalid Redbark API key",
    [ErrorCodes.REDBARK_NO_API_ENTITLEMENT]: "No API entitlement",
    [ErrorCodes.REDBARK_UNKNOWN_ERROR]: "Unknown Redbark error",
    [ErrorCodes.REDBARK_ACCOUNT_NOT_ACTIVE]: "Account not active",
    [ErrorCodes.REDBARK_BILLING_ISSUE]: "Billing issue",
    [ErrorCodes.REDBARK_API_KEY_MISSING_SCOPE]: "API key missing scope",
};
