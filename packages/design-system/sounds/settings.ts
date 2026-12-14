const STORAGE_KEY = "ui-sounds:v1";

/** Preferences for the current origin. Volume is a linear gain from 0 to 1. */
export interface SoundSettings {
    readonly enabled: boolean;
    readonly volume: number;
}

const DEFAULT_SETTINGS: SoundSettings = Object.freeze({
    enabled: true,
    volume: 1,
});

const subscribers = new Set<() => void>();

let current: SoundSettings | undefined;

let memoryOnly = false;

/**
 * Provides the same snapshot on the server and during initial hydration.
 *
 * @returns The shared defaults, independent of browser storage.
 */
export const getServerSoundSettings = (): SoundSettings => DEFAULT_SETTINGS;

/**
 * Reads preferences on first use so subsequent cues avoid storage access.
 *
 * @returns A stable snapshot until a preference changes.
 */
export const getSoundSettings = (): SoundSettings => {
    if (typeof window === "undefined") return DEFAULT_SETTINGS;

    current ??= readSettings();

    return current;
};

/**
 * Enables playback or mutes both pending and active cues.
 *
 * @param enabled - Whether the player may play sounds.
 */
export const setSoundEnabled = (enabled: boolean): void => {
    if (typeof window === "undefined" || typeof enabled !== "boolean") return;

    saveSettings({ enabled });
};

/**
 * Sets the master volume without changing the mute preference.
 *
 * @param volume - Linear gain clamped to 0–1. Non-finite values are ignored.
 */
export const setSoundVolume = (volume: number): void => {
    if (typeof window === "undefined" || !Number.isFinite(volume)) return;

    saveSettings({ volume: Math.max(0, Math.min(1, volume)) });
};

/**
 * Shares one storage listener across the player and all sound controls.
 *
 * @param notify - Called when the settings snapshot changes.
 *
 * @returns A function that removes this subscription.
 */
export const subscribeSoundSettings = (notify: () => void): (() => void) => {
    if (typeof window === "undefined") return () => undefined;

    if (subscribers.size === 0) {
        window.addEventListener("storage", onStorage);

        // Refresh from other tabs unless this tab has unsaved preferences
        if (current && !memoryOnly) update(readSettings());
    }

    subscribers.add(notify);

    // Release the shared listener when the last consumer unsubscribes
    return () => {
        subscribers.delete(notify);

        if (subscribers.size === 0)
            window.removeEventListener("storage", onStorage);
    };
};

/**
 * Validates each stored preference independently to preserve valid fields.
 *
 * @returns A frozen snapshot or the last available settings if storage is blocked.
 */
const readSettings = (): SoundSettings => {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return DEFAULT_SETTINGS;

        // Treat storage as untrusted even when this tab wrote the original value
        const value: unknown = JSON.parse(raw);
        if (!value || typeof value !== "object") return DEFAULT_SETTINGS;

        const enabled = "enabled" in value ? value.enabled : undefined;
        const volume = "volume" in value ? value.volume : undefined;

        // Keep the stored gain within the same limits as the volume control
        return Object.freeze({
            enabled:
                typeof enabled === "boolean"
                    ? enabled
                    : DEFAULT_SETTINGS.enabled,
            volume:
                typeof volume === "number" && Number.isFinite(volume)
                    ? Math.min(1, Math.max(0, volume))
                    : DEFAULT_SETTINGS.volume,
        });
    } catch (error) {
        // Report the failure category without exposing malformed storage contents
        console.debug(
            "Could not read sound settings.",
            error instanceof Error ? error.name : "Unknown storage error",
        );

        return current ?? DEFAULT_SETTINGS;
    }
};

/**
 * Merges a local edit with preferences written before the latest storage event.
 *
 * @param change - The preference that the user adjusted in this tab.
 */
const saveSettings = (change: Partial<SoundSettings>): void => {
    // A blocked write leaves this tab's only up-to-date copy in memory
    const latest = memoryOnly ? getSoundSettings() : readSettings();
    const next = { ...latest, ...change };

    // Compare against storage even when the requested value matches this tab's cache
    if (latest.enabled !== next.enabled || latest.volume !== next.volume) {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            memoryOnly = false;
        } catch (error) {
            memoryOnly = true;
            console.debug("Keeping sound settings in memory.", error);
        }
    }

    update(next);
};

/**
 * Publishes a new snapshot only when a preference has changed.
 *
 * @param next - The validated settings to share with subscribers.
 */
const update = (next: SoundSettings): void => {
    if (current?.enabled === next.enabled && current.volume === next.volume)
        return;

    // Notify the player and controls after the new snapshot is ready to read
    current = Object.freeze(next);

    for (const notify of subscribers) notify();
};

/**
 * Refreshes preferences when another tab changes the key or clears storage.
 *
 * @param event - The browser's notification of a storage change.
 */
const onStorage = (event: StorageEvent): void => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;

    if (!memoryOnly) update(readSettings());
};
