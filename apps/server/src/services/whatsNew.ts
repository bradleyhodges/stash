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
 * What's-new dialog state: which version the owner last dismissed release notes on.
 */

import { normalizeVersion, type WhatsNewState } from "@repo/shared";
import { getCurrentVersion } from "../utils/buildInfo";

/**
 * Owners are created on several paths (Better Auth hook, direct Plex inserts), so instead of
 * hooking each one, boot decides once: an owner already exists means the install predates the
 * dialog; no owner means a fresh install that has nothing new to see.
 */
export async function seedWhatsNewLastSeen(): Promise<void> {
    // if ((await getSetting("whatsNewLastSeenVersion")) !== null) return;
    // const owner = await getOwnerUser();
    // await setSetting(
    //     "whatsNewLastSeenVersion",
    //     owner ? WHATS_NEW_LEGACY : normalizeVersion(getCurrentVersion()),
    // );
}

export async function getWhatsNewState(): Promise<WhatsNewState> {
    return {
        runningVersion: normalizeVersion(getCurrentVersion()),
        lastSeenVersion: null, //await getSetting("whatsNewLastSeenVersion"),
    };
}

export async function dismissWhatsNew(): Promise<void> {
    // await setSetting(
    //     "whatsNewLastSeenVersion",
    //     normalizeVersion(getCurrentVersion()),
    // );
}
