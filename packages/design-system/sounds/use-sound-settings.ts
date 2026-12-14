"use client";

import { useSyncExternalStore } from "react";
import {
    getServerSoundSettings,
    getSoundSettings,
    type SoundSettings,
    subscribeSoundSettings,
} from "./settings";

/**
 * Subscribes sound controls to preference changes in this tab and other tabs.
 * Playback alone does not require this hook.
 *
 * @returns Defaults during hydration and the current settings afterwards.
 */
export const useSoundSettings = (): SoundSettings =>
    useSyncExternalStore(
        subscribeSoundSettings,
        getSoundSettings,
        getServerSoundSettings,
    );
