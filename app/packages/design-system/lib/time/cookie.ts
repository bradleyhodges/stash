import { isValidTimeZone } from "./zone";

/**
 * Carries the reader's zone back to the server so a server render can start from
 * the right answer instead of guessing.
 *
 * Deliberately lives outside the provider module: a `"use client"` module's
 * exports become client references when a server component imports them, which
 * would hand the layout a proxy where it expected a string.
 */
export const TIME_ZONE_COOKIE = "aura.tz";

/**
 * Reads the zone hint out of its cookie.
 *
 * The value is reader-controlled and ends up as an `Intl` `timeZone`, which throws
 * on anything it does not recognise, so it is validated rather than trusted.
 */
export const readZoneHint = (raw: string | null | undefined): string | null => {
    if (!raw) {
        return null;
    }

    let decoded: string;

    try {
        decoded = decodeURIComponent(raw);
    } catch {
        return null;
    }

    return isValidTimeZone(decoded) ? decoded : null;
};
