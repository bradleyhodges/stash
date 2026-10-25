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
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
