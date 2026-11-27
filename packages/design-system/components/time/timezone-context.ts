"use client";

import { createContext, useContext } from "react";

import { CANONICAL_ZONE, DEFAULT_LOCALE } from "../../lib/time/zone";

export interface TimeZoneContextValue {
    /** Zone the reader's device reports. */
    viewerZone: string;
    /** Zone the reader has chosen on their account, when they have chosen one. */
    accountZone: string | null;
    /** Zone that timestamps arriving without an offset are assumed to be recorded in. */
    canonicalZone: string;
    locale: string;
    /** Whether `viewerZone` has been confirmed against the device yet. */
    resolved: boolean;
}

/**
 * Timestamps render correctly with no provider mounted. Falling back to the
 * canonical zone matches what the server assumes, which is what keeps the two in
 * step through hydration.
 */
const FALLBACK: TimeZoneContextValue = {
    viewerZone: CANONICAL_ZONE,
    accountZone: null,
    canonicalZone: CANONICAL_ZONE,
    locale: DEFAULT_LOCALE,
    resolved: false,
};

export const TimeZoneContext = createContext<TimeZoneContextValue>(FALLBACK);

/** Read the viewer and account zones used by timestamp components. */
export const useTimeZone = (): TimeZoneContextValue =>
    useContext(TimeZoneContext);
