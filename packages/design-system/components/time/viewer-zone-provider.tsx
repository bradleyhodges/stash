"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { TIME_ZONE_COOKIE } from "../../lib/time/cookie";
import {
    CANONICAL_ZONE,
    DEFAULT_LOCALE,
    isValidTimeZone,
    resolveViewerZone,
} from "../../lib/time/zone";

import { TimeZoneContext, type TimeZoneContextValue } from "./timezone-context";

const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

// The cookie is shared across mounted trees and provider replacements.
let pendingCookieWrite: Promise<void> | undefined;

/** Persist a server-rendering hint when the browser permits cookie writes. */
const persistZone = async (zone: string): Promise<void> => {
    const value = encodeURIComponent(zone);
    try {
        if (window.cookieStore) {
            await window.cookieStore.set({
                name: TIME_ZONE_COOKIE,
                value,
                path: "/",
                expires: Date.now() + COOKIE_MAX_AGE_SECONDS * 1000,
                sameSite: "lax",
            });
            return;
        }
    } catch {
        // Some embedded browsers expose the Cookie Store but refuse writes through it.
    }

    try {
        const secure = window.location.protocol === "https:" ? "; Secure" : "";
        document.cookie = `${TIME_ZONE_COOKIE}=${value}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
    } catch {
        // If all cookies are blocked, the live device zone still serves the current page.
    }
};

export interface TimeZoneProviderProps {
    children: ReactNode;
    /** Zone hint read from the cookie on the server. */
    initialZone?: string | null;
    accountZone?: string | null;
    canonicalZone?: string;
    locale?: string;
}

/**
 * Resolves the zone every timestamp on the page renders in.
 *
 * The server cannot know the reader's zone, so the first render of a new session
 * falls back to the canonical zone and the device is asked once the page is live.
 * That answer is kept in a cookie, so every later render - including server
 * renders - starts from the right zone and nothing visibly shifts.
 *
 * The first client render deliberately reuses whatever the server used, so the
 * correction lands after hydration rather than during it.
 */
export const TimeZoneProvider = ({
    children,
    initialZone,
    accountZone = null,
    canonicalZone = CANONICAL_ZONE,
    locale = DEFAULT_LOCALE,
}: TimeZoneProviderProps) => {
    const hint = isValidTimeZone(initialZone) ? initialZone : null;

    const [deviceZone, setDeviceZone] = useState<string | null>(null);
    const cookieZone = useRef(hint);

    useEffect(() => {
        /** Recheck the OS zone on return and once a minute while the page remains visible. */
        const refresh = (): void => {
            const actual = resolveViewerZone();
            setDeviceZone(actual);

            // Serialise writes so a slower previous write cannot overwrite a newer zone.
            if (cookieZone.current === actual) return;
            cookieZone.current = actual;
            pendingCookieWrite = pendingCookieWrite
                ? pendingCookieWrite.then(() => persistZone(actual))
                : persistZone(actual);
        };
        const refreshVisible = (): void => {
            if (!document.hidden) refresh();
        };

        refresh();
        window.addEventListener("focus", refreshVisible);
        window.addEventListener("pageshow", refreshVisible);
        document.addEventListener("visibilitychange", refreshVisible);
        const timer = window.setInterval(refreshVisible, 60_000);

        return () => {
            window.clearInterval(timer);
            window.removeEventListener("focus", refreshVisible);
            window.removeEventListener("pageshow", refreshVisible);
            document.removeEventListener("visibilitychange", refreshVisible);
        };
    }, []);

    const value = useMemo<TimeZoneContextValue>(
        () => ({
            viewerZone: deviceZone ?? hint ?? canonicalZone,
            accountZone,
            canonicalZone,
            locale,
            resolved: deviceZone !== null,
        }),
        [deviceZone, hint, accountZone, canonicalZone, locale],
    );

    return (
        <TimeZoneContext.Provider value={value}>
            {children}
        </TimeZoneContext.Provider>
    );
};
