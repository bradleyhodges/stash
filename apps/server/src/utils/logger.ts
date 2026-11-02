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

/**
 * Simple logger utility for services.
 *
 * Provides a consistent logging interface that can be enhanced later
 * with structured logging, log levels, or integration with external
 * logging services.
 */

/** Applied to every Fastify request log, so a credential in a request never reaches a log line. */
export const REQUEST_LOG_REDACT = {
    paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        'req.headers["x-api-key"]',
        "req.url",
        "req.body.proKey",
        "req.body.fingerprint",
        "req.body.stash_pro_product_key",
        "req.body.apiKey",
        "req.body.password",
        "req.body.Pw",
        "req.body.token",
        "req.body.secret",
        "req.body.accessToken",
        "req.body.encryptionKey",
        "req.body.productKey",
    ],
    censor: "[redacted]",
};
