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
 * Shared hashing helpers
 */

import { createHash } from "node:crypto";

/**
 * SHA-256 hex digest of a token or other opaque string.
 */
export function hashSha256(value: string): string {
    return createHash("sha256").update(value).digest("hex");
}
